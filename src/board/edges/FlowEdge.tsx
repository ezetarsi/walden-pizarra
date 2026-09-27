/**
 * Arista única `flow`. El estilo sale de `data.kind` (EDGE_KIND_META): color del acento,
 * trazo punteado, flechas (vía markers de toRFEdgeExtras) y partículas animadas que
 * recorren la línea en los tipos "vivos" (en `sync`, en ambos sentidos).
 * Etiqueta en una píldora HTML (EdgeLabelRenderer): doble clic para editar inline;
 * seleccionada y sin etiqueta → "+ etiqueta".
 */
import { memo, useCallback, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  Position,
  useStore,
  useStoreApi,
  type InternalNode,
  type ReactFlowState,
} from '@xyflow/react'
import { Plus } from 'lucide-react'
import type { EdgePath } from '@shared/types'
import { cn } from '@/lib/cn'
import { WidgetErrorBoundary } from '@/components/ErrorBoundary'
import { useBoardActions, type BoardActions } from '../BoardContext'
import type { WEdgeProps } from '../flowTypes'
import { InlineEditor } from '../nodes/EditableText'
import { resolveEdgeStyle } from './edgeStyle'
import { particlesAllowed } from './particleBudget'
import { useReducedMotion } from './useReducedMotion'
import './edges.css'

type Geometry = {
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  sourcePosition: Position
  targetPosition: Position
}

function computePath(kind: EdgePath, g: Geometry): [path: string, labelX: number, labelY: number] {
  if (kind === 'recta') {
    const [d, x, y] = getStraightPath(g)
    return [d, x, y]
  }
  if (kind === 'escalon') {
    const [d, x, y] = getSmoothStepPath({ ...g, borderRadius: 16, offset: 24 })
    return [d, x, y]
  }
  const [d, x, y] = getBezierPath({ ...g, curvature: 0.28 })
  return [d, x, y]
}

/** Largo aproximado del trazado (para que las partículas vayan a velocidad pareja). */
function approxLength(kind: EdgePath, g: Geometry): number {
  const dx = Math.abs(g.targetX - g.sourceX)
  const dy = Math.abs(g.targetY - g.sourceY)
  if (kind === 'recta') return Math.hypot(dx, dy)
  if (kind === 'escalon') return dx + dy + 32
  return Math.hypot(dx, dy) * 1.15 + 24
}

/**
 * z-index para la etiqueta: uno más que el de su propia línea. React Flow dibuja cada arista en
 * su propio <svg> y, con elevateEdgesOnSelect, sube a 1000+ las aristas seleccionadas (o las de un
 * nodo seleccionado): sin esto, la línea quedaría por encima de su etiqueta y la taparía.
 * Replica getElevatedEdgeZIndex de @xyflow/system (edge.zIndex no se usa en Walden → 0).
 */
function labelZ(s: ReactFlowState, source: string, target: string, selected: boolean): number {
  if (s.zIndexMode === 'manual') return 1
  const elevate = s.elevateEdgesOnSelect
  const nodeZ = (n: InternalNode | undefined) => (n && (n.parentId || (elevate && n.selected)) ? n.internals.z : 0)
  const edgeZ = elevate && selected ? 1000 : 0
  return edgeZ + Math.max(nodeZ(s.nodeLookup.get(source)), nodeZ(s.nodeLookup.get(target))) + 1
}

// ───────────── Extremos automáticos (aristas sin handle guardado) ─────────────

function nodeRect(n: InternalNode): { x: number; y: number; w: number; h: number } {
  const { x, y } = n.internals.positionAbsolute
  return { x, y, w: n.measured?.width ?? n.width ?? 0, h: n.measured?.height ?? n.height ?? 0 }
}

function anchorOf(n: InternalNode, side: Position): { x: number; y: number } {
  const r = nodeRect(n)
  switch (side) {
    case Position.Top:
      return { x: r.x + r.w / 2, y: r.y }
    case Position.Bottom:
      return { x: r.x + r.w / 2, y: r.y + r.h }
    case Position.Left:
      return { x: r.x, y: r.y + r.h / 2 }
    default:
      return { x: r.x + r.w, y: r.y + r.h / 2 }
  }
}

