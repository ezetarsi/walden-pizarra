/**
 * Lo que un nodo necesita del BoardContext, estabilizado para que el cuerpo del nodo (memo)
 * no se vuelva a renderizar cada vez que cambia algo del contexto que no le afecta
 * (otra persona selecciona otro nodo, se habilita "deshacer", alguien empieza a escribir…).
 *
 * Patrón: el componente de nodo (registrado en nodeTypes) es un envoltorio finito que llama a
 * estos hooks y le pasa el resultado a su "View" memoizada.
 */
import { useMemo } from 'react'
import type { PresenceUser, PublicUser } from '@shared/types'
import { useBoardActions, type BoardActions } from '../BoardContext'
import { useBoardInternals, useNodePresence } from '../internals'

export type NodeBoard = {
  /** Otras personas que tienen este nodo seleccionado. */
  selectedBy: readonly PresenceUser[] | undefined
  /** Otras personas escribiendo en este nodo. */
  editingBy: readonly PresenceUser[] | undefined
  meId: string
  actions: BoardActions
  usersById: Record<string, PublicUser>
}

/**
 * La presencia sale del PresenceStore (ya saneada, índices sin prototipo y arrays estables por
 * nodo): el envoltorio solo re-renderiza cuando cambia la lista de ESTE nodo.
 */
export function useNodeBoard(id: string): NodeBoard {
  const actions = useBoardActions()
  const { me, usersById } = useBoardInternals()
  const presence = useNodePresence(id)
  const selectedBy = presence.selectedBy.length ? presence.selectedBy : undefined
  const editingBy = presence.editingBy.length ? presence.editingBy : undefined
  const meId = me.id
  return useMemo(
    () => ({ selectedBy, editingBy, meId, actions, usersById }),
    [selectedBy, editingBy, meId, actions, usersById],
  )
}
