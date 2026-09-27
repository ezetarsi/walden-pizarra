import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import type { IconKey } from '@shared/types'
import { ICONS } from '../catalog'
import { Input, Popover, PopoverContent, PopoverTrigger } from '@/ui'
import { ICON_ES, searchIcons } from './iconKeywords'

const COLS = 7

/** Selector de ícono: grilla con búsqueda en castellano ("deposito", "envio", "factura"…). */
export function IconPicker({
  value,
  fallback,
  color,
  onChange,
  label = 'Ícono',
}: {
  value: IconKey | undefined
  /** Ícono que se muestra si no hay uno elegido. */
  fallback: IconKey
  /** Hex del acento del nodo. */
  color: string
  onChange: (k: IconKey) => void
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [hovered, setHovered] = useState<IconKey | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const results = useMemo(() => searchIcons(query), [query])
  const current = value ?? fallback
  const CurrentIcon = ICONS[current]

  const pick = (k: IconKey) => {
    onChange(k)
    setOpen(false)
  }

  const focusCell = (i: number) => {
    const cells = gridRef.current?.querySelectorAll<HTMLButtonElement>('[data-icon-cell]')
    if (!cells?.length) return
    cells[Math.max(0, Math.min(cells.length - 1, i))]?.focus()
  }

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      const first = results[0]
      if (first) pick(first)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      focusCell(0)
    }
  }

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    const i = Number(target.dataset.index ?? -1)
    if (i < 0) return
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLS, ArrowUp: -COLS }
    const delta = moves[e.key]
    if (delta === undefined) return
    e.preventDefault()
    if (e.key === 'ArrowUp' && i < COLS) {
      gridRef.current?.parentElement?.querySelector<HTMLInputElement>('input')?.focus()
      return
    }
    focusCell(i + delta)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) {
          setQuery('')
          setHovered(null)
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${ICON_ES[current].label}. Cambiar`}
          className="group flex h-11 w-full items-center gap-3 rounded-xl border border-line bg-surface-2 pl-1.5 pr-3 text-left transition-colors hover:border-line-strong hover:bg-surface-3"
        >
          <span className="wi-kind-tile wi-kind-tile-sm" style={{ '--c': color } as CSSProperties}>
            <CurrentIcon size={17} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">{ICON_ES[current].label}</span>
          <span className="text-[11.5px] text-subtle transition-colors group-hover:text-muted">Cambiar</span>
          <ChevronDown size={14} className="text-subtle" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" align="start" sideOffset={14} className="w-[304px] p-2.5">
        <div className="flex flex-col gap-2.5">
          <Input
            icon={Search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder="Buscá: depósito, envío, factura…"
            aria-label="Buscar ícono"
            className="h-9 text-[13px]"
          />
          {results.length ? (
            <div
              ref={gridRef}
              role="listbox"
              aria-label="Íconos"
              onKeyDown={onGridKey}
              className="grid max-h-[248px] grid-cols-7 gap-1 overflow-y-auto overscroll-contain pr-0.5"
              style={{ '--c': color } as CSSProperties}
            >
              {results.map((k, i) => {
                const Icon = ICONS[k]
                const selected = k === current
                return (
                  <button
                    key={k}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    aria-label={ICON_ES[k].label}
                    data-icon-cell=""
                    data-index={i}
                    tabIndex={i === 0 ? 0 : -1}
                    onClick={() => pick(k)}
                    onMouseEnter={() => setHovered(k)}
                    onFocus={() => setHovered(k)}
                    className="wi-icon-cell"
                  >
                    <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="px-2 py-6 text-center text-[12.5px] text-subtle">
              No encontramos íconos para «{query.trim()}».
              <br />
              Probá con otra palabra.
            </p>
          )}
          <div className="flex h-5 items-center justify-between border-t border-line px-1 pt-2 text-[11.5px]">
            <span className="truncate font-medium text-muted">{ICON_ES[hovered ?? current].label}</span>
            <span className="text-subtle">{results.length} íconos</span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
