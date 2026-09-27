/**
 * CONTRATO entre el lienzo (quien provee el contexto) y los componentes de
 * nodos / aristas / inspector (quienes lo consumen).
 *
 * El provider se implementa en src/board/BoardProvider.tsx. Este archivo solo
 * define tipos, el Context y el hook. No agregar lógica acá.
 */
import { createContext, useContext } from 'react'
import type * as Y from 'yjs'
import type {
  EdgeData,
  NodeKind,
  PresenceUser,
  PublicUser,
  StoredEdge,
  StoredNode,
  Viewport,
  WNodeData,
  XY,
} from '@shared/types'
import type { NodeGeometryPatch } from '@shared/yboard'
import type { MakeNodeOptions } from '@shared/defaults'

/** Estado de conexión con el servidor en tiempo real. */
export type SyncStatus = 'connecting' | 'connected' | 'disconnected'

/**
 * Acciones de edición. TODAS escriben en el Y.Doc (se sincronizan a los demás
 * y entran en deshacer/rehacer). Nunca mutar nodos de React Flow directamente.
 */
export type BoardActions = {
  /** Crea un nodo del tipo dado en `position` (coordenadas de lienzo). Devuelve el id. Lo deja seleccionado. */
  addNode: <K extends NodeKind>(kind: K, position: XY, opts?: MakeNodeOptions<K>) => string
  /** Agrega nodos/aristas ya armados (pegar, importar, duplicar). */
  addContent: (nodes: StoredNode[], edges: StoredEdge[]) => void
  /** Mezcla superficial sobre `data`. Valores undefined borran el campo. No cambia `kind`. */
  updateNodeData: (id: string, patch: Partial<Record<keyof WNodeData | string, unknown>>) => void
  /** Geometría de un nodo (posición, width/height, zIndex). null borra el campo. */
  updateNode: (id: string, patch: NodeGeometryPatch) => void
  /** Geometría de varios nodos en un solo paso de deshacer (alinear, distribuir, auto-layout). */
  updateNodes: (patches: Array<{ id: string; patch: NodeGeometryPatch }>) => void
  /** Borra nodos y sus conexiones. */
  removeNodes: (ids: string[]) => void
  /** Duplica nodos (y las aristas entre ellos) con un desplazamiento. Devuelve los ids nuevos. */
  duplicateNodes: (ids: string[], offset?: XY) => string[]
  /** Crea una conexión. Devuelve el id. `data.kind` por defecto = el "tipo de conexión" activo en la barra. */
  addEdge: (edge: {
    source: string
    target: string
    sourceHandle?: string | null
    targetHandle?: string | null
    data?: Partial<EdgeData>
  }) => string
  updateEdgeData: (id: string, patch: Partial<EdgeData>) => void
  /** Cambia extremos de una conexión (reconectar, invertir sentido). */
  updateEdge: (
    id: string,
    patch: Partial<Pick<StoredEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>>,
  ) => void
  removeEdges: (ids: string[]) => void
  /** Borra nodos (con sus conexiones) y conexiones sueltas en un solo paso de deshacer. */
  removeElements: (nodeIds: string[], edgeIds: string[]) => void
  /** Suma/quita el voto del usuario actual. */
  toggleVote: (nodeId: string) => void
  addComment: (nodeId: string, text: string) => void
  removeComment: (nodeId: string, commentId: string) => void
  bringToFront: (ids: string[]) => void
  sendToBack: (ids: string[]) => void
  /** Deja seleccionados exactamente estos nodos (y deselecciona el resto). */
  selectNodes: (ids: string[]) => void
  /** Centra y hace zoom sobre estos nodos (animado). */
  focusNodes: (ids: string[]) => void
  undo: () => void
  redo: () => void
}

export type BoardContextValue = {
  boardId: string
  boardName: string
  doc: Y.Doc
  syncStatus: SyncStatus
  /** true cuando ya se recibió el estado inicial del servidor. */
  synced: boolean
  me: PublicUser
  users: PublicUser[]
  usersById: Record<string, PublicUser>
  actions: BoardActions
  canUndo: boolean
  canRedo: boolean
  /** Nodo cuyo texto se está editando inline en ESTE cliente (se publica en awareness). */
  editingNodeId: string | null
  setEditingNodeId: (id: string | null) => void
  /** Otros usuarios (no yo) que tienen seleccionado cada nodo. nodeId → usuarios. */
  remoteSelections: Record<string, PresenceUser[]>
  /** Otros usuarios (no yo) editando el texto de cada nodo. nodeId → usuarios. */
  remoteEditing: Record<string, PresenceUser[]>
  /** Tipo de conexión que se usa al crear nuevas conexiones (elegido en la barra). */
  edgeKindForNew: EdgeData['kind']
  setEdgeKindForNew: (k: EdgeData['kind']) => void
  /** Viewport actual del lienzo local. */
  getViewport: () => Viewport
}

export const BoardContext = createContext<BoardContextValue | null>(null)

export function useBoard(): BoardContextValue {
  const ctx = useContext(BoardContext)
  if (!ctx) throw new Error('useBoard() debe usarse dentro de <BoardProvider>')
  return ctx
}

/**
 * Solo las acciones (objeto estable: no cambia con la presencia, la edición ni el deshacer).
 * Preferilo a `useBoard()` en componentes que se repiten por nodo/arista y solo necesitan
 * escribir, así no se re-renderizan cuando otra persona selecciona algo.
 */
export const BoardActionsContext = createContext<BoardActions | null>(null)

export function useBoardActions(): BoardActions {
  const ctx = useContext(BoardActionsContext)
  if (!ctx) throw new Error('useBoardActions() debe usarse dentro de <BoardProvider>')
  return ctx
}
