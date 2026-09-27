import { useState, type CSSProperties } from 'react'
import { SYSTEM_STATUSES, type SystemStatus } from '@shared/types'
import { ACCENT_HEX, STATUS_META } from '../catalog'
import { cn } from '@/lib/cn'

/**
 * Estado de un sistema: los 6 estados como tarjetas con su color (punteado si
 * el estado es "a reemplazar"/"propuesto"). Abajo, la explicación del estado
 * elegido o del que está bajo el puntero.
 */
export function StatusPicker({ value, onChange }: { value: SystemStatus; onChange: (s: SystemStatus) => void }) {
  const [hover, setHover] = useState<SystemStatus | null>(null)
  const shown = STATUS_META[hover ?? value]
  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Estado del sistema" className="grid grid-cols-2 gap-1.5">
        {SYSTEM_STATUSES.map((s) => {
          const m = STATUS_META[s]
          const active = s === value
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              aria-description={m.hint}
              onClick={() => onChange(s)}
              onMouseEnter={() => setHover(s)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(s)}
              onBlur={() => setHover(null)}
              className="wi-option min-h-10"
              style={{ '--c': ACCENT_HEX[m.accent] } as CSSProperties}
            >
              <span className={cn('wi-dot', m.dashed && 'wi-dot-dashed')} aria-hidden="true" />
              <span className="min-w-0 text-[12.5px] font-medium leading-tight">{m.label}</span>
            </button>
          )
        })}
      </div>
      <p
        className="flex min-h-[34px] items-start gap-2 rounded-lg px-1 text-[11.5px] leading-snug text-muted"
        aria-live="polite"
      >
        <span
          className={cn('wi-dot wi-dot-sm mt-[5px]', shown.dashed && 'wi-dot-dashed')}
          style={{ '--c': ACCENT_HEX[shown.accent] } as CSSProperties}
          aria-hidden="true"
        />
        <span>
          <strong className="font-semibold text-fg">{shown.label}.</strong> {shown.hint}.
        </span>
      </p>
    </div>
  )
}
