import { cn } from '@/lib/cn'
import { readableOn } from '@/lib/color'
import { Tooltip } from './Tooltip'

/** Acepta PublicUser o PresenceUser (displayName o name). */
export type AvatarUser = { displayName?: string; name?: string; color: string; initials: string }

const SIZES = {
  xs: 'h-5 w-5 text-[9px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-[13px]',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-xl',
} as const

export type AvatarSize = keyof typeof SIZES

export function Avatar({
  user,
  size = 'sm',
  ring = false,
  tooltip = false,
  className,
}: {
  user: AvatarUser
  size?: AvatarSize
  /** Anillo del color de fondo (para apilar avatares). */
  ring?: boolean
  tooltip?: boolean
  className?: string
}) {
  const name = user.displayName ?? user.name ?? ''
  const el = (
    <span
      role="img"
      aria-label={name}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold',
        SIZES[size],
        ring && 'ring-2 ring-[var(--bg)]',
        className,
      )}
      style={{
        color: readableOn(user.color),
        background: `linear-gradient(140deg, color-mix(in oklab, ${user.color} 85%, white) 0%, ${user.color} 55%, color-mix(in oklab, ${user.color} 70%, black) 100%)`,
      }}
    >
      {String(user.initials ?? '').slice(0, 3)}
    </span>
  )
  return tooltip && name ? <Tooltip content={name}>{el}</Tooltip> : el
}

export function AvatarStack({
  users,
  max = 4,
  size = 'sm',
  tooltip = true,
}: {
  users: Array<AvatarUser & { id?: string }>
  max?: number
  size?: AvatarSize
  tooltip?: boolean
}) {
  const shown = users.slice(0, max)
  const rest = users.length - shown.length
  return (
    <div className="flex items-center -space-x-2">
      {shown.map((u, i) => (
        <Avatar key={u.id ?? i} user={u} size={size} ring tooltip={tooltip} />
      ))}
      {rest > 0 ? (
        <span
          className={cn(
            'inline-flex items-center justify-center rounded-full bg-surface-3 font-semibold text-muted ring-2 ring-[var(--bg)]',
            SIZES[size],
          )}
        >
          +{rest}
        </span>
      ) : null}
    </div>
  )
}
