/**
 * Estado de edición inline de un nodo.
 *
 * La fuente de verdad de "qué nodo se está editando" es `useBoard().editingNodeId` (acá se lee
 * del EditingStore, así solo re-renderiza el nodo que entra o sale de edición)
 * (se publica en awareness para que los demás vean "Brian está escribiendo…").
 * Acá solo recordamos QUÉ campo del nodo se edita (título, descripción, rol).
 *
 * - Si el lienzo pone `editingNodeId = id` (nodo nuevo, Enter/F2) → se edita el título.
 * - Doble clic en un campo → `start(campo)`.
 * - Enter / blur → guardar y `exit()`. Esc → `exit()` sin guardar.
 * - Tab → `switchTo(otroCampo)` sin salir de la edición.
 */
import { useCallback, useLayoutEffect, useMemo, useState } from 'react'
import { useBoardActions } from '../BoardContext'
import { useBoardInternals, useIsEditingNode } from '../internals'

export type EditField = 'title' | 'description' | 'role'

export type InlineEdit = {
  /** Campo en edición en este nodo, o null si el nodo no se está editando. */
  field: EditField | null
  start: (field: EditField) => void
  switchTo: (field: EditField) => void
  /** Sale del modo edición (si este nodo sigue siendo el que se edita). */
  exit: () => void
  /** Guarda un campo (undefined borra el campo). */
  save: (field: EditField, value: string | undefined) => void
}

export function useInlineEdit(id: string): InlineEdit {
  const actions = useBoardActions()
  const { editing: editingStore, setEditingNodeId } = useBoardInternals()
  const editing = useIsEditingNode(id)
  const [field, setField] = useState<EditField>('title')

  // Al salir de edición, el próximo ingreso "externo" (Enter/F2/nodo nuevo) arranca por el título.
  useLayoutEffect(() => {
    if (!editing) setField('title')
  }, [editing])

  const start = useCallback(
    (f: EditField) => {
      setField(f)
      setEditingNodeId(id)
    },
    [id, setEditingNodeId],
  )

  const switchTo = useCallback((f: EditField) => setField(f), [])

  const exit = useCallback(() => {
    // Solo si este nodo sigue siendo el que se edita (no pisar la edición de otro nodo).
    if (editingStore.get() === id) setEditingNodeId(null)
  }, [id, editingStore, setEditingNodeId])

  const save = useCallback(
    (f: EditField, value: string | undefined) => {
      actions.updateNodeData(id, { [f]: value })
    },
    [actions, id],
  )

  return useMemo(
    () => ({ field: editing ? field : null, start, switchTo, exit, save }),
    [editing, field, start, switchTo, exit, save],
  )
}