/** Lados enfrentados según la posición relativa de los centros. */
function facingSides(a: InternalNode, b: InternalNode): [Position, Position] {
  const ra = nodeRect(a)
  const rb = nodeRect(b)
  const dx = rb.x + rb.w / 2 - (ra.x + ra.w / 2)
  const dy = rb.y + rb.h / 2 - (ra.y + ra.h / 2)
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? [Position.Right, Position.Left] : [Position.Left, Position.Right]
  return dy >= 0 ? [Position.Bottom, Position.Top] : [Position.Top, Position.Bottom]
}

type AutoEnds = Partial<Geometry> | null

/**
 * Si la arista no tiene handle en algún extremo (plantillas/imports viejos), React Flow usaría el
 * primero (arriba) en ambos nodos. Elegimos los lados que se miran para que quede prolija.
 */
function autoEnds(
  s: ReactFlowState,
  source: string,
  target: string,
  sourceHandle: string | null | undefined,
  targetHandle: string | null | undefined,
): AutoEnds {
  if (sourceHandle && targetHandle) return null
  const a = s.nodeLookup.get(source)
  const b = s.nodeLookup.get(target)
  if (!a || !b || a === b) return null
  const [sp, tp] = facingSides(a, b)
  const out: Partial<Geometry> = {}
  if (!sourceHandle) {
    const p = anchorOf(a, sp)
    Object.assign(out, { sourceX: p.x, sourceY: p.y, sourcePosition: sp })
  }
  if (!targetHandle) {
    const p = anchorOf(b, tp)
    Object.assign(out, { targetX: p.x, targetY: p.y, targetPosition: tp })
  }
  return out
}

function sameEnds(a: AutoEnds, b: AutoEnds): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.sourceX === b.sourceX &&
    a.sourceY === b.sourceY &&
    a.sourcePosition === b.sourcePosition &&
    a.targetX === b.targetX &&
    a.targetY === b.targetY &&
    a.targetPosition === b.targetPosition
  )
}

const PARTICLE_SPEED = 95 // px por segundo

/** Duración cuantizada (evita saltos mientras se arrastra un nodo) y cantidad según largo. */
function particlePlan(length: number): { dur: number; count: number } {
  const raw = Math.min(8, Math.max(1.6, length / PARTICLE_SPEED))
  const dur = Math.round(raw * 2) / 2
  const count = length < 220 ? 1 : length < 560 ? 2 : 3
  return { dur, count }
}

const Particles = memo(function Particles({
  path,
  dur,
  count,
  reverse = false,
}: {
  path: string
  dur: number
  count: number
  reverse?: boolean
}) {
  const items = []
  for (let i = 0; i < count; i++) {
    // Escalonadas a lo largo del recorrido; las de vuelta, desfasadas medio intervalo.
    const offset = (dur / count) * i + (reverse ? dur / (2 * count) : 0)
    items.push(
      <g key={i} className={cn('wz-edge__particle', reverse && 'is-reverse')}>
        <circle r={5.5} className="wz-edge__particle-glow" />
        <circle r={2.4} className="wz-edge__particle-core" />
        <animateMotion
          dur={`${dur}s`}
          begin={`${(-offset).toFixed(2)}s`}
          repeatCount="indefinite"
          path={path}
          keyPoints={reverse ? '1;0' : '0;1'}
          keyTimes="0;1"
          calcMode="linear"
        />
      </g>,
    )
  }
  return (
    <g className="wz-edge__particles" aria-hidden>
      {items}
    </g>
  )
})

type FlowEdgeViewProps = WEdgeProps & { actions: BoardActions }

