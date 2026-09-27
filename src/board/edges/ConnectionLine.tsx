/**
 * Línea que se dibuja mientras se arrastra una conexión nueva: toma el color y el trazo del
 * "tipo de conexión" elegido en la barra (useBoard().edgeKindForNew).
 */
import { getBezierPath, type ConnectionLineComponentProps } from '@xyflow/react'
import type { CSSProperties } from 'react'
import { cn } from '@/lib/cn'
import { useBoard } from '../BoardContext'
import { resolveEdgeStyle } from './edgeStyle'
import './edges.css'

export function ConnectionLine({
  fromX,
  fromY,
  toX,
  toY,
  fromPosition,
  toPosition,
  connectionStatus,
  toHandle,
}: ConnectionLineComponentProps) {
  const { edgeKindForNew } = useBoard()
  const { meta, color } = resolveEdgeStyle({ kind: edgeKindForNew })
  const [path] = getBezierPath({
    sourceX: fromX,
    sourceY: fromY,
    sourcePosition: fromPosition,
    targetX: toX,
    targetY: toY,
    targetPosition: toPosition,
    curvature: 0.28,
  })
  const snapped = !!toHandle && connectionStatus !== 'invalid'

  return (
    <g
      className={cn('wz-connline', snapped && 'is-snapped', connectionStatus === 'invalid' && 'is-invalid')}
      style={{ '--edge': color } as CSSProperties}
    >
      <path d={path} className="wz-connline__halo" />
      <path d={path} className={cn('wz-connline__path', meta.dash && 'is-dashed')} strokeDasharray={meta.dash || undefined} />
      <circle cx={fromX} cy={fromY} r={4} className="wz-connline__start" />
      <circle cx={toX} cy={toY} r={snapped ? 7 : 5} className="wz-connline__end" />
    </g>
  )
}
