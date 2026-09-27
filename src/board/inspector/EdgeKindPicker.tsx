import type { CSSProperties } from 'react'
import { Check } from 'lucide-react'
import type { EdgeKind, EdgePath } from '@shared/types'
import { ACCENT_HEX, EDGE_KIND_META, EDGE_KIND_ORDER, EDGE_PATH_META } from '../catalog'
import { Tooltip } from '@/ui'
import { SegPicker, type SegOption } from './primitives'

/** Mini vista previa del trazo de un tipo de conexión (guiones, flechas, partículas). */
export function EdgeLinePreview({
  kind,
  color,
  width = 64,
  height = 20,
}: {
  kind: EdgeKind
  /** Hex; por defecto el acento del tipo. */
  color?: string
  width?: number
  height?: number
}) {
  const m = EDGE_KIND_META[kind]
  const c = color ?? ACCENT_HEX[m.accent]
  const y = height / 2
  const x1 = 4 + (m.bidirectional ? 5 : 0)
  const x2 = width - 4 - (m.arrow ? 5 : 0)
  const travel = { '--d': `${Math.max(0, x2 - x1 - 6)}px` } as CSSProperties
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="overflow-visible">
      <line
        x1={x1}
        y1={y}
        x2={x2}
        y2={y}
        stroke={c}
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeDasharray={m.dash || undefined}
      />
      {m.arrow ? <path d={`M${width - 3} ${y} l-7.5 -4.5 v9 z`} fill={c} strokeLinejoin="round" /> : null}
      {m.bidirectional ? <path d={`M3 ${y} l7.5 -4.5 v9 z`} fill={c} strokeLinejoin="round" /> : null}
      {m.animated ? <circle cx={x1 + 3} cy={y} r={2.6} fill="white" stroke={c} strokeWidth={1.2} className="wi-particle" style={travel} /> : null}
      {m.animated && m.bidirectional ? (
        <circle cx={x2 - 3} cy={y} r={2.6} fill="white" stroke={c} strokeWidth={1.2} className="wi-particle-rev" style={travel} />
      ) : null}
    </svg>
  )
}

/** Lista de los 5 tipos de conexión con su trazo, nombre y explicación. */
export function EdgeKindPicker({
  value,
  onChange,
  compact = false,
}: {
  value: EdgeKind | null
  onChange: (k: EdgeKind) => void
  /** Versión compacta (solo trazos), para selección múltiple. */
  compact?: boolean
}) {
  if (compact) {
    return (
      <div role="radiogroup" aria-label="Tipo de conexión" className="grid grid-cols-5 gap-1.5">
        {EDGE_KIND_ORDER.map((k) => {
          const m = EDGE_KIND_META[k]
          return (
            <Tooltip key={k} content={m.label}>
              <button
                type="button"
                role="radio"
                aria-checked={value === k}
                tabIndex={value === k || (value === null && k === EDGE_KIND_ORDER[0]) ? 0 : -1}
                aria-label={m.label}
                onClick={() => onChange(k)}
                className="wi-option h-10 justify-center"
                style={{ '--c': ACCENT_HEX[m.accent] } as CSSProperties}
              >
                <EdgeLinePreview kind={k} width={34} height={16} />
              </button>
            </Tooltip>
          )
        })}
      </div>
    )
  }
  return (
    <div role="radiogroup" aria-label="Tipo de conexión" className="flex flex-col gap-1.5">
      {EDGE_KIND_ORDER.map((k) => {
        const m = EDGE_KIND_META[k]
        const active = value === k
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active || (value === null && k === EDGE_KIND_ORDER[0]) ? 0 : -1}
            onClick={() => onChange(k)}
            className="wi-option"
            style={{ '--c': ACCENT_HEX[m.accent] } as CSSProperties}
          >
            <span className="flex h-8 w-[72px] shrink-0 items-center justify-center rounded-lg border border-line bg-bg/40">
              <EdgeLinePreview kind={k} width={58} height={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-medium">{m.label}</span>
              <span className="line-clamp-2 block text-[11px] leading-snug text-subtle">{m.hint}</span>
            </span>
            {active ? <Check size={15} className="shrink-0 text-[var(--c)]" strokeWidth={2.6} aria-hidden="true" /> : null}
          </button>
        )
      })}
    </div>
  )
}

function PathGlyph({ path }: { path: EdgePath }) {
  const d =
    path === 'curva' ? 'M2 12.5 C 9 12.5, 11 2.5, 18 2.5' : path === 'recta' ? 'M2 12.5 L18 2.5' : 'M2 12.5 H9 Q10 12.5 10 11.5 V3.5 Q10 2.5 11 2.5 H18'
  return (
    <svg width="20" height="15" viewBox="0 0 20 15" fill="none" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="2" cy="12.5" r="1.6" fill="currentColor" />
      <circle cx="18" cy="2.5" r="1.6" fill="currentColor" />
    </svg>
  )
}

const PATH_OPTIONS: SegOption<EdgePath>[] = (Object.keys(EDGE_PATH_META) as EdgePath[]).map((p) => ({
  value: p,
  label: EDGE_PATH_META[p].label,
  glyph: <PathGlyph path={p} />,
}))

/** Trazado de la conexión: curva / recta / escalonada. */
export function PathPicker({ value, onChange }: { value: EdgePath; onChange: (p: EdgePath) => void }) {
  return <SegPicker ariaLabel="Trazado" value={value} onChange={onChange} options={PATH_OPTIONS} />
}
