/**
 * Piezas visuales compartidas por los nodos: estado de sistema, chips, descripción con
 * viñetas, fila de metadatos (prioridad, etiquetas, link, responsable), progreso, etc.
 */
import { memo, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { CircleDot, ExternalLink, Flag, Globe, Hammer, Plus, Replace, Sparkles, type LucideIcon } from 'lucide-react'
import type { Priority, PublicUser, SystemStatus } from '@shared/types'
import { Avatar } from '@/ui'
import { cn } from '@/lib/cn'
import { ACCENT_HEX, PRIORITY_META, STATUS_META } from '../catalog'
import { maybeKey, own, safeHref, strArr } from './safe'

const stop = (e: MouseEvent) => e.stopPropagation()

// ───────────────────────────── Estado de sistema ─────────────────────────────

const STATUS_ICON: Record<SystemStatus, LucideIcon | null> = {
  actual: CircleDot,
  reemplazar: Replace,
  externo: Globe,
  nuevo: Sparkles,
  construccion: Hammer,
  produccion: null, // punto "en vivo" animado
}

export const StatusBadge = memo(function StatusBadge({ status }: { status: SystemStatus }) {
  const meta = STATUS_META[status]
  const Icon = STATUS_ICON[status]
  return (
    <span
      className={cn('wz-status', meta.dashed && 'is-dashed', `is-${status}`)}
      style={{ '--s': ACCENT_HEX[meta.accent] } as CSSProperties}
      title={meta.hint}
    >
      {Icon ? <Icon size={11} strokeWidth={2.4} aria-hidden /> : <span className="wz-live-dot" aria-hidden />}
      {meta.label}
    </span>
  )
})

// ───────────────────────────── Chips ─────────────────────────────

export const Chips = memo(function Chips({ items, max = 6, label }: { items: string[]; max?: number; label: string }) {
  if (!items.length) return null
  const shown = items.slice(0, max)
  const rest = items.slice(max)
  return (
    <ul className="wz-chips" aria-label={label}>
      {shown.map((c, i) => (
        <li key={`${i}-${c}`} className="wz-chip" title={c}>
          <span>{c}</span>
        </li>
      ))}
      {rest.length ? (
        <li className="wz-chip wz-chip--more" title={rest.join(' · ')}>
          +{rest.length}
        </li>
      ) : null}
    </ul>
  )
})

// ───────────────────────────── Descripción con viñetas ─────────────────────────────

const BULLET_RE = /^\s*(?:[-*•])\s+/u

/** Para textos recortados (clamp): "- item" → "• item" manteniendo los saltos de línea. */
export function inlineBullets(text: string): string {
  return text
    .split('\n')
    .map((l) => (BULLET_RE.test(l) ? `• ${l.replace(BULLET_RE, '')}` : l))
    .join('\n')
}

/** Descripción completa: líneas "- " → viñetas con sangría, líneas vacías → aire. */
export const RichText = memo(function RichText({ text }: { text: string }) {
  const lines = text.split('\n')
  const out: ReactNode[] = []
  lines.forEach((line, i) => {
    if (BULLET_RE.test(line)) {
      out.push(
        <span key={i} className="wz-rich__li">
          <span className="wz-rich__dot" aria-hidden>
            •
          </span>
          <span>{line.replace(BULLET_RE, '')}</span>
        </span>,
      )
    } else if (line.trim() === '') {
      out.push(<span key={i} className="wz-rich__gap" aria-hidden />)
    } else {
      out.push(
        <span key={i} className="wz-rich__p">
          {line}
        </span>,
      )
    }
  })
  return <span className="wz-rich">{out}</span>
})

// ───────────────────────────── Prioridad / responsable / metadatos ─────────────────────────────

export const PriorityPill = memo(function PriorityPill({ priority }: { priority: Priority }) {
  const meta = PRIORITY_META[priority]
  return (
    <span
      className="wz-prio"
      style={{ '--p': ACCENT_HEX[meta.accent] } as CSSProperties}
      title={`Prioridad ${meta.label.toLowerCase()}`}
    >
      <Flag size={10} strokeWidth={2.6} aria-hidden />
      {meta.label}
    </span>
  )
})

export function OwnerAvatar({ user }: { user: PublicUser }) {
  return (
    <span className="wz-owner" title={`Responsable: ${user.displayName}`}>
      <Avatar user={user} size="xs" />
    </span>
  )
}

export function NodeLink({ link }: { link: string }) {
  const href = safeHref(link)
  if (!href) return null
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="wz-link nodrag nopan"
      aria-label="Abrir enlace en una pestaña nueva"
      title={link}
      onClick={stop}
      onDoubleClick={stop}
    >
      <ExternalLink size={12} strokeWidth={2.2} aria-hidden />
    </a>
  )
}

export type MetaRowProps = {
  priority?: unknown
  tags?: unknown
  owner?: unknown
  link?: unknown
  usersById: Record<string, PublicUser>
  showPriority?: boolean
  maxTags?: number
}

/** Fila inferior: prioridad · #etiquetas · (espacio) · link · avatar del responsable. */
export function MetaRow({ priority, tags, owner, link, usersById, showPriority = true, maxTags = 4 }: MetaRowProps) {
  const prio = showPriority ? maybeKey(PRIORITY_META, priority) : undefined
  const allTags = strArr(tags)
  const shownTags = allTags.slice(0, maxTags)
  const user = own(usersById, owner)
  const href = typeof link === 'string' && safeHref(link) ? link : undefined
  if (!prio && !shownTags.length && !user && !href) return null
  return (
    <div className="wz-meta">
      {prio ? <PriorityPill priority={prio} /> : null}
      {shownTags.map((t, i) => (
        <span key={`${i}-${t}`} className="wz-tag">
          #{t}
        </span>
      ))}
      {allTags.length > shownTags.length ? (
        <span className="wz-tag" title={allTags.slice(maxTags).join(', ')}>
          +{allTags.length - shownTags.length}
        </span>
      ) : null}
      <span className="wz-spacer" />
      {href ? <NodeLink link={href} /> : null}
      {user ? <OwnerAvatar user={user} /> : null}
    </div>
  )
}

// ───────────────────────────── Progreso ─────────────────────────────

export const Progress = memo(function Progress({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className={cn('wz-progress', v >= 100 && 'is-done')}>
      <div
        className="wz-progress__track"
        role="progressbar"
        aria-label="Avance"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
      >
        <div className="wz-progress__fill" style={{ width: `${v}%` }} />
      </div>
      <span className="wz-progress__label">{v >= 100 ? '✓ 100%' : `${v}%`}</span>
    </div>
  )
})

// ───────────────────────────── Botón "fantasma" para agregar un campo ─────────────────────────────

export function GhostAdd({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={cn('wz-ghost-add nodrag nopan', className)}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      onDoubleClick={stop}
    >
      <Plus size={12} strokeWidth={2.4} aria-hidden />
      {label}
    </button>
  )
}
