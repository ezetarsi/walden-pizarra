/**
 * Contexto interno del lienzo (no es contrato): acceso al binding de React Flow,
 * al store de presencia y al Y.Doc/provider para los componentes de src/board/.
 */
import { createContext, useCallback, useContext, useSyncExternalStore } from 'react'
import type { BoardSummary, PresenceUser, PublicUser } from '@shared/types'
import type { FlowBinding } from './useFlowBinding'
import type { PresenceStore } from './presence/PresenceStore'
import type { YBoard } from './useYBoard'

/** Store mínimo de "qué nodo edito" para suscribirse por nodo (sin re-render global). */
export class EditingStore {
  private id: string | null = null
  private listeners = new Set<() => void>()

  get = (): string | null => this.id

  set(id: string | null): void {
    if (this.id === id) return
    this.id = id
    this.listeners.forEach((l) => l())
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
}

export type BoardInternals = {
  binding: FlowBinding
  presence: PresenceStore
  yboard: YBoard
  /** Datos de la pizarra según la API (nombre/emoji originales, etc.). */
  summary: BoardSummary
  /** Emoji efectivo (en vivo si alguien lo cambió). */
  boardEmoji: string
  /** Nodo que se está editando en este cliente (mismo valor que useBoard().editingNodeId). */
  editing: EditingStore
  /** Igual que useBoard().setEditingNodeId (estable). */
  setEditingNodeId: (id: string | null) => void
  /** Campos estables de useBoard(), para componentes por nodo que no deben re-renderizar con el contexto. */
  me: PublicUser
  usersById: Record<string, PublicUser>
}

export const BoardInternalsContext = createContext<BoardInternals | null>(null)

export function useBoardInternals(): BoardInternals {
  const ctx = useContext(BoardInternalsContext)
  if (!ctx) throw new Error('useBoardInternals() debe usarse dentro de <BoardProvider>')
  return ctx
}

/**
 * Presencia remota de UN nodo: quiénes lo tienen seleccionado y quiénes escriben en él.
 * Solo re-renderiza cuando cambia la lista de ESE nodo (arrays estables).
 */
export function useNodePresence(nodeId: string): { selectedBy: readonly PresenceUser[]; editingBy: readonly PresenceUser[] } {
  const { presence } = useBoardInternals()
  const getSel = useCallback(() => presence.getSelectionFor(nodeId), [presence, nodeId])
  const getEdit = useCallback(() => presence.getEditingFor(nodeId), [presence, nodeId])
  const selectedBy = useSyncExternalStore(presence.subscribePeers, getSel)
  const editingBy = useSyncExternalStore(presence.subscribePeers, getEdit)
  return { selectedBy, editingBy }
}

/** true si ESTE nodo se está editando inline en este cliente (re-render solo al entrar/salir). */
export function useIsEditingNode(nodeId: string): boolean {
  const { editing } = useBoardInternals()
  const get = useCallback(() => editing.get() === nodeId, [editing, nodeId])
  return useSyncExternalStore(editing.subscribe, get)
}
