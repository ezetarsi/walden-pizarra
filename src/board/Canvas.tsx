/**
 * El lienzo: React Flow controlado por el Y.Doc (vía FlowBinding) + todas las
 * interacciones directas (conectar, soltar en el vacío, doble clic, arrastrar
 * desde el dock, menú contextual, cursores, seguir, minimapa).
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  getNodesBounds,
  MiniMap,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
  useStore,
  useStoreApi,
  type AriaLabelConfig,
  type Connection,
  type FinalConnectionState,
  type OnMove,
  type ReactFlowState,
} from '@xyflow/react'
import { NODE_KINDS, NOTE_VARIANTS, type HandleId, type XY } from '@shared/types'
import { useBoard } from './BoardContext'
import { useBoardInternals } from './internals'
import { DND_MIME, useCanvasUi, type CreateSpec } from './canvasUi'
import { useCommands } from './useCommands'
import { useFlowSnapshot } from './useFlowBinding'
import type { WFlowEdge, WFlowNode } from './flowTypes'
import { nodeTypes } from './nodes'
import { ConnectionLine, defaultEdgeOptions, edgeTypes } from './edges'
import { RemoteCursors } from './presence/RemoteCursors'
import { FollowController } from './presence/FollowController'
import { ZoomControls } from './ZoomControls'
import { accentHexOf } from './nodes/safe'
import { fitPadding, hasFiniteBounds, isTypingTarget, throttle } from './utils'

const SNAP_GRID: [number, number] = [20, 20]
const MULTI_SELECT_KEYS = ['Shift', 'Meta', 'Control']
const DEFAULT_VIEWPORT = { x: 0, y: 0, zoom: 1 }

const minimapColor = (n: WFlowNode): string => accentHexOf(n.data)

const DIRECTION_ES: Record<string, string> = { left: 'a la izquierda', right: 'a la derecha', up: 'arriba', down: 'abajo' }

/** Textos para lectores de pantalla (React Flow los trae en inglés). */
const ARIA_LABELS: Partial<AriaLabelConfig> = {
  'node.a11yDescription.default': 'Enter o Espacio para seleccionar el elemento. Supr para eliminarlo y Esc para cancelar.',
  'node.a11yDescription.keyboardDisabled':
    'Enter o Espacio para seleccionar el elemento. Después, movelo con las flechas. Supr para eliminarlo y Esc para cancelar.',
  'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }) =>
    `Elemento movido ${DIRECTION_ES[direction] ?? direction}. Posición: x ${Math.round(x)}, y ${Math.round(y)}`,
  'edge.a11yDescription.default': 'Enter o Espacio para seleccionar la conexión. Supr para eliminarla y Esc para cancelar.',
  'controls.ariaLabel': 'Controles',
  'controls.zoomIn.ariaLabel': 'Acercar',
  'controls.zoomOut.ariaLabel': 'Alejar',
  'controls.fitView.ariaLabel': 'Ajustar a la pantalla',
  'controls.interactive.ariaLabel': 'Bloquear o desbloquear la edición',
  'minimap.ariaLabel': 'Minimapa',
  'handle.ariaLabel': 'Punto de conexión',
}

/** ¿El foco está en un nodo (o en el recuadro de selección) del lienzo, no adentro de un campo/botón? */
function isNodeFocusTarget(t: EventTarget | null): boolean {
  return (
    t instanceof HTMLElement &&
    (t.classList.contains('react-flow__node') || t.classList.contains('react-flow__nodesselection-rect'))
  )
}
const minimapClass = (n: WFlowNode): string => (n.type === 'zone' ? 'wz-mm-zone' : n.type === 'text' ? 'wz-mm-text' : '')

/** Handle más cercano de un nodo a un punto (para conectar al soltar sobre el cuerpo del nodo). */
function nearestHandle(rect: { x: number; y: number; w: number; h: number }, p: XY): HandleId {
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const dx = (p.x - cx) / Math.max(rect.w, 1)
  const dy = (p.y - cy) / Math.max(rect.h, 1)
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'r' : 'l'
  return dy > 0 ? 'b' : 't'
}

