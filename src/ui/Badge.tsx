import type { CSSProperties, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { Accent } from '@shared/types'
import { ACCENT_HEX } from '@/lib/accents'
import { cn } from '@/lib/cn'

export type BadgeProps = {
  children: ReactNode
  /** Acento del catálogo o un color hex directo. */
  accent?: Accent
  color?: string
  variant?: 'soft' | 'solid' | 'outline'
  icon?: LucideIcon
  size?: 'xs' | 'sm'
  className?: string
  title?: string
}

export function Badge({ children, accent, color, variant = 'soft', icon: Icon, size = 'sm', className, title }: BadgeProps) {
  const c = color ?? (accent ? ACCENT_HEX[accent] : 'var(--fg-subtle)')
  const style = { '--b': c } as CSSProperties
  return (
    <span
      title={title}
      style={style}
      className={cn(
        'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full font-medium',
        size === 'xs' ? 'h-5 px-1.5 text-[10.5px]' : 'h-6 px-2 text-xs',
        variant === 'soft' &&
          'bg-[color-mix(in_oklab,var(--b)_16%,transparent)] text-[color-mix(in_oklab,var(--b)_75%,var(--fg))] light:text-[color-mix(in_oklab,var(--b)_50%,var(--fg))]',
        variant === 'solid' && 'bg-[var(--b)] text-white',
        variant === 'outline' &&
          'border border-[color-mix(in_oklab,var(--b)_45%,transparent)] text-[color-mix(in_oklab,var(--b)_75%,var(--fg))] light:text-[color-mix(in_oklab,var(--b)_50%,var(--fg))]',
        className,
      )}
    >
      {Icon ? <Icon size={size === 'xs' ? 11 : 12} strokeWidth={2.2} /> : null}
      <span className="truncate">{children}</span>
    </span>
  )
}
