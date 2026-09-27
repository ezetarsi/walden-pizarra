/**
 * Puente Y.Doc ⇄ estado controlado de React Flow.
 *
 * - El Y.Doc es la fuente de verdad. Ante cada transacción se reconstruyen los
 *   nodos/aristas de React Flow, reutilizando los objetos que no cambiaron (así los
 *   componentes memo de nodos no se re-renderizan) y preservando lo que es solo
 *   local: selected, measured, dragging, resizing.
 * - Mientras se arrastra/redimensiona, la posición/tamaño local manda (sin saltos):
 *   se aplica en el acto y se escribe en Yjs con throttle (~30 fps) + un write final.
 * - Cada arrastre/redimensionado = 1 paso de deshacer: stopCapturing al empezar y al terminar y,
 *   mientras dura, captureTimeout infinito (una pausa con el mouse quieto no parte el paso).
 *   El fin se detecta también por el cambio de posición con dragging:false (un arrastre
 *   abortado por React Flow no llama a onNodeDragStop).
 * - Las transacciones que tocan nodos y aristas a la vez se reconstruyen UNA vez (microtarea).
 * - Zonas: al arrastrar una zona se mueven con ella los nodos cuyo centro estaba adentro.
 *
 * Es un store externo (useSyncExternalStore) para que el BoardProvider no se
 * re-renderice en cada frame de arrastre: solo el lienzo lo consume.
 */
import { useCallback, useRef, useSyncExternalStore } from 'react'
import type * as Y from 'yjs'
import { applyEdgeChanges, applyNodeChanges, type EdgeChange, type NodeChange } from '@xyflow/react'
import type { StoredEdge, StoredNode, XY } from '@shared/types'
import { DEFAULT_NODE_SIZE } from '@shared/defaults'
import {
  LOCAL_ORIGIN,
  observeContent,
  patchNodes,
  readContent,
  removeEdges,
  removeNodes,
  type NodeGeometryPatch,
} from '@shared/yboard'
import { toRFNodeExtras } from './nodes'
import { toRFEdgeExtras } from './edges'
import { EDGE_TYPE, type WFlowEdge, type WFlowNode } from './flowTypes'
import { roundXY } from './utils'

export type FlowSnapshot = { nodes: WFlowNode[]; edges: WFlowEdge[] }

type NodeEntry = { stored: StoredNode; node: WFlowNode; zoneZ: number }
type EdgeEntry = { stored: StoredEdge; edge: WFlowEdge }

/** Cuánto sube React Flow el z-index de un nodo seleccionado (elevateNodesOnSelect). */
const SELECTED_Z = 1000
/** ~30 fps para escribir posiciones en Yjs mientras se arrastra. */
const WRITE_INTERVAL = 33

function sameStoredNode(a: StoredNode, b: StoredNode): boolean {
  return (
    a.data === b.data &&
    a.position === b.position &&
    a.type === b.type &&
    a.width === b.width &&
    a.height === b.height &&
    a.zIndex === b.zIndex
  )
}

function sameStoredEdge(a: StoredEdge, b: StoredEdge): boolean {
  return (
    a.data === b.data &&
    a.source === b.source &&
    a.target === b.target &&
    (a.sourceHandle ?? null) === (b.sourceHandle ?? null) &&
    (a.targetHandle ?? null) === (b.targetHandle ?? null)
  )
}

function samePos(a: XY, b: XY): boolean {
  return a === b || (a.x === b.x && a.y === b.y)
}

/** Rectángulo de un nodo de React Flow (usa medidas reales si existen). */
export function nodeRect(n: WFlowNode): { x: number; y: number; w: number; h: number } {
  const d = DEFAULT_NODE_SIZE[n.type ?? 'note'] ?? DEFAULT_NODE_SIZE.note
  return {
    x: n.position.x,
    y: n.position.y,
    w: n.measured?.width ?? n.width ?? d.w,
    h: n.measured?.height ?? n.height ?? d.h,
  }
}

