import { memo, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Boxes, CopyPlus, Ellipsis, ExternalLink, Link2, PencilLine, Trash, Waypoints } from 'lucide-react'
import { Link } from 'wouter'
import type { BoardSummary, PublicUser } from '@shared/types'
import { ACCENT_HEX } from '@/lib/accents'
import { cn } from '@/lib/cn'
import { plural, timeAgo } from '@/lib/format'
import {
  AvatarStack,
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownSeparator,
  DropdownTrigger,
  IconButton,
  Tooltip,
} from '@/ui'
import { BoardPreview, dominantAccent } from './BoardPreview'

export type BoardCardActions = {
  onEdit: (board: BoardSummary) => void
  onDuplicate: (board: BoardSummary) => void
  onDelete: (board: BoardSummary) => void
  onCopyLink: (board: BoardSummary) => void
  onOpenNewTab: (board: BoardSummary) => void
}

/** "Editado hace 5 minutos por Brian" / "Editado el 3 sept 2026 por vos". */
function editedLabel(board: BoardSummary, usersById: Record<string, PublicUser>, meId: string): string {
  const when = timeAgo(board.updatedAt)
  const whenText = /^\d/.test(when) ? `el ${when}` : when
  const by = board.updatedBy ?? board.createdBy
  const who = by ? (by === meId ? 'vos' : usersById[by]?.displayName) : null
  return who ? `Editado ${whenText} por ${who}` : `Editado ${whenText}`
}

/** Lista legible: "Brian", "Brian y Valentin", "Brian, Valentin y Ezequiel". */
function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/** "Brian está en esta pizarra ahora" / "Brian y vos están…" / "La tenés abierta en otra pestaña". */
function liveLabel(active: PublicUser[], meId: string): string {
  if (!active.length) return ''
  const others = active.filter((u) => u.id !== meId).map((u) => u.displayName)
  const includesMe = others.length !== active.length
  if (!others.length) return 'La tenés abierta en otra pestaña'
  const names = includesMe ? [...others, 'vos'] : others
  return `${joinNames(names)} ${names.length === 1 ? 'está' : 'están'} en esta pizarra ahora`
}