function clientPoint(e: MouseEvent | TouchEvent): XY | null {
  if ('changedTouches' in e) {
    const t = e.changedTouches[0]
    return t ? { x: t.clientX, y: t.clientY } : null
  }
  return { x: e.clientX, y: e.clientY }
}

function isCreateSpec(v: unknown): v is CreateSpec {
  if (!v || typeof v !== 'object') return false
  const o = v as { kind?: unknown; variant?: unknown }
  return (
    typeof o.kind === 'string' &&
    (NODE_KINDS as readonly string[]).includes(o.kind) &&
    (o.variant === undefined || (typeof o.variant === 'string' && (NOTE_VARIANTS as readonly string[]).includes(o.variant)))
  )
}

export function Canvas({ presenting }: { presenting: boolean }) {
  const { actions, editingNodeId, setEditingNodeId } = useBoard()
  const { binding, presence } = useBoardInternals()
  const ui = useCanvasUi()
  const cmd = useCommands()
  const rf = useReactFlow<WFlowNode, WFlowEdge>()
  const store = useStoreApi<WFlowNode, WFlowEdge>()
  const { nodes, edges } = useFlowSnapshot(binding)

  const { tool, snapToGrid, showMinimap, following, setFollowing, setContextMenu, setQuickAdd, pointerRef, importFromFile } = ui
  const followingRef = useRef(following)
  followingRef.current = following

  // ── Publicación de presencia: cursor (~30 Hz) y viewport (~12 Hz) ──
  const publishCursor = useMemo(
    () =>
      throttle((p: XY | null) => {
        presence.setLocal('cursor', p ? { x: Math.round(p.x), y: Math.round(p.y) } : null)
      }, 33),
    [presence],
  )
  const publishViewport = useMemo(
    () =>
      throttle(() => {
        // Mientras sigo a alguien, mi vista es un reflejo de la suya: no la re-publico. Si no,
        // dos personas siguiéndose mutuamente se alejan en loop hasta el zoom mínimo.
        if (followingRef.current != null) return
        const { transform, width, height } = store.getState()
        const [x, y, zoom] = transform
        if (!width || !height) return
        presence.setViewport(
          { x, y, zoom },
          { x: -x / zoom, y: -y / zoom, width: width / zoom, height: height / zoom },
        )
      }, 80),
    [presence, store],
  )
  useEffect(() => () => {
    publishCursor.cancel()
    publishViewport.cancel()
  }, [publishCursor, publishViewport])

  // Publicar el viewport también cuando cambia el tamaño del lienzo.
  const size = useStore((s: ReactFlowState) => `${s.width}x${s.height}`)
  useEffect(() => {
    publishViewport()
  }, [size, publishViewport])
  // Al dejar de seguir, publico mi vista (quedó la de la otra persona).
  useEffect(() => {
    if (following == null) publishViewport()
  }, [following, publishViewport])

  const onPointerMove = useCallback(
    (e: ReactPointerEvent) => {
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })
      pointerRef.current = p
      publishCursor(p)
    },
    [rf, pointerRef, publishCursor],
  )
  const onPointerLeave = useCallback(() => {
    pointerRef.current = null
    publishCursor.cancel()
    presence.setLocal('cursor', null)
  }, [pointerRef, publishCursor, presence])

  // ── Viewport: pan/zoom manual deja de seguir ──
  // Los movimientos programáticos (event = null) no cierran el menú ni dejan de seguir: los
  // comandos de cámara (zoom, ajustar, enfocar…) dejan de seguir por su cuenta.
  const onMoveStart = useCallback<OnMove>(
    (event) => {
      if (!event) return
      if (followingRef.current != null) setFollowing(null)
      setContextMenu(null)
    },
    [setFollowing, setContextMenu],
  )
  const onMove = useCallback<OnMove>(() => publishViewport(), [publishViewport])

  // El minimapa mueve la vista sin evento de usuario para React Flow: tocarlo deja de seguir.
  const onMinimapGesture = useCallback(
    (e: { target: EventTarget | null }) => {
      if (followingRef.current == null) return
      if (e.target instanceof Element && e.target.closest('.react-flow__minimap')) setFollowing(null)
    },
    [setFollowing],
  )

  // Flechas sobre un nodo enfocado: las manejamos nosotros (1 px / ⇧ 10 px, un paso de deshacer
  // por ráfaga) antes que React Flow, que movería 5 px y con otro criterio de deshacer.
  const onKeyDownCapture = useCallback(
    (e: ReactKeyboardEvent) => {
      if (presenting || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (!isNodeFocusTarget(e.target) || isTypingTarget(e.target)) return
      const step = e.shiftKey ? 10 : 1
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
      if (cmd.moveSelection(dx, dy)) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    [presenting, cmd],
  )

  // ── Conexiones ──
  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || c.source === c.target) return
      const dup = binding
        .getEdges()
        .some(
          (e) =>
            e.source === c.source &&
            e.target === c.target &&
            (e.sourceHandle ?? null) === (c.sourceHandle ?? null) &&
            (e.targetHandle ?? null) === (c.targetHandle ?? null),
        )
      if (dup) return
      actions.addEdge({ source: c.source, target: c.target, sourceHandle: c.sourceHandle, targetHandle: c.targetHandle })
    },
    [actions, binding],
  )

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (presenting || state.isValid || !state.fromNode) return
      const pt = clientPoint(event)
      if (!pt) return
      const fromId = state.fromNode.id
      const fromHandle = state.fromHandle?.id ?? null
      const flow = rf.screenToFlowPosition(pt)

      // ¿Se soltó sobre el cuerpo de otro nodo? → conectar al handle más cercano.
      const el = document.elementFromPoint(pt.x, pt.y)?.closest<HTMLElement>('.react-flow__node')
      const overId = el?.dataset.id
      if (overId && overId !== fromId) {
        const target = rf.getInternalNode(overId)
        if (target && target.type !== 'zone') {
          const rect = {
            x: target.internals.positionAbsolute.x,
            y: target.internals.positionAbsolute.y,
            w: target.measured.width ?? 0,
            h: target.measured.height ?? 0,
          }
          onConnect({ source: fromId, sourceHandle: fromHandle, target: overId, targetHandle: nearestHandle(rect, flow) })
          return
        }
      }
      setQuickAdd({ screen: pt, flow, from: { nodeId: fromId, handleId: fromHandle } })
    },
    [presenting, rf, onConnect, setQuickAdd],
  )

  const onReconnect = useCallback(
    (oldEdge: WFlowEdge, c: Connection) => {
      if (!c.source || !c.target || c.source === c.target) return
      actions.updateEdge(oldEdge.id, {
        source: c.source,
        target: c.target,
        sourceHandle: c.sourceHandle ?? null,
        targetHandle: c.targetHandle ?? null,
      })
    },
    [actions],
  )

  // ── Arrastre (zonas + deshacer) ──
  const onNodeDragStart = useCallback(
    (_e: MouseEvent | TouchEvent, _node: WFlowNode, dragged: WFlowNode[]) => {
      setContextMenu(null)
      binding.beginDrag(dragged.map((n) => n.id))
    },
    [binding, setContextMenu],
  )
  const onSelectionDragStart = useCallback(
    (_e: ReactMouseEvent, dragged: WFlowNode[]) => {
      setContextMenu(null)
      binding.beginDrag(dragged.map((n) => n.id))
    },
    [binding, setContextMenu],
  )
  const onDragStop = useCallback(() => binding.endDrag(), [binding])

  // ── Clicks en el lienzo ──
  const closeMenus = useCallback(() => {
    setContextMenu(null)
    setQuickAdd(null)
  }, [setContextMenu, setQuickAdd])

  const onDoubleClick = useCallback(
    (e: ReactMouseEvent) => {
      // Presentando no se edita (el doble clic por costumbre no debe crear notas en vivo).
      if (presenting) return
      const target = e.target as HTMLElement
      if (!target.classList.contains('react-flow__pane')) return
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })
      cmd.createNode({ kind: 'note', variant: 'idea' }, p)
    },
    [presenting, rf, cmd],
  )

  const onPaneContextMenu = useCallback(
    (e: ReactMouseEvent | MouseEvent) => {
      e.preventDefault()
      if (presenting) return
      const flow = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })
      setQuickAdd(null)
      setContextMenu({ screen: { x: e.clientX, y: e.clientY }, target: { kind: 'pane', flow } })
    },
    [presenting, rf, setContextMenu, setQuickAdd],
  )

  const onNodeContextMenu = useCallback(
    (e: ReactMouseEvent, node: WFlowNode) => {
      e.preventDefault()
      if (presenting) return
      const selected = binding.getSelectedNodeIds()
      if (!selected.includes(node.id)) binding.setSelection([node.id])
      const many = selected.includes(node.id) && selected.length > 1
      setQuickAdd(null)
      setContextMenu({ screen: { x: e.clientX, y: e.clientY }, target: many ? { kind: 'selection' } : { kind: 'node', id: node.id } })
    },
    [presenting, binding, setContextMenu, setQuickAdd],
  )

  const onEdgeContextMenu = useCallback(
    (e: ReactMouseEvent, edge: WFlowEdge) => {
      e.preventDefault()
      if (presenting) return
      binding.setSelection([], [edge.id])
      setQuickAdd(null)
      setContextMenu({ screen: { x: e.clientX, y: e.clientY }, target: { kind: 'edge', id: edge.id } })
    },
    [presenting, binding, setContextMenu, setQuickAdd],
  )

  const onSelectionContextMenu = useCallback(
    (e: ReactMouseEvent) => {
      e.preventDefault()
      if (presenting) return
      setQuickAdd(null)
      setContextMenu({ screen: { x: e.clientX, y: e.clientY }, target: { kind: 'selection' } })
    },
    [presenting, setContextMenu, setQuickAdd],
  )

  // ── Soltar desde el dock (HTML5 drag & drop) o un archivo .json exportado ──
  const onDragOver = useCallback(
    (e: DragEvent) => {
      const types = e.dataTransfer.types
      if (types.includes(DND_MIME)) {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      } else if (types.includes('Files')) {
        e.preventDefault()
        e.dataTransfer.dropEffect = presenting ? 'none' : 'copy'
      }
    },
    [presenting],
  )
  const onDrop = useCallback(
    (e: DragEvent) => {
      const file = e.dataTransfer.files?.[0]
      if (file && !e.dataTransfer.types.includes(DND_MIME)) {
        // Un archivo soltado sobre el lienzo abre "Importar archivo" con ese archivo.
        e.preventDefault()
        if (!presenting) importFromFile(file)
        return
      }
      const raw = e.dataTransfer.getData(DND_MIME)
      if (!raw) return
      e.preventDefault()
      let spec: unknown
      try {
        spec = JSON.parse(raw)
      } catch {
        return
      }
      if (!isCreateSpec(spec)) return
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })
      cmd.createNode(spec, p)
    },
    [presenting, rf, cmd, importFromFile],
  )

  // Mientras el lienzo está montado, un archivo soltado fuera de una zona que lo acepte no debe
  // hacer que el navegador lo abra (y se vaya de la app).
  useEffect(() => {
    const hasFiles = (e: globalThis.DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const onWinDragOver = (e: globalThis.DragEvent) => {
      if (!hasFiles(e) || e.defaultPrevented) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
    }
    const onWinDrop = (e: globalThis.DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    window.addEventListener('dragover', onWinDragOver)
    window.addEventListener('drop', onWinDrop)
    return () => {
      window.removeEventListener('dragover', onWinDragOver)
      window.removeEventListener('drop', onWinDrop)
    }
  }, [])

  // Salir de edición inline al hacer clic en el vacío.
  const onPaneClick = useCallback(() => {
    closeMenus()
    setEditingNodeId(null)
  }, [closeMenus, setEditingNodeId])

  // Un nodo recién creado está oculto (visibility: hidden) hasta que React Flow lo mide, y
  // un campo oculto no puede recibir el foco. Si al entrar en edición el foco no llegó al
  // editor inline, lo reintentamos unos frames hasta que el nodo sea visible.
  useEffect(() => {
    if (!editingNodeId) return
    let tries = 0
    let raf = 0
    const tick = () => {
      const host = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(editingNodeId)}"]`)
      const field = host?.querySelector<HTMLTextAreaElement | HTMLInputElement>('textarea, input')
      if (host && field && host.contains(document.activeElement)) return
      if (field && getComputedStyle(host!).visibility !== 'hidden') {
        field.focus({ preventScroll: true })
        field.select()
        if (document.activeElement === field) return
      }
      if (tries++ < 20) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [editingNodeId])

  const isHand = tool === 'mano'

  return (
    <div
      className="absolute inset-0"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onPointerDownCapture={onMinimapGesture}
      onWheelCapture={onMinimapGesture}
      onKeyDownCapture={onKeyDownCapture}
      data-tool={tool}
    >
      <ReactFlow<WFlowNode, WFlowEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        onNodesChange={binding.onNodesChange}
        onEdgesChange={binding.onEdgesChange}
        onConnect={onConnect}
        onConnectEnd={onConnectEnd}
        onReconnect={onReconnect}
        nodesConnectable={!presenting}
        edgesReconnectable={!presenting}
        reconnectRadius={16}
        connectionRadius={30}
        connectionMode={ConnectionMode.Loose}
        connectionLineComponent={ConnectionLine}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onDragStop}
        onSelectionDragStart={onSelectionDragStart}
        onSelectionDragStop={onDragStop}
        onPaneClick={onPaneClick}
        onPaneContextMenu={onPaneContextMenu}
        onNodeContextMenu={onNodeContextMenu}
        onEdgeContextMenu={onEdgeContextMenu}
        onSelectionContextMenu={onSelectionContextMenu}
        onDoubleClick={onDoubleClick}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onMoveStart={onMoveStart}
        onMove={onMove}
        defaultViewport={DEFAULT_VIEWPORT}
        minZoom={0.1}
        maxZoom={2.5}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        selectionKeyCode={isHand ? 'Shift' : null}
        multiSelectionKeyCode={MULTI_SELECT_KEYS}
        panActivationKeyCode="Space"
        panOnDrag={isHand ? true : [1]}
        selectionOnDrag={!isHand}
        snapToGrid={snapToGrid}
        snapGrid={SNAP_GRID}
        nodeDragThreshold={2}
        elevateNodesOnSelect
        elevateEdgesOnSelect
        nodesDraggable={!presenting}
        elementsSelectable={!presenting}
        ariaLabelConfig={ARIA_LABELS}
        aria-label="Lienzo de la pizarra"
        className={isHand ? 'wz-tool-hand' : 'wz-tool-select'}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.5} color="var(--grid-dot)" />
        {showMinimap && !presenting ? (
          <MiniMap<WFlowNode>
            pannable
            zoomable
            position="bottom-left"
            nodeColor={minimapColor}
            nodeStrokeColor={minimapColor}
            nodeClassName={minimapClass}
            nodeBorderRadius={8}
            nodeStrokeWidth={2}
            maskStrokeWidth={1.5}
            ariaLabel="Minimapa"
            className="wz-minimap"
            offsetScale={6}
          />
        ) : null}
        <RemoteCursors presence={presence} />
        <FollowController />
        {!presenting ? <ZoomControls /> : null}
      </ReactFlow>
    </div>
  )
}