export class FlowBinding {
  readonly doc: Y.Doc
  readonly undoManager: Y.UndoManager
  private snapshot: FlowSnapshot = { nodes: [], edges: [] }
  private listeners = new Set<() => void>()
  private nodeEntries = new Map<string, NodeEntry>()
  private edgeEntries = new Map<string, EdgeEntry>()
  /** Nodo producido → base de la que salió (para reutilizar objetos sin cambios). */
  private derivedNode = new WeakMap<WFlowNode, WFlowNode>()
  private derivedEdge = new WeakMap<WFlowEdge, WFlowEdge>()
  private pending = new Map<string, NodeGeometryPatch>()
  private flushTimer: ReturnType<typeof setTimeout> | null = null
  private pendingSelect: Set<string> | null = null
  private followers = new Map<string, { start: XY; zoneId: string }>()
  private zoneStarts = new Map<string, XY>()
  private resizingIds = new Set<string>()
  /** Hay un arrastre en curso (entre beginDrag y endDrag). */
  private dragging = false
  /** captureTimeout original del UndoManager (se restaura al terminar un gesto). */
  private readonly baseCaptureTimeout: number
  /** Último empujón con flechas (para agrupar pulsaciones seguidas en un paso de deshacer). */
  private lastNudge = 0
  private minRegularZ = 0
  private unobserve: (() => void) | null = null
  private rebuildQueued = false

  constructor(doc: Y.Doc, undoManager: Y.UndoManager) {
    this.doc = doc
    this.undoManager = undoManager
    this.baseCaptureTimeout = undoManager.captureTimeout
  }

  // ───────────── Ciclo de vida ─────────────

  start(): () => void {
    this.rebuild()
    this.unobserve = observeContent(this.doc, this.scheduleRebuild)
    return () => this.stop()
  }

  stop(): void {
    try {
      this.flush()
    } catch {
      /* el doc pudo haberse destruido antes: no pasa nada */
    }
    this.unobserve?.()
    this.unobserve = null
    if (this.flushTimer) clearTimeout(this.flushTimer)
    this.flushTimer = null
    this.dragging = false
    this.resizingIds.clear()
    this.syncCaptureTimeout()
  }

  /**
   * Una transacción que toca nodos y aristas dispara los dos observers: juntamos ambos en una
   * sola reconstrucción (microtarea: igual ocurre antes de pintar).
   */
  private scheduleRebuild = (): void => {
    if (this.rebuildQueued) return
    this.rebuildQueued = true
    queueMicrotask(() => {
      this.rebuildQueued = false
      if (this.unobserve) this.rebuild()
    })
  }

  /** Mientras dura un gesto (arrastre/redimensionado) todo entra en un solo paso de deshacer. */
  private syncCaptureTimeout(): void {
    this.undoManager.captureTimeout = this.dragging || this.resizingIds.size ? Number.POSITIVE_INFINITY : this.baseCaptureTimeout
  }

  // ───────────── Store externo ─────────────

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  getSnapshot = (): FlowSnapshot => this.snapshot

  getNodes(): WFlowNode[] {
    return this.snapshot.nodes
  }

  getEdges(): WFlowEdge[] {
    return this.snapshot.edges
  }

  getSelectedNodeIds(): string[] {
    return this.snapshot.nodes.filter((n) => n.selected).map((n) => n.id)
  }

  getSelectedEdgeIds(): string[] {
    return this.snapshot.edges.filter((e) => e.selected).map((e) => e.id)
  }

  getStored(id: string): StoredNode | undefined {
    return this.nodeEntries.get(id)?.stored
  }

  private emit(next: FlowSnapshot): void {
    this.snapshot = next
    this.listeners.forEach((l) => l())
  }

  // ───────────── Selección ─────────────

