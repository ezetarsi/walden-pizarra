import type { ComponentProps } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Tooltip } from './Tooltip'

export type IconButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  icon: LucideIcon
  /** Obligatorio: se usa como aria-label y como tooltip. */
  label: string
  /** Atajo que se muestra en el tooltip, ej. "Ctrl+Z". */
  shortcut?: string
  variant?: 'ghost' | 'secondary' | 'primary'
  size?: 'xs' | 'sm' | 'md' | 'lg'
  /** Estado "activo" (herramienta seleccionada). */
  active?: boolean
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
  /** No mostrar tooltip (ej. dentro de un menú). */
  noTooltip?: boolean
}

const SIZES = {
  xs: { box: 'h-6 w-6 rounded-md', icon: 13 },
  sm: { box: 'h-8 w-8 rounded-lg', icon: 16 },
  md: { box: 'h-9 w-9 rounded-xl', icon: 18 },
  lg: { box: 'h-11 w-11 rounded-xl', icon: 20 },
} as const

export function IconButton({
  icon: Icon,
  label,
  shortcut,
  variant = 'ghost',
  size = 'sm',
  active = false,
  tooltipSide = 'top',
  noTooltip = false,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const s = SIZES[size]
  const btn = (
    <button
      type={type}
      aria-label={label}
      aria-pressed={active || undefined}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center transition-all duration-150',
        'disabled:pointer-events-none disabled:opacity-40',
        s.box,
        variant === 'ghost' && 'text-muted hover:bg-surface-2 hover:text-fg',
        variant === 'secondary' && 'border border-line bg-surface-2 text-fg hover:bg-surface-3',
        variant === 'primary' && 'bg-gradient-brand text-white hover:brightness-110',
        active && 'bg-[color-mix(in_oklab,var(--brand)_18%,transparent)] text-brand hover:bg-[color-mix(in_oklab,var(--brand)_24%,transparent)] hover:text-brand',
        className,
      )}
      {...rest}
    >
      <Icon size={s.icon} strokeWidth={2} />
    </button>
  )
  if (noTooltip) return btn
  return (
    <Tooltip content={label} shortcut={shortcut} side={tooltipSide}>
      {btn}
    </Tooltip>
  )
}
