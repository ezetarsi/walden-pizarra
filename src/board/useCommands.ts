/**
 * Comandos del lienzo reutilizados por la barra superior, el dock, la paleta (⌘K),
 * los menús contextuales y los atajos de teclado. Un solo lugar = mismo comportamiento.
 */
import { useMemo } from 'react'
import { getNodesBounds, useReactFlow, useStoreApi } from '@xyflow/react'
import { useLocation } from 'wouter'
import { toast } from 'sonner'
import type { BoardContent, HandleId, NodeKind, NoteVariant, XY } from '@shared/types'
import { DEFAULT_NODE_SIZE, makeEdge, makeNode } from '@shared/defaults'
import { readContent } from '@shared/yboard'
import { api } from '@/lib/api'
import { toggleTheme } from '@/lib/theme'
import { useBoard } from './BoardContext'
import { useBoardInternals } from './internals'
import { useCanvasUi, type CreateSpec } from './canvasUi'
import type { WFlowEdge, WFlowNode } from './flowTypes'
import {
  cloneWithNewIds,
  collectForCopy,
  contentBounds,
  getInternalClip,
  nextPasteOffset,
  parseClip,
  readSystemClipboard,
  serializeClip,
  setInternalClip,
  writeSystemClipboard,
} from './clipboard'
import { computeAutoLayout } from './layout'
import { exportJson, exportPng } from './exportImport'
import { sortZonesForPresentation } from './presentationOrder'
import { fitPadding, hasFiniteBounds, motionMs } from './utils'

const VARIANT_TITLES: Record<NoteVariant, string> = {
  idea: 'Nueva idea',
  pregunta: 'Nueva pregunta',
  problema: 'Nuevo problema',
  decision: 'Nueva decisión',
  dato: 'Nuevo dato',
}

export type Commands = ReturnType<typeof useCommands>

/** Crear un nodo ya conectado a otro (menú rápido al soltar una conexión en el vacío). */
export type ConnectFrom = { nodeId: string; handleId: string | null; targetHandle: HandleId | null }