  /** Los próximos nodos que aparezcan con estos ids quedan seleccionados (y el resto no). */
  selectOnArrival(ids: string[]): void {
    this.pendingSelect = new Set(ids)
  }

  setSelection(nodeIds: string[], edgeIds: string[] = []): void {
    const ns = new Set(nodeIds)
    const es = new Set(edgeIds)
    let changed = false
    const nodes = this.snapshot.nodes.map((n) => {
      const sel = ns.has(n.id)
      if (!!n.selected === sel) return n
      changed = true
      return this.withZoneZ({ ...n, selected: sel })
    })
    const edges = this.snapshot.edges.map((e) => {
      const sel = es.has(e.id)
      if (!!e.selected === sel) return e
      changed = true
      return { ...e, selected: sel }
    })
    if (changed) this.emit({ nodes, edges })
  }

  // ───────────── Reconstrucción desde Yjs ─────────────

  private zoneZFor(stored: StoredNode, extras: Partial<WFlowNode>): number {
    const z = typeof extras.zIndex === 'number' ? extras.zIndex : typeof stored.zIndex === 'number' ? stored.zIndex : -1
    // Las zonas siempre quedan debajo de cualquier otro nodo.
    return Math.min(z, this.minRegularZ - 1)
  }

  private buildBase(s: StoredNode): NodeEntry {
    const extras = toRFNodeExtras(s)
    const node: WFlowNode = {
      id: s.id,
      type: s.type,
      position: s.position,
      data: s.data,
      ...(s.width !== undefined ? { width: s.width } : {}),
      ...(s.type === 'zone' && s.height !== undefined ? { height: s.height } : {}),
      ...(s.zIndex !== undefined ? { zIndex: s.zIndex } : {}),
      ...extras,
    }
    const zoneZ = s.type === 'zone' ? this.zoneZFor(s, extras) : 0
    return { stored: s, node, zoneZ }
  }

  /** Ajusta el z-index de una zona según su selección (para que elevar al seleccionar no la suba). */
  private withZoneZ(n: WFlowNode): WFlowNode {
    if (n.type !== 'zone') return n
    const entry = this.nodeEntries.get(n.id)
    const base = entry ? entry.zoneZ : -1
    const z = base - (n.selected ? SELECTED_Z : 0)
    return n.zIndex === z ? n : { ...n, zIndex: z }
  }

