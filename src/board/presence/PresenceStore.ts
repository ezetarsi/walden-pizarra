/**
 * Store externo de presencia (Yjs awareness).
 *
 * Separa tres "canales" para que cada parte de la UI se re-renderice solo cuando
 * le importa:
 *  - peers:     usuario, selección, edición y presentación (cambia poco)
 *  - cursors:   posición del puntero (hasta 30 veces por segundo)
 *  - viewports: viewport / viewRect (para "seguir" a alguien); solo avisa si cambió
 *
 * Los cursores NO pasan por BoardContext: los nodos no se re-renderizan cuando
 * alguien mueve el mouse.
 *
 * El estado de awareness lo escribe cada cliente y el servidor lo reenvía tal cual:
 * todo lo que se lee de acá está SANEADO (tipos, largos, colores) y los datos de
 * cada persona (nombre, color, iniciales) salen del directorio de usuarios cuando
 * se conoce su id, no de lo que publica el otro cliente.
 */
import type { Awareness } from 'y-protocols/awareness'
import type { AwarenessState, PresenceUser, PublicUser, Viewport, XY } from '@shared/types'
import { initialsOf } from '../nodes/safe'
import { isElementId } from '@shared/defaults'

export type Peer = {
  clientId: number
  user: PresenceUser
  selection: string[]
  editing: string | null
  presenting: AwarenessState['presenting']
}

export type RemoteCursor = {
  clientId: number
  user: PresenceUser
  x: number
  y: number
  /** Momento (reloj local) del último movimiento. */
  at: number
}

export type ViewRect = NonNullable<AwarenessState['viewRect']>

/** Estado de awareness de otra persona, ya validado. */
export type SafeState = {
  user: PresenceUser
  cursor: XY | null
  selection: string[]
  editing: string | null
  viewport: Viewport | null
  viewRect: ViewRect | null
  presenting: AwarenessState['presenting']
}

/** Datos de usuarios conocidos (id → usuario). */
export type PresenceDirectory = Readonly<Record<string, Pick<PublicUser, 'displayName' | 'color' | 'initials'>>>

type Listener = () => void

type AwarenessChange = { added: number[]; updated: number[]; removed: number[] }

// ───────────── Saneamiento ─────────────

/** Tope de ids de selección que se leen de otra persona (y que publicamos nosotros). */
export const MAX_SELECTION = 60
const MAX_ID = 128
const MAX_NAME = 64
const MAX_COORD = 1e7
const FALLBACK_COLOR = '#8b5cf6'
const HEX_COLOR = /^#[0-9a-f]{6}$/i

const EMPTY: readonly PresenceUser[] = Object.freeze([]) as readonly PresenceUser[]

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function finite(v: unknown, max = MAX_COORD): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max
}

function safeId(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= MAX_ID ? v : null
}

/** Ids de nodo (selección / edición): mismo formato que genera newId. */
function safeElementId(v: unknown): string | null {
  return isElementId(v) ? v : null
}

function cleanText(v: unknown, max: number): string {
  // eslint-disable-next-line no-control-regex
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''
}

/** Iniciales de 1 a 3 caracteres; cualquier otra cosa se descarta (se derivan del nombre). */
function shortInitials(v: unknown): string {
  const t = cleanText(v, 8)
  return t.length >= 1 && t.length <= 3 ? t : ''
}

function safeXY(v: unknown): XY | null {
  return isObj(v) && finite(v.x) && finite(v.y) ? { x: v.x, y: v.y } : null
}

function safeViewRect(v: unknown): ViewRect | null {
  if (!isObj(v)) return null
  const { x, y, width, height } = v
  if (!finite(x) || !finite(y) || !finite(width) || !finite(height)) return null
  if (width <= 0 || height <= 0) return null
  return { x, y, width, height }
}

function safeViewport(v: unknown): Viewport | null {
  if (!isObj(v)) return null
  const { x, y, zoom } = v
  if (!finite(x) || !finite(y) || !finite(zoom, 100) || zoom <= 0) return null
  return { x, y, zoom }
}

function safePresenting(v: unknown): AwarenessState['presenting'] {
  if (!isObj(v)) return null
  const { index, total } = v
  if (!Number.isInteger(index) || !Number.isInteger(total)) return null
  const i = index as number
  const t = total as number
  if (t < 1 || t > 1000 || i < 0 || i >= t) return null
  return { index: i, total: t, title: cleanText(v.title, 120) || 'Zona sin título' }
}

