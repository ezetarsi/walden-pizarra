/**
 * Tipos de React Flow para Walden. Contrato entre lienzo, nodos, aristas e inspector.
 */
import type { Edge, EdgeProps, Node, NodeProps } from '@xyflow/react'
import type { EdgeData, NodeDataOf, NodeKind, WNodeData } from '@shared/types'

/** Nodo de React Flow tal como vive en el estado del lienzo. `type` === `data.kind`. */
export type WFlowNode = Node<WNodeData, NodeKind>
/** Nodo tipado para un tipo concreto (útil en los componentes de nodo). */
export type WNodeOf<K extends NodeKind> = Node<NodeDataOf<K>, K>
export type WNodeProps<K extends NodeKind> = NodeProps<WNodeOf<K>>

/** Todas las aristas usan un único tipo custom: 'flow'. El estilo sale de data.kind. */
export const EDGE_TYPE = 'flow' as const
export type WFlowEdge = Edge<EdgeData, typeof EDGE_TYPE>
export type WEdgeProps = EdgeProps<WFlowEdge>