  private rebuild = (): void => {
    const content = readContent(this.doc)

    let minZ = 0
    for (const s of content.nodes) {
      if (s.type !== 'zone' && typeof s.zIndex === 'number') minZ = Math.min(minZ, s.zIndex)
    }
    const zChanged = minZ !== this.minRegularZ
    this.minRegularZ = minZ

    const prevNodes = new Map(this.snapshot.nodes.map((n) => [n.id, n]))
    const prevEdges = new Map(this.snapshot.edges.map((e) => [e.id, e]))
    // Selección pendiente (nodos recién creados): se aplica cuando aparecen.
    const foundPending = !!this.pendingSelect && content.nodes.some((n) => this.pendingSelect?.has(n.id))
    const pendingSel = foundPending ? this.pendingSelect : null

    const seen = new Set<string>()
    const nodes: WFlowNode[] = []
    for (const s of content.nodes) {
      seen.add(s.id)
      let entry = this.nodeEntries.get(s.id)
      if (!entry || !sameStoredNode(entry.stored, s) || (zChanged && s.type === 'zone')) {
        entry = this.buildBase(s)
        this.nodeEntries.set(s.id, entry)
      }
      nodes.push(this.merge(entry, prevNodes.get(s.id), pendingSel))
    }
    for (const id of Array.from(this.nodeEntries.keys())) {
      if (!seen.has(id)) {
        this.nodeEntries.delete(id)
        this.pending.delete(id)
        this.followers.delete(id)
        this.zoneStarts.delete(id)
        this.resizingIds.delete(id)
      }
    }
    // Si la zona que arrastro desapareció (la borró otra persona, deshacer…), sus "seguidores"
    // dejan de estar clavados en su posición local.
    for (const [fid, f] of this.followers) if (!seen.has(f.zoneId)) this.followers.delete(fid)

    nodes.sort((a, b) => {
      const za = a.type === 'zone' ? 0 : 1
      const zb = b.type === 'zone' ? 0 : 1
      if (za !== zb) return za - zb
      const ca = a.data.createdAt ?? 0
      const cb = b.data.createdAt ?? 0
      if (ca !== cb) return ca - cb
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    })

    const seenE = new Set<string>()
    const edges: WFlowEdge[] = []
    for (const s of content.edges) {
      seenE.add(s.id)
      let entry = this.edgeEntries.get(s.id)
      if (!entry || !sameStoredEdge(entry.stored, s)) {
        const edge: WFlowEdge = {
          id: s.id,
          type: EDGE_TYPE,
          source: s.source,
          target: s.target,
          sourceHandle: s.sourceHandle ?? null,
          targetHandle: s.targetHandle ?? null,
          data: s.data,
          ...toRFEdgeExtras(s),
        }
        entry = { stored: s, edge }
        this.edgeEntries.set(s.id, entry)
      }
      const prev = prevEdges.get(s.id)
      const selected = pendingSel ? false : (prev?.selected ?? false)
      if (prev && this.derivedEdge.get(prev) === entry.edge && !!prev.selected === selected) {
        edges.push(prev)
      } else {
        const e: WFlowEdge = { ...entry.edge, selected }
        this.derivedEdge.set(e, entry.edge)
        edges.push(e)
      }
    }
    for (const id of Array.from(this.edgeEntries.keys())) if (!seenE.has(id)) this.edgeEntries.delete(id)

    if (pendingSel) this.pendingSelect = null
    this.emit({ nodes, edges })
  }

  private merge(entry: NodeEntry, prev: WFlowNode | undefined, pendingSel: Set<string> | null): WFlowNode {
    const base = entry.node
    const id = base.id
    const selected = pendingSel ? pendingSel.has(id) : (prev?.selected ?? false)

    let position = base.position
    let width = base.width
    let height = base.height
    const p = this.pending.get(id)
    if (p?.position) position = p.position
    if (typeof p?.width === 'number') width = p.width
    if (typeof p?.height === 'number' && base.type === 'zone') height = p.height
    if (prev && (prev.dragging || this.followers.has(id))) position = prev.position
    if (prev?.resizing) {
      position = prev.position
      width = prev.width
      height = prev.height
    }
    const zIndex = base.type === 'zone' ? entry.zoneZ - (selected ? SELECTED_Z : 0) : base.zIndex

    if (
      prev &&
      this.derivedNode.get(prev) === base &&
      !!prev.selected === selected &&
      samePos(prev.position, position) &&
      prev.width === width &&
      prev.height === height &&
      prev.zIndex === zIndex
    ) {
      return prev
    }

    const next: WFlowNode = {
      ...base,
      position,
      width,
      height,
      zIndex,
      selected,
      measured: prev?.measured,
      dragging: prev?.dragging,
      resizing: prev?.resizing,
    }
    this.derivedNode.set(next, base)
    return next
  }

  // ───────────── Escrituras con throttle ─────────────

  private queue(id: string, patch: NodeGeometryPatch): void {
    const cur = this.pending.get(id)
    this.pending.set(id, cur ? { ...cur, ...patch } : patch)
    if (!this.flushTimer) this.flushTimer = setTimeout(() => this.flush(), WRITE_INTERVAL)
  }