const FlowEdgeView = memo(function FlowEdgeView({
  id,
  source,
  target,
  data,
  selected,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  sourceHandleId,
  targetHandleId,
  markerEnd,
  markerStart,
  interactionWidth,
  actions,
}: FlowEdgeViewProps) {
  const store = useStoreApi()
  const reducedMotion = useReducedMotion()
  const [editing, setEditing] = useState(false)
  const auto = useStore(
    useCallback(
      (s: ReactFlowState) => autoEnds(s, source, target, sourceHandleId, targetHandleId),
      [source, target, sourceHandleId, targetHandleId],
    ),
    sameEnds,
  )

  const style = resolveEdgeStyle(data)
  const geo: Geometry = { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, ...auto }
  const [path, labelX, labelY] = computePath(style.path, geo)
  const label = typeof data?.label === 'string' ? data.label.trim() : ''
  // Partículas con presupuesto (ver particleBudget.ts): solo visibles, con zoom suficiente, sin
  // arrastres/paneos en curso y hasta un máximo por pantalla.
  const animate = useStore(useCallback((s: ReactFlowState) => particlesAllowed(s, id), [id]))
  const plan = style.meta.animated && animate && !reducedMotion ? particlePlan(approxLength(style.path, geo)) : null
  const isSelected = !!selected
  const zIndex = useStore(
    useCallback((s: ReactFlowState) => labelZ(s, source, target, isSelected), [source, target, isSelected]),
  )

  const selectEdge = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation()
      store.getState().addSelectedEdges([id])
    },
    [store, id],
  )
  const startEdit = useCallback((e?: MouseEvent) => {
    e?.stopPropagation()
    setEditing(true)
  }, [])
  const exitEdit = useCallback(() => setEditing(false), [])
  const saveLabel = useCallback(
    (value: string) => actions.updateEdgeData(id, { label: value || undefined }),
    [actions, id],
  )
  const onLabelKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault()
      e.stopPropagation()
      setEditing(true)
    }
  }

  const vars = { '--edge': style.color, '--accent': style.color } as CSSProperties
  const showLabel = editing || label !== '' || isSelected

  return (
    <>
      <g
        className={cn('wz-edge', `wz-edge--${style.kind}`, isSelected && 'is-selected', style.meta.dash && 'is-dashed')}
        style={vars}
        onDoubleClick={startEdit}
      >
        <path d={path} className="wz-edge__halo" />
        <BaseEdge
          id={id}
          path={path}
          markerEnd={markerEnd}
          markerStart={markerStart}
          interactionWidth={interactionWidth ?? 24}
          className="wz-edge__path"
          style={{ stroke: style.color, strokeDasharray: style.meta.dash || undefined }}
        />
        {plan ? <Particles path={path} dur={plan.dur} count={plan.count} /> : null}
        {plan && style.meta.bidirectional ? <Particles path={path} dur={plan.dur} count={plan.count} reverse /> : null}
      </g>

      {showLabel ? (
        <EdgeLabelRenderer>
          {/* Una etiqueta que falla se oculta sola (la conexión se sigue viendo); un cambio de datos reintenta. */}
          <WidgetErrorBoundary label="la etiqueta de la conexión" variant="hidden" resetKey={data}>
          <div
            className="wz-edge-label-wrap nodrag nopan"
            style={{ ...vars, zIndex, transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {editing ? (
              <div className="wz-edge-label is-editing">
                <InlineEditor
                  initial={label}
                  onSave={saveLabel}
                  onExit={exitEdit}
                  allowEmpty
                  placeholder="Etiqueta"
                  ariaLabel="Etiqueta de la conexión"
                  className="wz-edge-label__text"
                  maxLength={80}
                />
              </div>
            ) : label ? (
              <button
                type="button"
                className={cn('wz-edge-label', isSelected && 'is-selected')}
                onClick={selectEdge}
                onDoubleClick={startEdit}
                onKeyDown={onLabelKeyDown}
                title={label.length > 28 ? `${label} · doble clic para editar` : 'Doble clic para editar'}
                aria-label={`Etiqueta: ${label}. Enter para editar`}
              >
                <span className="wz-edge-label__dot" aria-hidden />
                <span className="wz-edge-label__text">{label}</span>
              </button>
            ) : (
              <button
                type="button"
                className="wz-edge-label is-ghost"
                onClick={startEdit}
                onDoubleClick={(e) => e.stopPropagation()}
                aria-label="Agregar etiqueta a la conexión"
              >
                <Plus size={11} strokeWidth={2.6} aria-hidden />
                etiqueta
              </button>
            )}
          </div>
          </WidgetErrorBoundary>
        </EdgeLabelRenderer>
      ) : null}
    </>
  )
})

/**
 * Envoltorio registrado en edgeTypes: solo lee `actions` del contexto (estable) y deja el trabajo
 * a la vista memoizada, así un cambio del contexto no recalcula las 300 aristas.
 */
function FlowEdgeWithBoard(props: WEdgeProps) {
  const actions = useBoardActions()
  return <FlowEdgeView {...props} actions={actions} />
}

export const FlowEdge = memo(FlowEdgeWithBoard)