export const BoardCard = memo(function BoardCard({
  board,
  usersById,
  meId,
  actions,
}: {
  board: BoardSummary
  usersById: Record<string, PublicUser>
  meId: string
  actions: BoardCardActions
}) {
  const reduce = useReducedMotion() ?? false
  const accent = dominantAccent(board.preview)
  const active = board.activeUsers.map((id) => usersById[id]).filter((u): u is PublicUser => Boolean(u))
  const activeLabel = liveLabel(active, meId)
  const href = `/b/${encodeURIComponent(board.id)}`
  const style = { '--card-accent': accent ? ACCENT_HEX[accent] : 'var(--brand)' } as CSSProperties

  return (
    <motion.div
      whileHover={reduce ? undefined : { y: -4 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      className="wp-card group relative flex h-full flex-col overflow-hidden rounded-2xl"
      style={style}
    >
      {/* Miniatura */}
      <div className="wp-card-preview relative aspect-[16/9] overflow-hidden border-b border-line">
        <BoardPreview shapes={board.preview} className="absolute inset-0 h-full w-full p-3" />
        {active.length ? (
          <Tooltip content={activeLabel} side="bottom">
            <span
              tabIndex={0}
              aria-label={activeLabel}
              className="glass relative z-10 ml-3 mt-3 inline-flex h-7 items-center gap-1.5 rounded-full pl-2.5 pr-1 text-[11px] font-semibold text-fg"
            >
              <span className="wp-live-dot" aria-hidden="true" />
              En vivo
              <AvatarStack users={active} size="xs" max={3} tooltip={false} />
            </span>
          </Tooltip>
        ) : null}
      </div>

      {/* Menú de la tarjeta (por encima del link que cubre toda la tarjeta) */}
      <div className="wp-card-menu absolute right-2.5 top-2.5 z-20">
        <Dropdown>
          <DropdownTrigger asChild>
            <IconButton
              icon={Ellipsis}
              label={`Opciones de «${board.name}»`}
              noTooltip
              size="sm"
              className="glass text-fg hover:bg-surface-solid data-[state=open]:bg-surface-solid"
            />
          </DropdownTrigger>
          <DropdownContent align="end">
            <DropdownItem icon={ExternalLink} onSelect={() => actions.onOpenNewTab(board)}>
              Abrir en otra pestaña
            </DropdownItem>
            <DropdownItem icon={PencilLine} onSelect={() => actions.onEdit(board)}>
              Renombrar y editar
            </DropdownItem>
            <DropdownItem icon={CopyPlus} onSelect={() => actions.onDuplicate(board)}>
              Duplicar
            </DropdownItem>
            <DropdownItem icon={Link2} onSelect={() => actions.onCopyLink(board)}>
              Copiar enlace
            </DropdownItem>
            <DropdownSeparator />
            <DropdownItem icon={Trash} danger onSelect={() => actions.onDelete(board)}>
              Eliminar
            </DropdownItem>
          </DropdownContent>
        </Dropdown>
      </div>

      {/* Cuerpo */}
      <div className="flex flex-1 flex-col px-4 pb-4">
        <span
          aria-hidden="true"
          className="wp-card-emoji pointer-events-none relative z-[2] -mt-6 mb-2.5 grid h-12 w-12 place-items-center rounded-2xl border border-line bg-surface-solid text-[24px] leading-none transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105"
        >
          {board.emoji || '🗺️'}
        </span>
        <h3 className="truncate text-[15px] font-semibold tracking-tight text-fg">
          <Link
            href={href}
            className="wp-card-link after:absolute after:inset-0 after:z-[1] after:content-['']"
            aria-describedby={`board-meta-${board.id}`}
          >
            {board.name}
          </Link>
        </h3>
        <p className={cn('mt-1 line-clamp-2 min-h-[2.6em] text-[13px] leading-snug', board.description ? 'text-muted' : 'italic text-subtle')}>
          {board.description || 'Sin descripción'}
        </p>
        <div id={`board-meta-${board.id}`} className="mt-4 flex items-center justify-between gap-3 text-xs text-subtle">
          <span className="min-w-0 truncate" title={new Date(board.updatedAt).toLocaleString('es-AR')}>
            {editedLabel(board, usersById, meId)}
          </span>
          <span className="flex shrink-0 items-center gap-2.5">
            <span className="inline-flex items-center gap-1" title={plural(board.nodeCount, 'elemento', 'elementos')}>
              <Boxes size={13} aria-hidden="true" />
              <span className="tabular-nums">{board.nodeCount}</span>
              <span className="sr-only">{board.nodeCount === 1 ? 'elemento' : 'elementos'}</span>
            </span>
            <span className="inline-flex items-center gap-1" title={plural(board.edgeCount, 'conexión', 'conexiones')}>
              <Waypoints size={13} aria-hidden="true" />
              <span className="tabular-nums">{board.edgeCount}</span>
              <span className="sr-only">{board.edgeCount === 1 ? 'conexión' : 'conexiones'}</span>
            </span>
          </span>
        </div>
      </div>
    </motion.div>
  )
})

/** Skeleton con la misma forma que la tarjeta. */
export function BoardCardSkeleton() {
  return (
    <div className="wp-card flex flex-col overflow-hidden rounded-2xl" aria-hidden="true">
      <div className="wp-skeleton aspect-[16/9] rounded-none opacity-60" />
      <div className="flex flex-col gap-2.5 px-4 pb-4">
        <div className="wp-skeleton relative -mt-6 h-12 w-12 rounded-2xl" />
        <div className="wp-skeleton h-4 w-2/3 rounded-md" />
        <div className="wp-skeleton h-3 w-full rounded" />
        <div className="wp-skeleton h-3 w-4/5 rounded" />
        <div className="mt-2 flex justify-between">
          <div className="wp-skeleton h-3 w-2/5 rounded" />
          <div className="wp-skeleton h-3 w-14 rounded" />
        </div>
      </div>
    </div>
  )
}