  /** Escribe en Yjs todo lo pendiente (una transacción). */
  flush(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer)
    this.flushTimer = null
    if (!this.pending.size) return
    const list = Array.from(this.pending, ([id, patch]) => ({ id, patch }))
    this.pending.clear()
    patchNodes(this.doc, list, LOCAL_ORIGIN)
  }

  // ───────────── Arrastre (zonas + deshacer) ─────────────

  beginDrag(draggedIds: string[]): void {
    this.flush()
    this.undoManager.stopCapturing()
    this.dragging = true
    this.syncCaptureTimeout()
    this.followers.clear()
    this.zoneStarts.clear()
    const dragged = new Set(draggedIds)
    const all = this.snapshot.nodes
    for (const z of all) {
      if (z.type !== 'zone' || !dragged.has(z.id)) continue
      const zr = nodeRect(z)
      this.zoneStarts.set(z.id, { ...z.position })
      for (const n of all) {
        if (n.id === z.id || dragged.has(n.id) || this.followers.has(n.id)) continue
        const r = nodeRect(n)
        let inside: boolean
        if (n.type === 'zone') {
          // Una zona chica adentro de otra se mueve con ella solo si está completa adentro.
          inside = r.x >= zr.x && r.y >= zr.y && r.x + r.w <= zr.x + zr.w && r.y + r.h <= zr.y + zr.h
        } else {
          const cx = r.x + r.w / 2
          const cy = r.y + r.h / 2
          inside = cx >= zr.x && cx <= zr.x + zr.w && cy >= zr.y && cy <= zr.y + zr.h
        }
        if (inside) this.followers.set(n.id, { start: { ...n.position }, zoneId: z.id })
      }
    }
  }

  /** Fin del arrastre. Idempotente: puede llamarse por el cambio con dragging:false y por onNodeDragStop. */
  endDrag(): void {
    if (!this.dragging && !this.followers.size && !this.zoneStarts.size) return
    this.flush()
    this.undoManager.stopCapturing()
    this.dragging = false
    this.syncCaptureTimeout()
    this.followers.clear()
    this.zoneStarts.clear()
  }

  // ───────────── Empujar con flechas ─────────────

  /**
   * Mueve nodos (flechas del teclado). Pulsaciones seguidas (auto-repetición o toques
   * rápidos) quedan en un solo paso de deshacer; una pausa larga empieza otro.
   */
  nudge(ids: string[], dx: number, dy: number): boolean {
    const byId = new Map(this.snapshot.nodes.map((n) => [n.id, n]))
    const patches: Array<{ id: string; patch: NodeGeometryPatch }> = []
    for (const id of ids) {
      const n = byId.get(id)
      if (n) patches.push({ id, patch: { position: { x: n.position.x + dx, y: n.position.y + dy } } })
    }
    if (!patches.length) return false
    this.flush()
    const now = Date.now()
    if (now - this.lastNudge > this.baseCaptureTimeout) this.undoManager.stopCapturing()
    this.lastNudge = now
    patchNodes(this.doc, patches, LOCAL_ORIGIN)
    return true
  }

  // ───────────── Cambios de React Flow ─────────────

  onNodesChange = (changes: NodeChange<WFlowNode>[]): void => {
    const apply: NodeChange<WFlowNode>[] = []
    const removeIds: string[] = []
    let flushNow = false
    let resizeEnded = false
    let dragEnded = false
    let selectionTouched = false

    // Inicio de un redimensionado: cortamos el paso de deshacer ANTES de encolar nada de este
    // lote (el resizer manda juntos la posición y el tamaño), así todo el resize es 1 solo paso.
    for (const c of changes) {
      if (c.type === 'dimensions' && c.resizing === true && !this.resizingIds.has(c.id)) {
        this.flush()
        this.undoManager.stopCapturing()
        this.resizingIds.add(c.id)
        this.syncCaptureTimeout()
      }
    }

    for (const c of changes) {
      switch (c.type) {
        case 'position': {
          if (c.position) {
            const pos = roundXY(c.position)
            apply.push({ ...c, position: pos })
            this.queue(c.id, { position: pos })
            const start = this.zoneStarts.get(c.id)
            if (start) {
              const dx = pos.x - start.x
              const dy = pos.y - start.y
              for (const [fid, f] of this.followers) {
                if (f.zoneId !== c.id) continue
                const fp = { x: f.start.x + dx, y: f.start.y + dy }
                apply.push({ id: fid, type: 'position', position: fp })
                this.queue(fid, { position: fp })
              }
            }
          } else {
            apply.push(c)
          }
          if (c.dragging === false) {
            flushNow = true
            dragEnded = true
          }
          break
        }
        case 'dimensions': {
          apply.push(c)
          if (c.resizing === true && c.dimensions) {
            const isZone = this.nodeEntries.get(c.id)?.stored.type === 'zone'
            const width = Math.round(c.dimensions.width)
            const height = Math.round(c.dimensions.height)
            this.queue(c.id, isZone ? { width, height } : { width })
          } else if (c.resizing === false && this.resizingIds.delete(c.id)) {
            flushNow = true
            resizeEnded = true
          }
          break
        }
        case 'remove':
          removeIds.push(c.id)
          break
        case 'select':
          selectionTouched = true
          apply.push(c)
          break
        default:
          // 'add' / 'replace': el contenido solo entra por Yjs.
          break
      }
    }

    if (apply.length) {
      let nodes = applyNodeChanges<WFlowNode>(apply, this.snapshot.nodes)
      if (selectionTouched) nodes = nodes.map((n) => this.withZoneZ(n))
      this.emit({ nodes, edges: this.snapshot.edges })
    }
    if (flushNow) this.flush()
    if (resizeEnded) {
      this.undoManager.stopCapturing()
      this.syncCaptureTimeout()
    }
    // Fin del arrastre (también si React Flow lo abortó y no llama a onNodeDragStop).
    if (dragEnded) this.endDrag()
    if (removeIds.length) removeNodes(this.doc, removeIds, LOCAL_ORIGIN)
  }

  onEdgesChange = (changes: EdgeChange<WFlowEdge>[]): void => {
    const apply: EdgeChange<WFlowEdge>[] = []
    const removeIds: string[] = []
    for (const c of changes) {
      if (c.type === 'remove') removeIds.push(c.id)
      else if (c.type === 'select') apply.push(c)
    }
    if (apply.length) {
      this.emit({ nodes: this.snapshot.nodes, edges: applyEdgeChanges<WFlowEdge>(apply, this.snapshot.edges) })
    }
    if (removeIds.length) removeEdges(this.doc, removeIds, LOCAL_ORIGIN)
  }
}