function safeSelection(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const s of v.slice(0, MAX_SELECTION)) {
    const id = safeElementId(s)
    if (id && !seen.has(id)) {
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

export class PresenceStore {
  readonly awareness: Awareness
  private peers: Peer[] = []
  private peersKey = ''
  private cursors: RemoteCursor[] = []
  private cursorMap = new Map<number, RemoteCursor>()
  private viewKeys = new Map<number, string>()
  private peerListeners = new Set<Listener>()
  private cursorListeners = new Set<Listener>()
  private viewListeners = new Set<(clientId: number) => void>()
  private directory: PresenceDirectory = {}
  /** Objetos PresenceUser reutilizados (misma identidad si no cambian). */
  private userCache = new Map<string, PresenceUser>()
  private selectionIndex: Record<string, readonly PresenceUser[]> = Object.create(null)
  private editingIndex: Record<string, readonly PresenceUser[]> = Object.create(null)
  private destroyed = false

  constructor(awareness: Awareness) {
    this.awareness = awareness
    awareness.on('change', this.handleChange)
    this.recomputePeers()
  }

  destroy(): void {
    this.destroyed = true
    this.awareness.off('change', this.handleChange)
    this.peerListeners.clear()
    this.cursorListeners.clear()
    this.viewListeners.clear()
  }

  get clientId(): number {
    return this.awareness.clientID
  }

  /**
   * Directorio de usuarios reales: si el id publicado existe acá, el nombre, el color y las
   * iniciales salen de acá (nadie puede "pintarse" como otra persona con otro color/nombre).
   */
  setDirectory(dir: PresenceDirectory): void {
    if (this.directory === dir) return
    this.directory = dir
    this.userCache.clear()
    this.peersKey = ''
    this.recomputePeers()
    // Los cursores guardan el usuario: los refrescamos también.
    this.refreshCursors()
  }

  // ───────────── Lectura ─────────────

  getPeers = (): Peer[] => this.peers
  getCursors = (): RemoteCursor[] => this.cursors

  /** Otras personas que tienen seleccionado cada nodo (objeto sin prototipo, arrays estables). */
  getRemoteSelections = (): Readonly<Record<string, readonly PresenceUser[]>> => this.selectionIndex
  /** Otras personas escribiendo en cada nodo (objeto sin prototipo, arrays estables). */
  getRemoteEditing = (): Readonly<Record<string, readonly PresenceUser[]>> => this.editingIndex

  /** Quiénes (otros) tienen seleccionado este nodo. Array estable mientras no cambie. */
  getSelectionFor(nodeId: string): readonly PresenceUser[] {
    return this.selectionIndex[nodeId] ?? EMPTY
  }

  /** Quiénes (otros) están escribiendo en este nodo. Array estable mientras no cambie. */
  getEditingFor(nodeId: string): readonly PresenceUser[] {
    return this.editingIndex[nodeId] ?? EMPTY
  }

  getState(clientId: number): SafeState | null {
    return this.sanitize(this.awareness.getStates().get(clientId))
  }

  getViewRect(clientId: number): ViewRect | null {
    return this.getState(clientId)?.viewRect ?? null
  }

  // ───────────── Suscripción ─────────────

  subscribePeers = (l: Listener): (() => void) => {
    this.peerListeners.add(l)
    return () => this.peerListeners.delete(l)
  }

  subscribeCursors = (l: Listener): (() => void) => {
    this.cursorListeners.add(l)
    return () => this.cursorListeners.delete(l)
  }

  /** Avisa cuando cambia el área visible (viewRect/viewport) de alguien. No en cada movimiento del cursor. */
  subscribeViewports = (l: (clientId: number) => void): (() => void) => {
    this.viewListeners.add(l)
    return () => this.viewListeners.delete(l)
  }

  // ───────────── Publicación (estado local) ─────────────

  setLocal<K extends keyof AwarenessState>(field: K, value: AwarenessState[K]): void {
    if (this.destroyed) return
    const cur = this.awareness.getLocalState()
    if (!cur) return
    this.awareness.setLocalStateField(field, value)
  }

  setViewport(viewport: Viewport, viewRect: ViewRect): void {
    if (this.destroyed || !this.awareness.getLocalState()) return
    const cur = this.awareness.getLocalState() ?? {}
    this.awareness.setLocalState({ ...cur, viewport, viewRect })
  }

  // ───────────── Interno ─────────────

  private safeUser(raw: unknown): PresenceUser | null {
    if (!isObj(raw)) return null
    const id = safeId(raw.id)
    if (!id || id.length > MAX_NAME) return null
    const known = Object.hasOwn(this.directory, id) ? this.directory[id] : undefined
    const name = cleanText(known?.displayName, MAX_NAME) || cleanText(raw.name, MAX_NAME)
    if (!name) return null
    const colorSrc = known && HEX_COLOR.test(known.color) ? known.color : raw.color
    const color = typeof colorSrc === 'string' && HEX_COLOR.test(colorSrc) ? colorSrc.toLowerCase() : FALLBACK_COLOR
    const initials = shortInitials(known?.initials) || shortInitials(raw.initials) || initialsOf(name)
    const key = `${id}\u0000${name}\u0000${color}\u0000${initials}`
    let user = this.userCache.get(key)
    if (!user) {
      user = { id, name, color, initials }
      this.userCache.set(key, user)
    }
    return user
  }

  private sanitize(raw: unknown): SafeState | null {
    if (!isObj(raw)) return null
    const user = this.safeUser(raw.user)
    if (!user) return null
    return {
      user,
      cursor: safeXY(raw.cursor),
      selection: safeSelection(raw.selection),
      editing: safeElementId(raw.editing),
      viewport: safeViewport(raw.viewport),
      viewRect: safeViewRect(raw.viewRect),
      presenting: safePresenting(raw.presenting),
    }
  }

  private refreshCursors(): void {
    if (!this.cursorMap.size) return
    const states = this.awareness.getStates()
    for (const [id, c] of this.cursorMap) {
      const st = this.sanitize(states.get(id))
      if (!st) this.cursorMap.delete(id)
      else if (st.user !== c.user) this.cursorMap.set(id, { ...c, user: st.user })
    }
    this.cursors = Array.from(this.cursorMap.values())
    this.cursorListeners.forEach((l) => l())
  }

  private handleChange = ({ added, updated, removed }: AwarenessChange): void => {
    if (this.destroyed) return
    const me = this.awareness.clientID
    const states = this.awareness.getStates()
    let cursorsChanged = false
    const now = Date.now()
    const viewChanged: number[] = []

    for (const id of [...added, ...updated]) {
      if (id === me) continue
      const st = this.sanitize(states.get(id))

      // Viewport: solo avisamos si de verdad cambió (no en cada movimiento del cursor).
      const r = st?.viewRect
      const vk = r ? `${r.x}|${r.y}|${r.width}|${r.height}` : ''
      if ((this.viewKeys.get(id) ?? '') !== vk) {
        this.viewKeys.set(id, vk)
        if (vk) viewChanged.push(id)
      }

      const prev = this.cursorMap.get(id)
      if (!st || !st.cursor) {
        if (prev) {
          this.cursorMap.delete(id)
          cursorsChanged = true
        }
        continue
      }
      const { x, y } = st.cursor
      if (!prev || prev.x !== x || prev.y !== y || prev.user !== st.user) {
        this.cursorMap.set(id, { clientId: id, user: st.user, x, y, at: prev && prev.x === x && prev.y === y ? prev.at : now })
        cursorsChanged = true
      }
    }
    for (const id of removed) {
      if (this.cursorMap.delete(id)) cursorsChanged = true
      this.viewKeys.delete(id)
    }
    if (cursorsChanged) {
      this.cursors = Array.from(this.cursorMap.values())
      this.cursorListeners.forEach((l) => l())
    }

    this.recomputePeers()

    for (const id of viewChanged) this.viewListeners.forEach((l) => l(id))
  }

  private recomputePeers(): void {
    const me = this.awareness.clientID
    const out: Peer[] = []
    this.awareness.getStates().forEach((raw, clientId) => {
      if (clientId === me) return
      const st = this.sanitize(raw)
      if (!st) return
      out.push({ clientId, user: st.user, selection: st.selection, editing: st.editing, presenting: st.presenting })
    })
    out.sort((a, b) => a.clientId - b.clientId)
    const key = JSON.stringify(out)
    if (key === this.peersKey) return
    this.peersKey = key
    this.peers = out
    this.rebuildIndexes()
    this.peerListeners.forEach((l) => l())
  }

  /** nodeId → personas, reutilizando los arrays de los nodos que no cambiaron. */
  private rebuildIndexes(): void {
    const sel: Record<string, PresenceUser[]> = Object.create(null)
    const edit: Record<string, PresenceUser[]> = Object.create(null)
    for (const p of this.peers) {
      for (const id of p.selection) (sel[id] ??= []).push(p.user)
      if (p.editing) (edit[p.editing] ??= []).push(p.user)
    }
    this.selectionIndex = stabilize(this.selectionIndex, sel)
    this.editingIndex = stabilize(this.editingIndex, edit)
  }
}

function sameUsers(a: readonly PresenceUser[], b: readonly PresenceUser[]): boolean {
  return a.length === b.length && a.every((u, i) => u === b[i])
}

function stabilize(
  prev: Record<string, readonly PresenceUser[]>,
  next: Record<string, PresenceUser[]>,
): Record<string, readonly PresenceUser[]> {
  const out: Record<string, readonly PresenceUser[]> = Object.create(null)
  let changed = Object.keys(prev).length !== Object.keys(next).length
  for (const id of Object.keys(next)) {
    const old = prev[id]
    const list = next[id]!
    if (old && sameUsers(old, list)) out[id] = old
    else {
      out[id] = list
      changed = true
    }
  }
  return changed ? out : prev
}