export function useCommands() {
  const rf = useReactFlow<WFlowNode, WFlowEdge>()
  const store = useStoreApi<WFlowNode, WFlowEdge>()
  const board = useBoard()
  const { binding, yboard, boardEmoji } = useBoardInternals()
  const ui = useCanvasUi()
  const [, navigate] = useLocation()

  const { actions, setEditingNodeId, me, boardId, boardName, edgeKindForNew } = board
  const {
    setPaletteOpen,
    setHistoryOpen,
    setShortcutsOpen,
    setImportOpen,
    setPresenting,
    setShowMinimap,
    setSnapToGrid,
    setTool,
    setFollowing,
    showMinimap,
    snapToGrid,
  } = ui
  const { usersById } = board
  const knownUserIds = useMemo(() => new Set(Object.keys(usersById)), [usersById])

  return useMemo(() => {
    /** Centro del área visible, en coordenadas de lienzo. */
    const viewportCenter = (): XY => {
      const { width, height, transform } = store.getState()
      const [tx, ty, zoom] = transform
      return { x: (width / 2 - tx) / zoom, y: (height / 2 - ty) / zoom }
    }

    /** Rectángulo visible en coordenadas de lienzo. */
    const visibleRect = () => {
      const { width, height, transform } = store.getState()
      const [tx, ty, zoom] = transform
      return { x: -tx / zoom, y: -ty / zoom, w: width / zoom, h: height / zoom }
    }

    const selectedNodeIds = () => binding.getSelectedNodeIds()
    const selectedEdgeIds = () => binding.getSelectedEdgeIds()

    /**
     * Crea un nodo centrado en `at` (lienzo). Por defecto en el centro de la vista.
     * Con `connectFrom`, el nodo y su conexión se crean juntos: un solo paso de deshacer.
     */
    const createNode = (spec: CreateSpec, at?: XY, opts: { edit?: boolean; connectFrom?: ConnectFrom } = {}): string => {
      const center = at ?? viewportCenter()
      const size = DEFAULT_NODE_SIZE[spec.kind]
      let jitter = 0
      if (!at) {
        // Si ya hay algo exactamente en el centro, corremos un poco el nuevo.
        const busy = binding
          .getNodes()
          .some((n) => Math.abs(n.position.x - (center.x - size.w / 2)) < 12 && Math.abs(n.position.y - (center.y - size.h / 2)) < 12)
        if (busy) jitter = 32
      }
      const pos = { x: center.x - size.w / 2 + jitter, y: center.y - size.h / 2 + jitter }
      const data = spec.kind === 'note' && spec.variant ? { variant: spec.variant, title: VARIANT_TITLES[spec.variant] } : undefined
      let id: string
      const from = opts.connectFrom
      if (from) {
        const node = makeNode(spec.kind, pos, { ...(data ? { data } : {}), userId: me.id })
        const edge = makeEdge(from.nodeId, node.id, {
          sourceHandle: from.handleId,
          targetHandle: from.targetHandle,
          data: { kind: edgeKindForNew },
          userId: me.id,
        })
        actions.addContent([node], [edge])
        id = node.id
      } else {
        id = actions.addNode(spec.kind, pos, data ? { data } : undefined)
      }
      if (opts.edit !== false) setEditingNodeId(id)
      return id
    }

    /** Cualquier movimiento de cámara pedido por la persona deja de seguir a otra. */
    const stopFollowing = () => setFollowing(null)
    const hasSelection = () => binding.getSelectedNodeIds().length > 0 || binding.getSelectedEdgeIds().length > 0

    const fitAll = () => {
      stopFollowing()
      if (!hasFiniteBounds(getNodesBounds(rf.getNodes()))) return
      void rf.fitView({ padding: fitPadding({ inspector: hasSelection() }), duration: motionMs(500), maxZoom: 1.1 })
    }

    const fitSelection = () => {
      const ids = selectedNodeIds()
      if (!ids.length) {
        fitAll()
        return
      }
      actions.focusNodes(ids)
    }

    const deleteSelection = () => {
      const nodeIds = selectedNodeIds()
      const nodeSet = new Set(nodeIds)
      const edgeIds = binding
        .getEdges()
        .filter((e) => e.selected && !nodeSet.has(e.source) && !nodeSet.has(e.target))
        .map((e) => e.id)
      if (!nodeIds.length && !edgeIds.length) return
      actions.removeElements(nodeIds, edgeIds)
    }

    const copyContent = (): BoardContent | null => {
      const ids = new Set(selectedNodeIds())
      if (!ids.size) return null
      const content = readContent(yboard.doc)
      return collectForCopy(
        content.nodes.filter((n) => ids.has(n.id)),
        content.edges,
      )
    }

    const copySelection = async (opts: { silent?: boolean } = {}): Promise<boolean> => {
      const content = copyContent()
      if (!content) return false
      setInternalClip(content)
      await writeSystemClipboard(serializeClip(content))
      if (!opts.silent) toast.success(content.nodes.length === 1 ? 'Copiaste 1 elemento' : `Copiaste ${content.nodes.length} elementos`)
      return true
    }

    /** Pega contenido. Con `at` (clic derecho → Pegar) lo centra en ese punto del lienzo. */
    const pasteContent = (content: BoardContent, at?: XY) => {
      if (!content.nodes.length) return
      const internal = getInternalClip()
      const same = !!internal && internal.nodes.length === content.nodes.length && internal.nodes[0]?.id === content.nodes[0]?.id
      let offset = nextPasteOffset(same)
      const b = contentBounds(content)
      if (b && at) {
        offset = { x: Math.round(at.x - (b.x + b.w / 2)), y: Math.round(at.y - (b.y + b.h / 2)) }
      } else if (b) {
        // Si lo pegado quedaría fuera de la vista, lo traemos al centro.
        const v = visibleRect()
        const cx = b.x + offset.x + b.w / 2
        const cy = b.y + offset.y + b.h / 2
        const outside = cx < v.x || cx > v.x + v.w || cy < v.y || cy > v.y + v.h
        if (outside) {
          const c = viewportCenter()
          offset = { x: Math.round(c.x - (b.x + b.w / 2)), y: Math.round(c.y - (b.y + b.h / 2)) }
        }
      }
      const clone = cloneWithNewIds(content, offset, me.id)
      actions.addContent(clone.nodes, clone.edges)
    }

    const pasteText = (text: string, at?: XY) => {
      const lines = text.replace(/\r/g, '').split('\n')
      const title = (lines.shift() ?? '').trim().slice(0, 160)
      if (!title) return
      const description = lines.join('\n').trim().slice(0, 4000)
      const c = at ?? viewportCenter()
      const size = DEFAULT_NODE_SIZE.note
      actions.addNode('note', { x: c.x - size.w / 2, y: c.y - size.h / 2 }, { data: { title, ...(description ? { description } : {}) } })
    }

    const pasteFromClipboard = async (at?: XY) => {
      const text = await readSystemClipboard()
      const parsed = parseClip(text, { userIds: knownUserIds })
      if (parsed) return pasteContent(parsed, at)
      const internal = getInternalClip()
      if (internal) return pasteContent(internal, at)
      if (text && text.trim()) return pasteText(text, at)
      toast('No hay nada para pegar', { description: 'Copiá uno o más elementos con Ctrl+C.' })
    }

    const autoLayout = () => {
      const res = computeAutoLayout(binding.getNodes(), binding.getEdges())
      if (!res) {
        toast('Nada para ordenar', { description: 'Necesitás al menos dos sistemas, notas o módulos.' })
        return
      }
      actions.updateNodes(res.positions.map((p) => ({ id: p.id, patch: { position: p.position } })))
      stopFollowing()
      setTimeout(() => {
        void rf.fitView({
          nodes: res.ids.map((id) => ({ id })),
          padding: fitPadding({ inspector: hasSelection() }),
          duration: motionMs(600),
          maxZoom: 1.1,
        })
      }, 60)
      toast.success('Listo, quedó ordenado', { description: 'Si no te gusta, deshacelo con Ctrl+Z.' })
    }

    const doExportPng = async () => {
      const nodes = rf.getNodes()
      if (!nodes.length) {
        toast('La pizarra está vacía', { description: 'Agregá algo antes de exportar.' })
        return
      }
      const id = toast.loading('Generando imagen…')
      try {
        await exportPng(boardName, nodes)
        toast.success('Imagen descargada', { id })
      } catch {
        toast.error('No pudimos generar la imagen', { id, description: 'Probá de nuevo en unos segundos.' })
      }
    }

    const doExportJson = () => {
      exportJson(boardName, readContent(yboard.doc))
      toast.success('Archivo JSON descargado')
    }

    const startPresentation = () => {
      const zones = sortZonesForPresentation(binding.getNodes())
      if (!zones.length) {
        toast('Para presentar necesitás zonas', {
          description: 'Creá una zona (Z) por cada parte de la historia: cada zona es una diapositiva.',
        })
        return
      }
      setFollowing(null)
      binding.setSelection([])
      setEditingNodeId(null)
      setHistoryOpen(false)
      setPresenting(0)
    }

    const saveVersion = async (label?: string) => {
      try {
        await api.createSnapshot(boardId, label?.trim() || undefined)
        toast.success('Versión guardada', { description: label?.trim() || 'Versión guardada' })
        return true
      } catch (err) {
        toast.error('No se pudo guardar la versión', { description: err instanceof Error ? err.message : undefined })
        return false
      }
    }

    /** Flechas: mueve la selección (pulsaciones seguidas = un solo paso de deshacer). */
    const moveSelection = (dx: number, dy: number) => binding.nudge(selectedNodeIds(), dx, dy)

    const editSelection = () => {
      const ids = selectedNodeIds()
      if (ids.length !== 1) return false
      setEditingNodeId(ids[0])
      return true
    }

    const selectAll = () => {
      binding.setSelection(
        binding.getNodes().map((n) => n.id),
        binding.getEdges().map((e) => e.id),
      )
    }

    const clearSelection = () => binding.setSelection([], [])

    return {
      viewportCenter,
      visibleRect,
      selectedNodeIds,
      selectedEdgeIds,
      createNode,
      createKind: (kind: NodeKind, at?: XY) => createNode({ kind }, at),
      fitAll,
      fitSelection,
      zoomIn: () => {
        stopFollowing()
        void rf.zoomIn({ duration: motionMs(200) })
      },
      zoomOut: () => {
        stopFollowing()
        void rf.zoomOut({ duration: motionMs(200) })
      },
      zoomReset: () => {
        stopFollowing()
        void rf.zoomTo(1, { duration: motionMs(250) })
      },
      deleteSelection,
      duplicateSelection: () => {
        const ids = selectedNodeIds()
        if (ids.length) actions.duplicateNodes(ids)
      },
      copySelection,
      copyContent,
      cutSelection: async () => {
        if (await copySelection({ silent: true })) {
          deleteSelection()
          toast('Cortado', { description: 'Pegalo con Ctrl+V donde quieras.' })
        }
      },
      pasteContent,
      pasteText,
      pasteFromClipboard,
      autoLayout,
      exportPng: doExportPng,
      exportJson: doExportJson,
      openImport: () => setImportOpen(true),
      startPresentation,
      openHistory: () => setHistoryOpen(true),
      toggleHistory: () => setHistoryOpen(!ui.historyOpen),
      openShortcuts: () => setShortcutsOpen(true),
      openPalette: () => setPaletteOpen(true),
      toggleMinimap: () => setShowMinimap(!showMinimap),
      toggleSnap: () => setSnapToGrid(!snapToGrid),
      toggleTheme,
      setTool,
      goBack: () => navigate('/'),
      saveVersion,
      moveSelection,
      editSelection,
      selectAll,
      clearSelection,
      undo: actions.undo,
      redo: actions.redo,
      boardEmoji,
      /** ids de usuarios reales (para validar contenido pegado/importado). */
      knownUserIds,
    }
  }, [
    rf,
    store,
    binding,
    yboard,
    actions,
    setEditingNodeId,
    me.id,
    edgeKindForNew,
    knownUserIds,
    boardId,
    boardName,
    boardEmoji,
    setPaletteOpen,
    setHistoryOpen,
    setShortcutsOpen,
    setImportOpen,
    setPresenting,
    setShowMinimap,
    setSnapToGrid,
    setTool,
    setFollowing,
    showMinimap,
    snapToGrid,
    ui.historyOpen,
    navigate,
  ])
}
