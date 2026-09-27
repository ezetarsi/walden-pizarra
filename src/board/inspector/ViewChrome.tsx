/**
 * Estructura común de cada vista del inspector: cabecera (ícono + tipo + título +
 * acciones), cuerpo con scroll y pie de acciones.
 */
import type { CSSProperties, ReactNode } from 'react'
import { X, type LucideIcon } from 'lucide-react'
import type { PresenceUser } from '@shared/types'
import { AvatarStack, IconButton } from '@/ui'
import { cn } from '@/lib/cn'
import { formatDateTime, timeAgo } from '@/lib/format'
import { validTime } from '../nodes/normalize'
import { useNow } from './utils'
import { useWaldenStoreApi } from './useSelection'

export function ViewShell({
  accent,
  header,
  children,
  footer,
}: {
  /** Hex del acento: tiñe el halo de la cabecera. */
  accent: string
  header: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <div className="wi-view wi-fade flex min-h-0 flex-auto flex-col" style={{ '--wi-accent': accent } as CSSProperties}>
      {header}
      <div className="wi-scroll min-h-0 flex-auto">{children}</div>
      {footer ? (
        <footer className="flex shrink-0 items-center gap-1 border-t border-line bg-[color-mix(in_oklab,var(--surface-solid)_45%,transparent)] px-2.5 py-2">
          {footer}
        </footer>
      ) : null}
    </div>
  )
}

/** Botón "cerrar": deselecciona todo (selección local de React Flow). */
export function CloseButton() {
  const store = useWaldenStoreApi()
  return (
    <IconButton
      icon={X}
      label="Cerrar"
      shortcut="Esc"
      tooltipSide="bottom"
      onClick={() => store.getState().unselectNodesAndEdges()}
    />
  )
}

export function ViewHeader({
  icon: Icon,
  eyebrow,
  title,
  subtitle,
  actions,
  children,
  tileClassName,
}: {
  icon: LucideIcon
  /** Texto chico arriba del título (tipo de elemento). */
  eyebrow: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  /** Contenido extra debajo (presencia, origen → destino…). */
  children?: ReactNode
  tileClassName?: string
}) {
  return (
    <header className="shrink-0 px-4 pb-3 pt-4">
      <div className="flex items-start gap-3">
        <span className={cn('wi-kind-tile', tileClassName)}>
          <Icon size={20} strokeWidth={2} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[color-mix(in_oklab,var(--wi-accent)_65%,var(--fg))] light:text-[color-mix(in_oklab,var(--wi-accent)_45%,var(--fg))]">
            {eyebrow}
          </div>
          <h2 className="mt-0.5 truncate text-[15px] font-semibold leading-tight tracking-tight text-fg">{title}</h2>
          {subtitle ? <div className="mt-1 truncate text-[11.5px] text-subtle">{subtitle}</div> : null}
        </div>
        <div className="-mr-1.5 -mt-1 flex shrink-0 items-center gap-0.5">
          {actions}
          <CloseButton />
        </div>
      </div>
      {children}
    </header>
  )
}

/** Tira de presencia: quién más está mirando / escribiendo en este elemento. */
export function PresenceStrip({ viewers: rawViewers, editors: rawEditors }: { viewers: PresenceUser[]; editors: PresenceUser[] }) {
  // La presencia la publican otros clientes: solo entradas con forma de persona.
  const viewers = rawViewers.filter(isPerson)
  const editors = rawEditors.filter(isPerson)
  const people = dedupe([...editors, ...viewers])
  if (!people.length) return null
  const names = (list: PresenceUser[]) =>
    list.length === 1 ? list[0]!.name : `${list.slice(0, -1).map((u) => u.name).join(', ')} y ${list[list.length - 1]!.name}`
  const text = editors.length
    ? `${names(editors)} ${editors.length === 1 ? 'está' : 'están'} escribiendo…`
    : `${names(viewers)} también ${viewers.length === 1 ? 'lo está' : 'lo están'} mirando`
  return (
    <div
      className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-[color-mix(in_oklab,var(--surface-2)_70%,transparent)] px-2.5 py-1.5 text-[11.5px] text-muted"
      aria-live="polite"
    >
      <AvatarStack users={people} size="xs" max={3} />
      <span className="truncate">{text}</span>
      {editors.length ? (
        <span className="ml-auto flex gap-0.5" aria-hidden="true">
          <span className="h-1 w-1 motion-safe:animate-pulse rounded-full bg-current" />
          <span className="h-1 w-1 motion-safe:animate-pulse rounded-full bg-current [animation-delay:150ms]" />
          <span className="h-1 w-1 motion-safe:animate-pulse rounded-full bg-current [animation-delay:300ms]" />
        </span>
      ) : null}
    </div>
  )
}

function isPerson(u: unknown): u is PresenceUser {
  if (typeof u !== 'object' || u === null) return false
  const p = u as Record<string, unknown>
  return typeof p.id === 'string' && typeof p.name === 'string'
}

function dedupe(list: PresenceUser[]): PresenceUser[] {
  const seen = new Set<string>()
  return list.filter((u) => (seen.has(u.id) ? false : (seen.add(u.id), true)))
}

/** Metadatos: creado / editado por, y cuándo. */
export function MetaInfo({ rows }: { rows: Array<{ label: string; who: string | null; when?: number }> }) {
  const now = useNow()
  // Un timestamp fuera de rango haría tirar RangeError a Intl: se trata como "sin fecha".
  const visible = rows.map((r) => ({ ...r, when: validTime(r.when) })).filter((r) => r.when !== undefined || r.who)
  if (!visible.length) return null
  return (
    <div className="flex flex-col gap-0.5 border-t border-line px-4 py-3 text-[11.5px] leading-relaxed text-subtle">
      {visible.map((r) => (
        <p key={r.label} className="truncate" title={r.when !== undefined ? formatDateTime(r.when) : undefined}>
          {r.label}
          {r.who ? (
            <>
              {' por '}
              <span className="font-medium text-muted">{r.who}</span>
            </>
          ) : null}
          {r.when !== undefined ? ` · ${timeAgo(r.when, now)}` : null}
        </p>
      ))}
    </div>
  )
}
