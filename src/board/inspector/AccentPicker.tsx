import type { CSSProperties } from 'react'
import { Check } from 'lucide-react'
import { ACCENTS, type Accent } from '@shared/types'
import { ACCENT_HEX, ACCENT_LABEL } from '../catalog'
import { Tooltip } from '@/ui'

/**
 * Selector de acento: "Automático" (borra `accent` y usa el color por defecto
 * del tipo/variante) + los 16 colores del catálogo.
 *
 * `value`: acento elegido; `undefined` = automático; `'mixed'` = selección
 * múltiple con colores distintos (ninguna opción marcada).
 */
export function AccentPicker({
  value,
  autoAccent,
  onChange,
  label = 'Color',
}: {
  value: Accent | undefined | 'mixed'
  /** Color que se usa en modo automático (para la muestra). */
  autoAccent: Accent
  onChange: (a: Accent | undefined) => void
  label?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          role="radio"
          aria-checked={value === undefined}
          tabIndex={value === undefined || value === 'mixed' ? 0 : -1}
          onClick={() => onChange(undefined)}
          className="wi-swatch wi-swatch-auto"
          style={{ '--c': ACCENT_HEX[autoAccent] } as CSSProperties}
          title={`Automático (${ACCENT_LABEL[autoAccent]})`}
        >
          <span className="wi-swatch-auto-dot" aria-hidden="true" />
          Automático
        </button>
        <span className="truncate text-[11.5px] text-subtle" aria-live="polite">
          {value === 'mixed' ? 'Varios colores' : value ? ACCENT_LABEL[value] : ACCENT_LABEL[autoAccent]}
        </span>
      </div>
      <div className="grid grid-cols-8 justify-items-center gap-y-2.5">
        {ACCENTS.map((a) => {
          const active = value === a
          return (
            <Tooltip key={a} content={ACCENT_LABEL[a]}>
              <button
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                aria-label={ACCENT_LABEL[a]}
                onClick={() => onChange(a)}
                className="wi-swatch"
                style={{ '--c': ACCENT_HEX[a] } as CSSProperties}
              >
                {active ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : null}
              </button>
            </Tooltip>
          )
        })}
      </div>
    </div>
  )
}
