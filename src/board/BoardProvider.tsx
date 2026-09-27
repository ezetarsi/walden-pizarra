/**
 * Implementación de BoardContext: acciones sobre el Y.Doc (con LOCAL_ORIGIN, así
 * entran en deshacer/rehacer), estado de deshacer, edición inline y presencia.
 *
 * Debe montarse dentro de <ReactFlowProvider> (usa useReactFlow para enfocar nodos) y de
 * <CanvasUiProvider> (enfocar nodos deja de seguir a otra persona).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useReactFlow } from '@xyflow/react'
import type { BoardSummary, EdgeKind, PresenceUser, PublicUser, StoredNode } from '@shared/types'
import { makeEdge, makeNode, newId } from '@shared/defaults'
import {
  addEdges,
  addNodeComment,
  addNodes,
  LOCAL_ORIGIN,
  patchEdge,
  patchEdgeData,
  patchNode,
  patchNodeData,
  patchNodes,
  readEdges,
  readNode,
  readNodes,
  removeEdges,
  removeNodeComment,
  removeNodes,
  toggleNodeVote,
  type NodeGeometryPatch,
} from '@shared/yboard'
import { BoardActionsContext, BoardContext, type BoardActions, type BoardContextValue, type SyncStatus } from './BoardContext'
import type { WFlowEdge, WFlowNode } from './flowTypes'
import { BoardInternalsContext, EditingStore, type BoardInternals } from './internals'
import { FlowBinding } from './useFlowBinding'
import type { YBoard } from './useYBoard'
import { cloneWithNewIds, collectForCopy } from './clipboard'
import { useCanvasUi } from './canvasUi'
import { MAX_SELECTION } from './presence/PresenceStore'
import { fitPadding, motionMs } from './utils'

export type BoardProviderProps = {
  boardId: string
  boardName: string
  boardEmoji: string
  summary: BoardSummary
  yboard: YBoard
  syncStatus: SyncStatus
  synced: boolean
  me: PublicUser
  users: PublicUser[]
  usersById: Record<string, PublicUser>
  children: ReactNode
}

export function BoardProvider({
  boardId,
  boardName,
  boardEmoji,
  summary,
  yboard,
  syncStatus,
  synced,
  me,
  users,
  usersById,
  children,
}: BoardProviderProps) {
  const { doc, undoManager, presence } = yboard
  const rf = useReactFlow<WFlowNode, WFlowEdge>()
  const { setFollowing } = useCanvasUi()
  const setFollowingRef = useRef(setFollowing)
  setFollowingRef.current = setFollowing

  // Nombre, color e iniciales de la presencia salen del directorio de usuarios (no del otro cliente).
  useLayoutEffect(() => presence.setDirectory(usersById), [presence, usersById])

  // ── Binding Yjs ⇄ React Flow (store externo) ──
  const binding = useMemo(() => new FlowBinding(doc, undoManager), [doc, undoManager])
  useEffect(() => binding.start(), [binding])

  // ── Deshacer / rehacer ──
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  useEffect(() => {
    const update = () => {
      setCanUndo(undoManager.canUndo())
      setCanRedo(undoManager.canRedo())
    }
    update()
    undoManager.on('stack-item-added', update)
    undoManager.on('stack-item-popped', update)
    undoManager.on('stack-cleared', update)
    return () => {
      undoManager.off('stack-item-added', update)
      undoManager.off('stack-item-popped', update)
      undoManager.off('stack-cleared', update)
    }
  }, [undoManager])

  // ── Edición inline (se publica en awareness) ──
  const [editingNodeId, setEditingState] = useState<string | null>(null)
  const editingStore = useMemo(() => new EditingStore(), [])
  const setEditingNodeId = useCallback(
    (id: string | null) => {
      setEditingState(id)
      editingStore.set(id)
      presence.setLocal('editing', id)
    },
    [presence, editingStore],
  )

  // ── Tipo de conexión para las nuevas ──
  const [edgeKindForNew, setEdgeKindForNew] = useState<EdgeKind>('datos')

  // ── Presencia remota (sin cursores) ──
  // El store arma los índices nodeId → personas (objetos sin prototipo, arrays estables por nodo).
  const remoteSelections = useSyncExternalStore(presence.subscribePeers, presence.getRemoteSelections) as Record<string, PresenceUser[]>
  const remoteEditing = useSyncExternalStore(presence.subscribePeers, presence.getRemoteEditing) as Record<string, PresenceUser[]>

  // ── Publicar mi selección en awareness (solo cuando cambia) ──
  useEffect(() => {
    let lastKey = ''
    const publish = () => {
      // Con selecciones enormes (Ctrl+A) publicamos solo las primeras: cada movimiento del
      // cursor reenvía todo el estado de awareness.
      const ids = binding.getSelectedNodeIds().slice(0, MAX_SELECTION)
      const key = ids.join('|')
      if (key === lastKey) return
      lastKey = key
      presence.setLocal('selection', ids)
    }
    publish()
    return binding.subscribe(publish)
  }, [binding, presence])

  // Si el nodo que edito desaparece (lo borró otro, deshacer…), salgo de edición.
  useEffect(() => {
    if (!editingNodeId) return
    return binding.subscribe(() => {
      if (!binding.getStored(editingNodeId)) setEditingNodeId(null)
    })
  }, [binding, editingNodeId, setEditingNodeId])

  // Refs para que las acciones sean estables.
  const meRef = useRef(me)
  meRef.current = me
  const edgeKindRef = useRef(edgeKindForNew)
  edgeKindRef.current = edgeKindForNew
  const editingRef = useRef(editingNodeId)
  editingRef.current = editingNodeId

  const actions = useMemo<BoardActions>(() => {
    const uid = () => meRef.current.id

    const addContent: BoardActions['addContent'] = (nodes, edges) => {
      if (!nodes.length && !edges.length) return
      undoManager.stopCapturing()
      if (nodes.length) binding.selectOnArrival(nodes.map((n) => n.id))
      doc.transact(() => {
        addNodes(doc, nodes, LOCAL_ORIGIN)
        addEdges(doc, edges, LOCAL_ORIGIN)
      }, LOCAL_ORIGIN)
      undoManager.stopCapturing()
    }

    const removeNodesAction = (ids: string[]) => {
      if (!ids.length) return
      undoManager.stopCapturing()
      if (editingRef.current && ids.includes(editingRef.current)) setEditingNodeId(null)
      removeNodes(doc, ids, LOCAL_ORIGIN)
      undoManager.stopCapturing()
    }

    const zOrder = (ids: string[], dir: 'front' | 'back') => {
      if (!ids.length) return
      const set = new Set(ids)
      const all = readNodes(doc)
      const patches: Array<{ id: string; patch: NodeGeometryPatch }> = []
      // Zonas: se reordenan entre ellas, siempre con z negativo (debajo del resto).
      const zones = all.filter((n) => n.type === 'zone').sort((a, b) => (a.zIndex ?? -1) - (b.zIndex ?? -1))
      const movedZones = zones.filter((z) => set.has(z.id))
      if (movedZones.length) {
        const rest = zones.filter((z) => !set.has(z.id))
        const ordered = dir === 'front' ? [...rest, ...movedZones] : [...movedZones, ...rest]
        ordered.forEach((z, i) => {
          const zi = i - ordered.length // … -3, -2, -1
          if (z.zIndex !== zi) patches.push({ id: z.id, patch: { zIndex: zi } })
        })
      }
      const regular = all.filter((n) => n.type !== 'zone')
      const movedRegular = regular.filter((n) => set.has(n.id)).sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
      if (movedRegular.length) {
        const others = regular.filter((n) => !set.has(n.id)).map((n) => n.zIndex ?? 0)
        if (dir === 'front') {
          const top = others.length ? Math.max(...others) : 0
          movedRegular.forEach((n, i) => patches.push({ id: n.id, patch: { zIndex: top + 1 + i } }))
        } else {
          const bottom = others.length ? Math.min(...others) : 0
          movedRegular.forEach((n, i) =>
            patches.push({ id: n.id, patch: { zIndex: bottom - movedRegular.length + i } }),
          )
        }
      }
      if (!patches.length) return
      undoManager.stopCapturing()
      patchNodes(doc, patches, LOCAL_ORIGIN)
      undoManager.stopCapturing()
    }

    return {
      addNode: (kind, position, opts) => {
        const node = makeNode(kind, position, { ...(opts ?? {}), userId: uid() })
        addContent([node], [])
        return node.id
      },
      addContent,
      updateNodeData: (id, patch) => patchNodeData(doc, id, patch, { userId: uid() }),
      updateNode: (id, patch) => patchNode(doc, id, patch, LOCAL_ORIGIN),
      updateNodes: (patches) => {
        if (!patches.length) return
        undoManager.stopCapturing()
        patchNodes(doc, patches, LOCAL_ORIGIN)
        undoManager.stopCapturing()
      },
      removeNodes: removeNodesAction,
      duplicateNodes: (ids, offset = { x: 40, y: 40 }) => {
        const nodes = ids.map((id) => readNode(doc, id)).filter((n): n is StoredNode => !!n)
        if (!nodes.length) return []
        const clone = cloneWithNewIds(collectForCopy(nodes, readEdges(doc)), offset, uid())
        addContent(clone.nodes, clone.edges)
        return clone.nodes.map((n) => n.id)
      },
      addEdge: ({ source, target, sourceHandle, targetHandle, data }) => {
        const edge = makeEdge(source, target, {
          sourceHandle: sourceHandle ?? null,
          targetHandle: targetHandle ?? null,
          data: { kind: edgeKindRef.current, ...(data ?? {}) },
          userId: uid(),
        })
        undoManager.stopCapturing()
        addEdges(doc, [edge], LOCAL_ORIGIN)
        undoManager.stopCapturing()
        return edge.id
      },
      updateEdgeData: (id, patch) => patchEdgeData(doc, id, patch, { userId: uid() }),
      updateEdge: (id, patch) => {
        undoManager.stopCapturing()
        patchEdge(doc, id, patch, LOCAL_ORIGIN)
        undoManager.stopCapturing()
      },
      removeEdges: (ids) => {
        if (!ids.length) return
        undoManager.stopCapturing()
        removeEdges(doc, ids, LOCAL_ORIGIN)
        undoManager.stopCapturing()
      },
      removeElements: (nodeIds, edgeIds) => {
        if (!nodeIds.length && !edgeIds.length) return
        undoManager.stopCapturing()
        if (editingRef.current && nodeIds.includes(editingRef.current)) setEditingNodeId(null)
        // Una sola transacción → un solo paso de deshacer.
        doc.transact(() => {
          if (nodeIds.length) removeNodes(doc, nodeIds, LOCAL_ORIGIN)
          if (edgeIds.length) removeEdges(doc, edgeIds, LOCAL_ORIGIN)
        }, LOCAL_ORIGIN)
        undoManager.stopCapturing()
      },
      toggleVote: (nodeId) => {
        undoManager.stopCapturing()
        // Cada voto es su propia clave en el Y.Map del nodo: no compite con otras ediciones.
        toggleNodeVote(doc, nodeId, uid(), LOCAL_ORIGIN)
        undoManager.stopCapturing()
      },
      addComment: (nodeId, text) => {
        const t = text.trim()
        if (!t) return
        undoManager.stopCapturing()
        addNodeComment(doc, nodeId, { id: newId('c'), userId: uid(), text: t, createdAt: Date.now() }, LOCAL_ORIGIN)
        undoManager.stopCapturing()
      },
      removeComment: (nodeId, commentId) => {
        undoManager.stopCapturing()
        removeNodeComment(doc, nodeId, commentId, LOCAL_ORIGIN)
        undoManager.stopCapturing()
      },
      bringToFront: (ids) => zOrder(ids, 'front'),
      sendToBack: (ids) => zOrder(ids, 'back'),
      selectNodes: (ids) => binding.setSelection(ids, []),
      focusNodes: (ids) => {
        if (!ids.length) return
        // Mover la vista a propósito deja de seguir a otra persona (si no, su próxima
        // actualización nos devolvería a su vista).
        setFollowingRef.current(null)
        // Dejamos lugar para la barra superior, el dock y el inspector (a la derecha).
        void rf.fitView({
          nodes: ids.map((id) => ({ id })),
          duration: motionMs(450),
          maxZoom: 1.25,
          padding: fitPadding({ inspector: true }),
        })
      },
      undo: () => {
        binding.flush()
        undoManager.undo()
      },
      redo: () => {
        binding.flush()
        undoManager.redo()
      },
    }
  }, [doc, undoManager, binding, rf, setEditingNodeId])

  const getViewport = useCallback(() => rf.getViewport(), [rf])

  const value = useMemo<BoardContextValue>(
    () => ({
      boardId,
      boardName,
      doc,
      syncStatus,
      synced,
      me,
      users,
      usersById,
      actions,
      canUndo,
      canRedo,
      editingNodeId,
      setEditingNodeId,
      remoteSelections,
      remoteEditing,
      edgeKindForNew,
      setEdgeKindForNew,
      getViewport,
    }),
    [
      boardId,
      boardName,
      doc,
      syncStatus,
      synced,
      me,
      users,
      usersById,
      actions,
      canUndo,
      canRedo,
      editingNodeId,
      setEditingNodeId,
      remoteSelections,
      remoteEditing,
      edgeKindForNew,
      getViewport,
    ],
  )

  const internals = useMemo<BoardInternals>(
    () => ({ binding, presence, yboard, summary, boardEmoji, editing: editingStore, setEditingNodeId, me, usersById }),
    [binding, presence, yboard, summary, boardEmoji, editingStore, setEditingNodeId, me, usersById],
  )

  return (
    <BoardInternalsContext.Provider value={internals}>
      <BoardActionsContext.Provider value={actions}>
        <BoardContext.Provider value={value}>{children}</BoardContext.Provider>
      </BoardActionsContext.Provider>
    </BoardInternalsContext.Provider>
  )
}
