import { useState, type KeyboardEvent } from 'react'
import { cn } from '@/lib/cn'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui'

/** Emojis curados para pizarras del proyecto (ecosistema, logística, ventas, ideas…). */
export const BOARD_EMOJIS = [
  '🌐', '🗺️', '💡', '📦', '🏭', '🛒', '🚚', '🧾', '📊', '🔄', '🧩', '🎯',
  '🚀', '🤝', '🏪', '📋', '⚙️', '🔌', '🧠', '✨', '📈', '🏷️', '👥', '🗂️',
] as const

export const DEFAULT_BOARD_EMOJI = '🗺️'

/** Máximo que acepta el servidor para `emoji`. */
const MAX_EMOJI_LENGTH = 16

/**
 * Botón cuadrado con el emoji actual que abre una grilla de emojis curados
 * (+ campo para pegar cualquier otro).
 */
export function EmojiPicker({
  value,
  onChange,
  className,
  disabled,
}: {
  value: string
  onChange: (emoji: string) => void
  className?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState('')

  const pick = (e: string) => {
    onChange(e)
    setOpen(false)
    setCustom('')
  }

  const onCustomKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      const v = custom.trim()
      if (v) pick(v.slice(0, MAX_EMOJI_LENGTH))
    }
  }

  // Navegación con flechas dentro de la grilla (6 columnas).
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 6, ArrowUp: -6 }
    const delta = keys[e.key]
    if (!delta) return
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    const next = buttons[Math.min(buttons.length - 1, Math.max(0, i + delta))]
    next?.focus()
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Elegir emoji (actual: ${value})`}
          className={cn(
            'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2 text-[22px] leading-none',
            'transition-all hover:scale-[1.04] hover:border-line-strong hover:bg-surface-3 data-[state=open]:border-[color-mix(in_oklab,var(--brand)_60%,transparent)]',
            'data-[state=open]:ring-4 data-[state=open]:ring-[color-mix(in_oklab,var(--brand)_15%,transparent)] disabled:opacity-60',
            className,
          )}
        >
          <span aria-hidden="true">{value}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[292px] bg-surface-solid p-2.5">
        <p className="px-1 pb-2 text-[11px] font-medium uppercase tracking-wider text-subtle">Elegí un emoji</p>
        <div role="group" aria-label="Emojis sugeridos" className="grid grid-cols-6 gap-1" onKeyDown={onGridKey}>
          {BOARD_EMOJIS.map((e) => {
            const selected = e === value
            return (
              <button
                key={e}
                type="button"
                aria-label={`Usar ${e}`}
                aria-pressed={selected}
                onClick={() => pick(e)}
                className={cn(
                  'inline-flex h-10 w-10 items-center justify-center rounded-lg text-[20px] leading-none transition-transform',
                  'hover:scale-110 hover:bg-surface-2',
                  selected && 'bg-[color-mix(in_oklab,var(--brand)_18%,transparent)] ring-1 ring-[color-mix(in_oklab,var(--brand)_50%,transparent)]',
                )}
              >
                <span aria-hidden="true">{e}</span>
              </button>
            )
          })}
        </div>
        <div className="mt-2 border-t border-line pt-2">
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={onCustomKey}
            maxLength={MAX_EMOJI_LENGTH}
            placeholder="…o pegá otro emoji y Enter"
            aria-label="Otro emoji"
            className="h-9 w-full rounded-lg border border-line bg-surface-2 px-2.5 text-sm text-fg placeholder:text-subtle focus:border-[color-mix(in_oklab,var(--brand)_60%,transparent)] focus:outline-none"
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
