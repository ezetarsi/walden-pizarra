/**
 * Miniatura SVG de un contenido (para el historial de versiones).
 */
import { memo } from 'react'
import type { PreviewShape } from '@shared/types'
import { ACCENT_HEX } from './catalog'

export const BoardMiniPreview = memo(function BoardMiniPreview({
  shapes,
  width = 120,
  height = 72,
}: {
  shapes: PreviewShape[]
  width?: number
  height?: number
}) {
  if (!shapes.length) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="wz-mini-preview">
        <text x="50%" y="54%" textAnchor="middle" fontSize="10" fill="var(--fg-subtle)">
          Vacía
        </text>
      </svg>
    )
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of shapes) {
    minX = Math.min(minX, s.x)
    minY = Math.min(minY, s.y)
    maxX = Math.max(maxX, s.x + s.w)
    maxY = Math.max(maxY, s.y + s.h)
  }
  const pad = 6
  const bw = Math.max(1, maxX - minX)
  const bh = Math.max(1, maxY - minY)
  const scale = Math.min((width - pad * 2) / bw, (height - pad * 2) / bh)
  const ox = (width - bw * scale) / 2
  const oy = (height - bh * scale) / 2
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="wz-mini-preview">
      {shapes.map((s, i) => {
        const c = ACCENT_HEX[s.accent] ?? '#64748b'
        const x = ox + (s.x - minX) * scale
        const y = oy + (s.y - minY) * scale
        const w = Math.max(2, s.w * scale)
        const h = Math.max(2, s.h * scale)
        if (s.kind === 'zone') {
          return <rect key={i} x={x} y={y} width={w} height={h} rx={3} fill={c} fillOpacity={0.1} stroke={c} strokeOpacity={0.45} strokeDasharray="2 2" strokeWidth={0.8} />
        }
        if (s.kind === 'text') {
          return <rect key={i} x={x} y={y + h * 0.3} width={w * 0.8} height={Math.max(1.5, h * 0.35)} rx={1} fill="var(--fg-subtle)" fillOpacity={0.6} />
        }
        return <rect key={i} x={x} y={y} width={w} height={h} rx={s.kind === 'actor' ? Math.min(w, h) / 2 : 2.5} fill={c} fillOpacity={0.85} />
      })}
    </svg>
  )
})