// ───────────── Hooks ─────────────

/** Snapshot completo (nodos + aristas). Solo para el lienzo: cambia en cada frame de arrastre. */
export function useFlowSnapshot(binding: FlowBinding): FlowSnapshot {
  return useSyncExternalStore(binding.subscribe, binding.getSnapshot)
}

/**
 * Selector sobre el snapshot que solo re-renderiza cuando el resultado cambia según `equal`.
 * Útil para barras/paneles que necesitan "cuántos seleccionados" o "las zonas".
 */
export function useFlowSelector<T>(
  binding: FlowBinding,
  selector: (s: FlowSnapshot) => T,
  equal: (a: T, b: T) => boolean = Object.is,
): T {
  const cache = useRef<{ snap: FlowSnapshot; value: T } | null>(null)
  const selRef = useRef(selector)
  selRef.current = selector
  const eqRef = useRef(equal)
  eqRef.current = equal
  const get = useCallback(() => {
    const snap = binding.getSnapshot()
    const c = cache.current
    if (c && c.snap === snap) return c.value
    const value = selRef.current(snap)
    if (c && eqRef.current(c.value, value)) {
      cache.current = { snap, value: c.value }
      return c.value
    }
    cache.current = { snap, value }
    return value
  }, [binding])
  return useSyncExternalStore(binding.subscribe, get)
}

/** Igualdad superficial de arrays. */
export function sameArray<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
