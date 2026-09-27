import { memo, useId, useMemo } from 'react'
import { MousePointer2 } from 'lucide-react'
import type { Accent, PreviewShape } from '@shared/types'
import { ACCENT_HEX } from '@/lib/accents'
import { cn } from '@/lib/cn'

/**
 * Miniatura SVG de una pizarra a partir de `BoardSummary.preview` (coordenadas de lienzo).
 * Escala todo al rectángulo disponible (16:9): zonas como rectángulos translúcidos
 * punteados y nodos como tarjetitas con el color de su acento.
 */

const RATIO = 16 / 9
const MIN_W = 960

type Frame = { x: number; y: number; w: number; h: number }

function computeFrame(shapes: PreviewShape[]): Frame {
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
  let w = maxX - minX
  let h = maxY - minY
  const pad = Math.max(w, h) * 0.07 + 24
  w += pad * 2
  h += pad * 2
  let x = minX - pad
  let y = minY - pad
  // Llevar a 16:9 (centrado) y a un ancho mínimo, para que un solo nodo no quede gigante.
  const targetW = Math.max(w, h * RATIO, MIN_W)
  const targetH = targetW / RATIO
  x -= (targetW - w) / 2
  y -= (targetH - h) / 2
  return { x, y, w: targetW, h: targetH }
}

function Shape({ s, gid }: { s: PreviewShape; gid: string }) {
  const c = ACCENT_HEX[s.accent]
  switch (s.kind) {
    case 'zone': {
      const r = Math.min(28, s.w * 0.06, s.h * 0.08)
      return (
        <g>
          <rect
            x={s.x}
            y={s.y}
            width={s.w}
            height={s.h}
            rx={r}
            fill={c}
            fillOpacity={0.09}
            stroke={c}
            strokeOpacity={0.5}
            strokeDasharray="4 4"
            strokeWidth={1.2}
            vectorEffect="non-scaling-stroke"
          />
          <rect
            x={s.x + 22}
            y={s.y + 20}
            width={Math.min(s.w * 0.34, 260)}
            height={20}
            rx={10}
            fill={c}
            fillOpacity={0.35}
          />
        </g>
      )
    }
    case 'text':
      return (
        <rect
          x={s.x}
          y={s.y + s.h * 0.3}
          width={s.w * 0.72}
          height={Math.max(10, s.h * 0.36)}
          rx={Math.max(5, s.h * 0.18)}
          style={{ fill: 'var(--fg-muted)' }}
          fillOpacity={0.4}
        />
      )
    case 'actor': {
      const r = Math.min(s.w, s.h) * 0.3
      const cx = s.x + s.w / 2
      const cy = s.y + s.h * 0.38
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} fill={`url(#${gid}-${s.accent})`} />
          <rect x={cx - s.w * 0.3} y={cy + r + 12} width={s.w * 0.6} height={12} rx={6} style={{ fill: 'var(--fg-muted)' }} fillOpacity={0.45} />
        </g>
      )
    }
    case 'module': {
      const r = Math.min(s.h / 2, 36)
      return (
        <g>
          <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={r} fill={c} fillOpacity={0.78} />
          <circle cx={s.x + r} cy={s.y + s.h / 2} r={Math.min(12, s.h * 0.2)} fill="white" fillOpacity={0.55} />
          <rect x={s.x + r * 1.8} y={s.y + s.h / 2 - 5} width={s.w * 0.45} height={10} rx={5} fill="white" fillOpacity={0.5} />
        </g>
      )
    }
    case 'note':
      return (
        <g>
          <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={12} fill={c} fillOpacity={0.82} />
          <rect x={s.x + 18} y={s.y + 20} width={s.w * 0.55} height={12} rx={6} fill="white" fillOpacity={0.6} />
          <rect x={s.x + 18} y={s.y + 44} width={s.w * 0.72} height={8} rx={4} fill="white" fillOpacity={0.35} />
          <rect x={s.x + 18} y={s.y + 60} width={s.w * 0.6} height={8} rx={4} fill="white" fillOpacity={0.35} />
        </g>
      )
    case 'system':
    default:
      return (
        <g>
          <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={18} fill={`url(#${gid}-${s.accent})`} />
          <rect
            x={s.x}
            y={s.y}
            width={s.w}
            height={s.h}
            rx={18}
            fill="none"
            stroke="white"
            strokeOpacity={0.18}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <circle cx={s.x + 34} cy={s.y + 36} r={16} fill="white" fillOpacity={0.4} />
          <rect x={s.x + 60} y={s.y + 26} width={s.w * 0.46} height={13} rx={6.5} fill="white" fillOpacity={0.7} />
          <rect x={s.x + 60} y={s.y + 46} width={s.w * 0.3} height={9} rx={4.5} fill="white" fillOpacity={0.4} />
          <rect x={s.x + 20} y={s.y + s.h - 34} width={s.w * 0.24} height={14} rx={7} fill="white" fillOpacity={0.3} />
          <rect x={s.x + 26 + s.w * 0.24} y={s.y + s.h - 34} width={s.w * 0.2} height={14} rx={7} fill="white" fillOpacity={0.3} />
        </g>
      )
  }
}

export const BoardPreview = memo(function BoardPreview({
  shapes,
  className,
}: {
  shapes: PreviewShape[]
  className?: string
}) {
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const frame = useMemo(() => (shapes.length ? computeFrame(shapes) : null), [shapes])
  const accents = useMemo(() => {
    const set = new Set<Accent>()
    for (const s of shapes) if (s.kind === 'system' || s.kind === 'actor') set.add(s.accent)
    return Array.from(set)
  }, [shapes])

  if (!frame) {
    return (
      <div className={cn('flex flex-col items-center justify-center gap-2 text-subtle', className)}>
        <span className="grid h-10 w-10 place-items-center rounded-xl border border-dashed border-line-strong">
          <MousePointer2 size={18} aria-hidden="true" />
        </span>
        <span className="text-xs font-medium">Pizarra vacía, lista para empezar</span>
      </div>
    )
  }

  return (
    <svg
      viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}
      preserveAspectRatio="xMidYMid meet"
      className={className}
      aria-hidden="true"
    >
      <defs>
        {accents.map((a) => (
          <linearGradient key={a} id={`${gid}-${a}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: `color-mix(in oklab, ${ACCENT_HEX[a]} 72%, white)` }} />
            <stop offset="0.55" stopColor={ACCENT_HEX[a]} />
            <stop offset="1" style={{ stopColor: `color-mix(in oklab, ${ACCENT_HEX[a]} 72%, black)` }} />
          </linearGradient>
        ))}
      </defs>
      {shapes.map((s, i) => (
        <Shape key={i} s={s} gid={gid} />
      ))}
    </svg>
  )
})

/** Acento más frecuente (sin contar zonas/textos ni "slate") para teñir la tarjeta. */
export function dominantAccent(shapes: PreviewShape[]): Accent | null {
  const counts = new Map<Accent, number>()
  for (const s of shapes) {
    if (s.kind === 'zone' || s.kind === 'text' || s.accent === 'slate') continue
    counts.set(s.accent, (counts.get(s.accent) ?? 0) + (s.kind === 'system' ? 2 : 1))
  }
  let best: Accent | null = null
  let max = 0
  for (const [a, n] of counts) {
    if (n > max) {
      best = a
      max = n
    }
  }
  return best
}
