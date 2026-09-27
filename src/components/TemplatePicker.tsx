import { useEffect, useState, type KeyboardEvent } from 'react'
import { Check } from 'lucide-react'
import type { TemplateId, TemplateMeta } from '@shared/types'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { Badge } from '@/ui'

/** Si /api/templates falla, al menos se puede crear en blanco. */
const FALLBACK: TemplateMeta[] = [
  { id: 'blank', name: 'En blanco', emoji: '✨', description: 'Lienzo vacío para arrancar de cero.' },
]

let cache: TemplateMeta[] | null = null
let inflight: Promise<TemplateMeta[]> | null = null

/** Plantillas del servidor (se piden una sola vez por sesión). */
function loadTemplates(): Promise<TemplateMeta[]> {
  if (cache) return Promise.resolve(cache)
  inflight ??= api
    .templates()
    .then((r) => {
      cache = r.templates.length ? r.templates : FALLBACK
      return cache
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

export type TemplatesState = { status: 'loading' | 'ready' | 'error'; templates: TemplateMeta[] }

export function useTemplates(enabled: boolean): TemplatesState {
  const [state, setState] = useState<TemplatesState>(() =>
    cache ? { status: 'ready', templates: cache } : { status: 'loading', templates: [] },
  )
  useEffect(() => {
    if (!enabled) return
    const cached = cache
    if (cached) {
      setState((s) => (s.status === 'ready' ? s : { status: 'ready', templates: cached }))
      return
    }
    let alive = true
    loadTemplates().then(
      (templates) => alive && setState({ status: 'ready', templates }),
      () => alive && setState({ status: 'error', templates: FALLBACK }),
    )
    return () => {
      alive = false
    }
  }, [enabled])
  return state
}

/** Plantilla que conviene destacar (la del mapa del ecosistema). */
const RECOMMENDED: TemplateId = 'ecosistema'

export function TemplatePicker({
  state,
  value,
  onChange,
  disabled,
}: {
  state: TemplatesState
  value: TemplateId
  onChange: (t: TemplateMeta) => void
  disabled?: boolean
}) {
  if (state.status === 'loading') {
    return (
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" aria-busy="true" aria-label="Cargando plantillas">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex h-[76px] items-center gap-3 rounded-xl border border-line p-3">
            <div className="wp-skeleton h-11 w-11 shrink-0 rounded-lg" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="wp-skeleton h-3.5 w-2/3 rounded" />
              <div className="wp-skeleton h-3 w-full rounded" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  const list = state.templates
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!dir || !list.length) return
    e.preventDefault()
    const root = e.currentTarget
    const i = Math.max(0, list.findIndex((t) => t.id === value))
    const next = list[(i + dir + list.length) % list.length]
    if (!next) return
    onChange(next)
    requestAnimationFrame(() => {
      root.querySelector<HTMLButtonElement>(`[data-template="${next.id}"]`)?.focus()
    })
  }

  return (
    <div>
      <div role="radiogroup" aria-label="Plantilla" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" onKeyDown={onKeyDown}>
        {list.map((t, index) => {
          const selected = t.id === value
          const focusable = selected || (index === 0 && !list.some((x) => x.id === value))
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={focusable ? 0 : -1}
              data-template={t.id}
              disabled={disabled}
              onClick={() => onChange(t)}
              className={cn(
                'group relative flex min-h-[76px] items-start gap-3 rounded-xl border p-3 text-left transition-all duration-150',
                selected
                  ? 'border-[color-mix(in_oklab,var(--brand)_60%,transparent)] bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] shadow-[0_10px_30px_-18px_var(--brand)]'
                  : 'border-line bg-surface-2/40 hover:border-line-strong hover:bg-surface-2',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'grid h-11 w-11 shrink-0 place-items-center rounded-lg text-[22px] leading-none transition-transform group-hover:scale-105',
                  selected ? 'bg-surface-solid' : 'bg-surface-2',
                )}
              >
                {t.emoji}
              </span>
              <span className="min-w-0 flex-1 pr-5">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold text-fg">{t.name}</span>
                  {t.id === RECOMMENDED ? (
                    <Badge size="xs" accent="violet">
                      Recomendada
                    </Badge>
                  ) : null}
                </span>
                <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-muted">{t.description}</span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full transition-all',
                  selected ? 'scale-100 bg-brand text-white' : 'scale-75 border border-line-strong opacity-60',
                )}
              >
                {selected ? <Check size={12} strokeWidth={3} /> : null}
              </span>
            </button>
          )
        })}
      </div>
      {state.status === 'error' ? (
        <p className="mt-2 text-xs text-subtle">No pudimos traer las plantillas; por ahora podés arrancar en blanco.</p>
      ) : null}
    </div>
  )
}
