import { useCallback, useId, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { Ban, Check, CircleDashed, Loader, type LucideIcon } from 'lucide-react'
import type { PlanAsk, PlanStatus } from '@shared/plan'
import type { PublicUser } from '@shared/types'
import { cn } from '@/lib/cn'
import { Avatar } from '@/ui'
import { STATUS_LABEL } from './model'

// ───────────────────────────── Estado ─────────────────────────────

export const STATUS_ICON: Record<PlanStatus, LucideIcon> = {
  pendiente: CircleDashed,
  en_curso: Loader,
  hecho: Check,
  bloqueado: Ban,
}

/** Chip de estado: Listo / En curso / Pendiente / Trabado. */
export function StatusChip({ status, progress, size = 'sm', className }: { status: PlanStatus; progress?: number; size?: 'xs' | 'sm'; className?: string }) {
  const Icon = STATUS_ICON[status]
  return (
    <span className={cn('pl-status', size === 'xs' ? 'h-5 px-1.5 text-[10.5px]' : 'h-6 px-2 text-xs', className)} data-status={status}>
      <Icon size={size === 'xs' ? 11 : 12} strokeWidth={2.4} aria-hidden="true" />
      {STATUS_LABEL[status]}
      {status === 'en_curso' ? <span className="tabular-nums opacity-80">· {progress ?? 50}%</span> : null}
    </span>
  )
}

// ───────────────────────────── Encabezado de sección ─────────────────────────────

export function SectionHeader({
  id,
  eyebrow,
  title,
  description,
  icon: Icon,
  aside,
  count,
}: {
  id: string
  eyebrow?: string
  title: string
  description?: ReactNode
  icon?: LucideIcon
  aside?: ReactNode
  count?: number
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-3xl">
        {eyebrow ? (
          <p className="mb-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">
            {Icon ? <Icon size={13} aria-hidden="true" /> : null}
            {eyebrow}
          </p>
        ) : null}
        <h2 id={id} className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-fg sm:text-2xl">
          {title}
          {count !== undefined ? (
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium tabular-nums text-muted">{count}</span>
          ) : null}
        </h2>
        {description ? <p className="mt-1.5 text-sm leading-relaxed text-muted sm:text-[15px]">{description}</p> : null}
      </div>
      {aside}
    </div>
  )
}

// ───────────────────────────── Progreso ─────────────────────────────

/** Anillo de progreso (0–100). */
export function ProgressRing({
  value,
  size = 132,
  stroke = 12,
  color,
  children,
  label,
}: {
  value: number
  size?: number
  stroke?: number
  color?: string
  children?: ReactNode
  label: string
}) {
  const gradId = `pl-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${v}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" />
            <stop offset="55%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color ?? `url(#${gradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v / 100) }}
          transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1], delay: 0.2 }}
          style={{ opacity: v === 0 ? 0 : 1 }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}

export function ProgressBar({ value, color, className, label }: { value: number; color?: string; className?: string; label: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div
      className={cn('h-2 overflow-hidden rounded-full bg-surface-3', className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v}
    >
      <motion.div
        className="h-full rounded-full"
        style={{ background: color ?? 'linear-gradient(90deg, #8b5cf6, #06b6d4)' }}
        initial={{ width: 0 }}
        whileInView={{ width: `${v}%` }}
        viewport={{ once: true }}
        transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
      />
    </div>
  )
}

// ───────────────────────────── Personas ─────────────────────────────

/** Brian / Valentin / ambos, con los avatares del equipo (si están cargados). */
export function WhoAvatars({ who, users, size = 'md' }: { who: PlanAsk['who']; users: PublicUser[]; size?: 'sm' | 'md' }) {
  const ids = who === 'ambos' ? ['brian', 'valentin'] : [who]
  return (
    <span className="flex shrink-0 items-center -space-x-2">
      {ids.map((id) => {
        const u = users.find((x) => x.username === id || x.id === id)
        return (
          <Avatar
            key={id}
            user={u ?? { displayName: whoName(id), color: '#64748b', initials: whoName(id).slice(0, 2).toUpperCase() }}
            size={size}
            ring
          />
        )
      })}
    </span>
  )
}

export function whoName(who: string): string {
  if (who === 'ambos') return 'Brian y Valentin'
  if (who === 'brian') return 'Brian'
  if (who === 'valentin') return 'Valentin'
  return who
}

// ───────────────────────────── Varios ─────────────────────────────

export function LaneDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', className)}
      style={{ background: color, boxShadow: `0 0 10px color-mix(in oklab, ${color} 60%, transparent)` } as CSSProperties}
    />
  )
}

const QUERY_CACHE = new Map<string, MediaQueryList | null>()
function mql(q: string): MediaQueryList | null {
  let m = QUERY_CACHE.get(q)
  if (m === undefined) {
    m = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(q) : null
    QUERY_CACHE.set(q, m)
  }
  return m
}

/** `matchMedia(query).matches` reactivo. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const m = mql(query)
      m?.addEventListener('change', cb)
      return () => m?.removeEventListener('change', cb)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => mql(query)?.matches ?? false,
    () => false,
  )
}
