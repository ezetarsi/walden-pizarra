/**
 * Fábrica del patrón "envoltorio finito + vista memoizada" que usan todos los nodos.
 *
 * El envoltorio (lo que se registra en nodeTypes) lee el contexto y React Flow lo re-renderiza
 * seguido (cada cambio del contexto, cada frame de un arrastre porque cambia la posición).
 * La vista solo recibe lo que la afecta (id, data, selected, estado de edición, presencia),
 * así que el trabajo pesado se saltea casi siempre.
 */
import { memo, type ComponentType } from 'react'
import { Trash2 } from 'lucide-react'
import type { NodeDataOf, NodeKind } from '@shared/types'
import { WidgetErrorBoundary } from '@/components/ErrorBoundary'
import { Button } from '@/ui'
import type { WNodeProps } from '../flowTypes'
import { useInlineEdit, type InlineEdit } from './useInlineEdit'
import { useNodeBoard, type NodeBoard } from './useNodeBoard'

export type NodeViewProps<K extends NodeKind> = {
  id: string
  data: NodeDataOf<K>
  selected: boolean
  isConnectable: boolean
  edit: InlineEdit
  board: NodeBoard
}

export function withNodeBoard<K extends NodeKind>(View: ComponentType<NodeViewProps<K>>, displayName: string) {
  function NodeWithBoard({ id, data, selected, isConnectable }: WNodeProps<K>) {
    const board = useNodeBoard(id)
    const edit = useInlineEdit(id)
    // Si el nodo falla al renderizar (dato con forma inesperada) se apaga solo ese nodo: queda una
    // tarjeta con "Reintentar" y "Eliminar" (deshacible con Ctrl+Z). Un cambio de `data` reintenta solo.
    return (
      <WidgetErrorBoundary
        label="este elemento"
        resetKey={data}
        className="nodrag nopan w-[260px]"
        actions={
          <Button size="sm" variant="ghost" icon={Trash2} className="nodrag" onClick={() => board.actions.removeNodes([id])}>
            Eliminar
          </Button>
        }
      >
        <View id={id} data={data} selected={!!selected} isConnectable={isConnectable} edit={edit} board={board} />
      </WidgetErrorBoundary>
    )
  }
  NodeWithBoard.displayName = displayName
  return memo(NodeWithBoard)
}
