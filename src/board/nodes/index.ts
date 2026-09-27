/**
 * Registro de tipos de nodo para React Flow + props extra por tipo (contrato con el lienzo).
 * `nodeTypes` se define a nivel de módulo (nunca dentro de un componente).
 */
import type { NodeTypes } from '@xyflow/react'
import type { StoredNode } from '@shared/types'
import { DEFAULT_NODE_SIZE } from '@shared/defaults'
import { KIND_META, STATUS_META } from '../catalog'
import type { WFlowNode } from '../flowTypes'
import { ActorNode } from './ActorNode'
import { ModuleNode } from './ModuleNode'
import { NoteNode } from './NoteNode'
import { SystemNode } from './SystemNode'
import { TextNode } from './TextNode'
import { ZoneNode } from './ZoneNode'
import { maybeKey, str } from './safe'

export const nodeTypes: NodeTypes = {
  system: SystemNode,
  note: NoteNode,
  module: ModuleNode,
  actor: ActorNode,
  zone: ZoneNode,
  text: TextNode,
}

/**
 * Las zonas van siempre por debajo del resto. React Flow suma 1000 al z-index de un nodo
 * seleccionado (elevateNodesOnSelect), así que restamos 2000 para que una zona seleccionada
 * tampoco tape a los nodos que contiene. Se respeta el orden relativo entre zonas (node.zIndex).
 */
export const ZONE_Z_OFFSET = 2000

function ariaLabelOf(node: StoredNode): string {
  const kind = maybeKey(KIND_META, node.type)
  const kindLabel = kind ? KIND_META[kind].label : 'Nodo'
  const title = str(node.data?.title).trim() || 'sin título'
  if (node.data?.kind === 'system') {
    const status = maybeKey(STATUS_META, node.data.status)
    if (status) return `${kindLabel}: ${title} (${STATUS_META[status].label})`
  }
  return `${kindLabel}: ${title}`
}

export function toRFNodeExtras(node: StoredNode): Partial<WFlowNode> {
  const ariaLabel = ariaLabelOf(node)
  if (node.type === 'zone') {
    const extras: Partial<WFlowNode> = {
      className: 'wz-zone-node',
      dragHandle: '.wz-drag-handle',
      zIndex: (node.zIndex ?? 0) - ZONE_Z_OFFSET,
      ariaLabel,
    }
    // Documentos viejos sin tamaño: la zona necesita uno fijo.
    if (node.width === undefined) extras.width = DEFAULT_NODE_SIZE.zone.w
    if (node.height === undefined) extras.height = DEFAULT_NODE_SIZE.zone.h
    return extras
  }
  // `wz-fixed-w`: el usuario le fijó el ancho (el CSS deja de imponer el ancho automático).
  return node.width !== undefined ? { className: 'wz-fixed-w', ariaLabel } : { ariaLabel }
}

export { NodeShell } from './NodeShell'
export { EditableText, InlineEditor } from './EditableText'