/** Ajusta la vista una vez, cuando llegó el contenido inicial y los nodos ya tienen medida. */
export function InitialFit({ synced }: { synced: boolean }) {
  const rf = useReactFlow()
  const initialized = useNodesInitialized()
  const count = useStore((s: ReactFlowState) => s.nodes.length)
  const done = useRef(false)

  useEffect(() => {
    if (done.current || !synced) return
    if (count === 0) {
      // Pizarra vacía: dejamos el origen cerca del centro.
      const t = setTimeout(() => {
        if (done.current) return
        if (rf.getNodes().length === 0) {
          done.current = true
          void rf.setCenter(0, 0, { zoom: 1 })
        }
      }, 150)
      return () => clearTimeout(t)
    }
    if (!initialized) return
    const raf = requestAnimationFrame(() => {
      done.current = true
      // Con límites no finitos (contenido corrupto) no encuadramos: la cámara quedaría en NaN.
      if (!hasFiniteBounds(getNodesBounds(rf.getNodes()))) return
      // Margen en px: que la barra superior y el dock no tapen el contenido.
      void rf.fitView({ padding: fitPadding(), maxZoom: 1, duration: 0 })
    })
    return () => cancelAnimationFrame(raf)
  }, [synced, initialized, count, rf])

  return null
}

