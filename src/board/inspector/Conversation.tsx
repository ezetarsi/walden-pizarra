/**
 * Votos (👍) y comentarios de un nodo.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { MessageSquareText, SendHorizontal, ThumbsUp, Trash } from 'lucide-react'
import type { NodeComment } from '@shared/types'
import { Avatar, AvatarStack, IconButton, Tooltip } from '@/ui'
import { formatDateTime, timeAgo } from '@/lib/format'
import { useBoard } from '../BoardContext'
import { AutoTextarea } from './primitives'
import { useNow, userOrGhost } from './utils'

const MAX_COMMENT = 2000

// ───────────────────────────── Votos ─────────────────────────────

export function Votes({ nodeId, votes, color }: { nodeId: string; votes: string[]; color: string }) {
  const { me, usersById, actions } = useBoard()
  const voted = votes.includes(me.id)
  const voters = votes.map((id) => userOrGhost(usersById, id))
  // "vos" siempre al final: "Votaron Brian y vos".
  const names = [...voters.filter((u) => u.id !== me.id).map((u) => u.displayName), ...(voted ? ['vos'] : [])]
  const who =
    names.length === 0
      ? 'Nadie votó todavía'
      : names.length === 1
        ? voted
          ? 'Votaste vos'
          : `Votó ${names[0]}`
        : `Votaron ${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-pressed={voted}
        onClick={() => actions.toggleVote(nodeId)}
        className="wi-vote inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 text-[13px] font-medium text-fg transition-all hover:border-line-strong hover:bg-surface-3 active:scale-[0.97]"
        style={{ '--c': color } as CSSProperties}
      >
        <ThumbsUp size={15} className="wi-vote-icon" aria-hidden="true" />
        {voted ? 'Votaste' : 'Votar'}
        <span
          className="min-w-5 rounded-md bg-black/15 px-1.5 text-center text-[11.5px] font-semibold tabular-nums"
          aria-label={`${votes.length} votos`}
        >
          {votes.length}
        </span>
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {voters.length ? <AvatarStack users={voters} size="xs" max={4} /> : null}
        <span className="truncate text-[11.5px] text-subtle" title={who}>
          {who}
        </span>
      </div>
    </div>
  )
}

// ───────────────────────────── Comentarios ─────────────────────────────

/** Borradores de comentarios por nodo (sobreviven al cambiar de selección). */
const drafts = new Map<string, string>()

export function Comments({ nodeId, comments }: { nodeId: string; comments: NodeComment[] }) {
  const { me, usersById, actions } = useBoard()
  const now = useNow()
  const [text, setTextState] = useState(() => drafts.get(nodeId) ?? '')
  const listEnd = useRef<HTMLLIElement>(null)
  const hintId = useId()
  const justSent = useRef(false)
  const sorted = [...comments].sort((a, b) => a.createdAt - b.createdAt)

  const setText = (v: string) => {
    setTextState(v)
    if (v) drafts.set(nodeId, v)
    else drafts.delete(nodeId)
  }

  const send = () => {
    const t = text.trim()
    if (!t) return
    actions.addComment(nodeId, t.slice(0, MAX_COMMENT))
    setText('')
    justSent.current = true
  }

  // Después de enviar, mostrar el comentario nuevo.
  useEffect(() => {
    if (!justSent.current) return
    justSent.current = false
    listEnd.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [comments.length])

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      e.currentTarget.blur()
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {sorted.length ? (
        <ul className="flex flex-col gap-3" aria-label="Comentarios">
          {sorted.map((c) => {
            const u = userOrGhost(usersById, c.userId)
            const mine = c.userId === me.id
            return (
              <li key={c.id} className="wi-comment flex gap-2.5">
                <Avatar user={u} size="sm" className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[12.5px] font-semibold text-fg">{mine ? 'Vos' : u.displayName}</span>
                    {/* Sin fecha válida (dato viejo/importado, ver normalizeNodeData): no se muestra. */}
                    {c.createdAt > 0 ? (
                      <Tooltip content={formatDateTime(c.createdAt)}>
                        <time dateTime={new Date(c.createdAt).toISOString()} className="shrink-0 text-[11px] text-subtle" tabIndex={0}>
                          {timeAgo(c.createdAt, now)}
                        </time>
                      </Tooltip>
                    ) : null}
                    {mine ? (
                      <IconButton
                        icon={Trash}
                        label="Borrar comentario"
                        size="xs"
                        tooltipSide="left"
                        className="wi-comment-del ml-auto hover:text-danger"
                        onClick={() => actions.removeComment(nodeId, c.id)}
                      />
                    ) : null}
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-fg/90">{c.text}</p>
                </div>
              </li>
            )
          })}
          <li ref={listEnd} aria-hidden="true" className="-mt-3 h-0" />
        </ul>
      ) : (
        <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-line px-3 py-2.5 text-[12px] text-subtle">
          <MessageSquareText size={15} aria-hidden="true" />
          Todavía no hay comentarios. ¡Arrancá la charla!
        </div>
      )}

      <div className="flex items-end gap-2">
        <Avatar user={me} size="sm" className="mb-1" />
        <div className="relative min-w-0 flex-1">
          <AutoTextarea
            rows={1}
            maxHeight={180}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Escribí un comentario…"
            aria-label="Nuevo comentario"
            aria-describedby={hintId}
            maxLength={MAX_COMMENT}
            className="min-h-[38px] rounded-[11px] py-[8px] pr-10 text-[13px]"
          />
          <IconButton
            icon={SendHorizontal}
            label="Enviar comentario"
            shortcut="Enter"
            size="xs"
            variant={text.trim() ? 'primary' : 'ghost'}
            disabled={!text.trim()}
            onClick={send}
            className="absolute bottom-[7px] right-[7px] h-6 w-6"
          />
        </div>
      </div>
      <p id={hintId} className="-mt-1.5 pl-9 text-[11px] text-subtle">
        Enter para enviar · Shift+Enter para otra línea
      </p>
    </div>
  )
}
