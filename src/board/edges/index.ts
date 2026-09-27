/**
 * Registro de aristas para React Flow + props extra por arista (contrato con el lienzo).
 * `edgeTypes` se define a nivel de módulo (nunca dentro de un componente).
 */
import { MarkerType, type DefaultEdgeOptions, type EdgeMarker, type EdgeTypes } from '@xyflow/react'
import type { StoredEdge } from '@shared/types'
import { EDGE_TYPE, type WFlowEdge } from '../flowTypes'
import { resolveEdgeStyle } from './edgeStyle'
import { FlowEdge } from './FlowEdge'

export const edgeTypes: EdgeTypes = {
  [EDGE_TYPE]: FlowEdge,
}

/** Área invisible alrededor de la línea para poder clickearla cómodo. */
export const EDGE_INTERACTION_WIDTH = 24

export const defaultEdgeOptions: DefaultEdgeOptions = {
  type: EDGE_TYPE,
  interactionWidth: EDGE_INTERACTION_WIDTH,
}

/** Flecha cerrada del color de la arista; tamaño fijo en px (no escala con el grosor del trazo). */
function arrow(color: string): EdgeMarker {
  return { type: MarkerType.ArrowClosed, color, width: 28, height: 28, markerUnits: 'userSpaceOnUse' }
}

export function toRFEdgeExtras(edge: StoredEdge): Partial<WFlowEdge> {
  const { meta, color } = resolveEdgeStyle(edge.data)
  const label = typeof edge.data?.label === 'string' ? edge.data.label.trim() : ''
  const extras: Partial<WFlowEdge> = {
    interactionWidth: EDGE_INTERACTION_WIDTH,
    ariaLabel: label ? `Conexión (${meta.label.toLowerCase()}): ${label}` : `Conexión: ${meta.label.toLowerCase()}`,
  }
  if (meta.arrow || meta.bidirectional) extras.markerEnd = arrow(color)
  if (meta.bidirectional) extras.markerStart = arrow(color)
  return extras
}

export { FlowEdge } from './FlowEdge'
export { ConnectionLine } from './ConnectionLine'
