/**
 * Resolución defensiva del estilo de una conexión (tipo, acento, color, trazado).
 * Compartido por FlowEdge, ConnectionLine y toRFEdgeExtras.
 */
import type { EdgeData, EdgeKind, EdgePath } from '@shared/types'
import { ACCENT_HEX, EDGE_KIND_META, EDGE_PATH_META, type EdgeKindMeta } from '../catalog'
import { maybeKey, pickKey } from '../nodes/safe'

export type ResolvedEdgeStyle = {
  kind: EdgeKind
  meta: EdgeKindMeta
  color: string
  path: EdgePath
}

export function resolveEdgeStyle(data: Partial<EdgeData> | undefined | null): ResolvedEdgeStyle {
  const kind = pickKey(EDGE_KIND_META, data?.kind, 'relacion')
  const meta = EDGE_KIND_META[kind]
  const accent = maybeKey(ACCENT_HEX, data?.accent) ?? meta.accent
  const path = pickKey(EDGE_PATH_META, data?.path, 'curva')
  return { kind, meta, color: ACCENT_HEX[accent], path }
}

export function edgeKindColor(kind: EdgeKind): string {
  const k = pickKey(EDGE_KIND_META, kind, 'relacion')
  return ACCENT_HEX[EDGE_KIND_META[k].accent]
}
