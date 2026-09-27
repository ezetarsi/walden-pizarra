/**
 * Hooks de lectura para el inspector. Leen del store de React Flow con
 * selectores baratos y comparaciones superficiales, para no re-renderizar el
 * panel en cada movimiento del lienzo (arrastres, zoom, etc.).
 */
import { useCallback, useMemo } from 'react'
import { useStore, useStoreApi, type ReactFlowState } from '@xyflow/react'
import type { EdgeData, NodeKind, WNodeData } from '@shared/types'
import type { WFlowEdge, WFlowNode } from '../flowTypes'
import { sortZonesForPresentation } from '../presentationOrder'
import { normalizeEdgeData, normalizeNodeData } from '../nodes/normalize'
import { maybeKey, str, strArr } from '../nodes/safe'
import { KIND_META } from '../catalog'
import { normalize } from './iconKeywords'

const SEP = '\u0001'
const GROUP = '\u0002'

/** Clave de texto con los ids seleccionados: comparar strings es gratis. */
function selectSelectionKey(s: ReactFlowState): string {
  let nodes = ''
  for (const n of s.nodes) if (n.selected) nodes += nodes ? SEP + n.id : n.id
  let edges = ''
  for (const e of s.edges) if (e.selected) edges += edges ? SEP + e.id : e.id
  return nodes + GROUP + edges
}

export type SelectionIds = { nodeIds: string[]; edgeIds: string[] }

/** ids de nodos y aristas seleccionados (solo re-renderiza cuando cambia la selección). */
export function useSelectionIds(): SelectionIds {
  const key = useStore(selectSelectionKey)
  return useMemo(() => {
    const [n = '', e = ''] = key.split(GROUP)
    return { nodeIds: n ? n.split(SEP) : [], edgeIds: e ? e.split(SEP) : [] }
  }, [key])
}

/** Igualdad superficial de objetos planos (claves y valores con Object.is). */
export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  const ra = a as Record<string, unknown>
  const rb = b as Record<string, unknown>
  for (const k of ka) if (!Object.prototype.hasOwnProperty.call(rb, k) || !Object.is(ra[k], rb[k])) return false
  return true
}

/** Igualdad de listas de objetos planos (elemento a elemento, superficial). */
export function shallowListEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (!shallowEqual(a[i], b[i])) return false
  return true
}

type RawNodeData = { data: unknown; type: unknown } | undefined

/**
 * `data` de un nodo, normalizada (ver nodes/normalize.ts): en el lienzo `data` es el
 * `StoredNode.data` tal como está en el Y.Doc (SPEC §3.1), y el documento puede traer
 * cualquier cosa (importaciones, otros clientes, snapshots viejos). El inspector nunca
 * lee la data cruda: así un nodo raro no rompe el panel.
 */
export function useNodeData(id: string): WNodeData | undefined {
  const raw = useStore(
    useCallback((s: ReactFlowState): RawNodeData => {
      const n = s.nodeLookup.get(id)
      return n ? { data: n.data, type: n.type } : undefined
    }, [id]),
    shallowEqual,
  )
  // Se normaliza solo cuando cambia la data cruda (misma referencia → mismo objeto).
  return useMemo(() => (raw ? (normalizeNodeData(raw.data, raw.type) ?? undefined) : undefined), [raw])
}

export type NodeLabel = { title: string; kind: NodeKind }

/** Título y tipo de un nodo (para "Origen → Destino"). */
export function useNodeLabel(id: string): NodeLabel | null {
  return useStore(
    useCallback(
      (s: ReactFlowState): NodeLabel | null => {
        const n = s.nodeLookup.get(id)
        if (!n) return null
        const d = n.data as Partial<Record<string, unknown>> | undefined
        const kind = maybeKey(KIND_META, d?.kind) ?? maybeKey(KIND_META, n.type) ?? 'note'
        return { title: str(d?.title), kind }
      },
      [id],
    ),
    shallowEqual,
  )
}

export type EdgeRecord = {
  source: string
  target: string
  sourceHandle: string | null
  targetHandle: string | null
  data: EdgeData
}

function edgeRecordEqual(a: EdgeRecord | null, b: EdgeRecord | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.source === b.source &&
    a.target === b.target &&
    a.sourceHandle === b.sourceHandle &&
    a.targetHandle === b.targetHandle &&
    shallowEqual(a.data, b.data)
  )
}

/** Extremos + data de una arista. */
export function useEdgeRecord(id: string): EdgeRecord | null {
  const rec = useStore(
    useCallback((s: ReactFlowState): EdgeRecord | null => {
      const e = s.edgeLookup.get(id)
      if (!e || !e.data) return null
      return {
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? null,
        targetHandle: e.targetHandle ?? null,
        // Las aristas del lienzo llevan `data: StoredEdge.data` (SPEC §3.1); se normaliza abajo.
        data: e.data as EdgeData,
      }
    }, [id]),
    edgeRecordEqual,
  )
  return useMemo(() => (rec ? { ...rec, data: normalizeEdgeData(rec.data) } : null), [rec])
}

/** Store tipado con los nodos/aristas de Walden (para lecturas puntuales en handlers). */
export function useWaldenStoreApi() {
  return useStoreApi<WFlowNode, WFlowEdge>()
}

/** Orden de presentación de las zonas (mismo criterio que el modo presentación del lienzo). */
function selectZoneOrderKey(s: ReactFlowState): string {
  // Los nodos del lienzo son WFlowNode (SPEC §3.1); React Flow los tipa como Node genérico.
  return sortZonesForPresentation(s.nodes as WFlowNode[])
    .map((z) => z.id)
    .join(SEP)
}

/** Lugar de una zona en la presentación (0-based) y total de zonas. */
export function useZonePosition(id: string): { index: number; total: number } | null {
  const key = useStore(selectZoneOrderKey)
  return useMemo(() => {
    const ids = key ? key.split(SEP) : []
    const index = ids.indexOf(id)
    return index < 0 ? null : { index, total: ids.length }
  }, [key, id])
}

/** Textos únicos (sin distinguir mayúsculas/tildes) ordenados por frecuencia. */
export function collectStrings(nodes: readonly WFlowNode[], pick: (d: WNodeData) => unknown): string[] {
  const counts = new Map<string, { text: string; n: number }>()
  for (const node of nodes) {
    // Datos crudos del documento: solo strings (un tag numérico no debe romper las sugerencias).
    for (const raw of strArr(pick(node.data))) {
      const text = raw.trim()
      if (!text) continue
      const k = normalize(text)
      const cur = counts.get(k)
      if (cur) cur.n++
      else counts.set(k, { text, n: 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.text.localeCompare(b.text, 'es')).map((c) => c.text)
}
