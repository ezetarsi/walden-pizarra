/**
 * Envoltorio común de todos los nodos:
 *  - 4 handles (t/r/b/l, tipo source; el lienzo usa ConnectionMode.Loose) que aparecen al
 *    pasar el mouse, al seleccionar o mientras alguien arrastra una conexión.
 *  - Anillo de selección con glow del acento; resaltado del nodo destino al conectar.
 *  - Presencia remota: anillo del color de quien lo tiene seleccionado (+ mini avatar) y
 *    anillo punteado animado + "Brian está escribiendo…" si lo está editando.
 *  - Badges de votos (👍 N, clic = votar/quitar voto) y comentarios (💬 N).
 *  - Redimensionado cuando está seleccionado (solo ancho, o ancho+alto en zonas).
 */
import { memo, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import {
  Handle,
  NodeResizeControl,
  NodeResizer,
  Position,
  ResizeControlVariant,
  useConnection,
} from '@xyflow/react'
import type { NodeKind, PresenceUser, WNodeData } from '@shared/types'
import { Avatar } from '@/ui'
import { cn } from '@/lib/cn'
import type { BoardActions } from '../BoardContext'
import { joinNames, readableOn } from './safe'
import type { NodeBoard } from './useNodeBoard'
import './nodes.css'

const HANDLES = [
  { id: 't', position: Position.Top },
  { id: 'r', position: Position.Right },
  { id: 'b', position: Position.Bottom },
  { id: 'l', position: Position.Left },
] as const

export type NodeShellProps = {
  id: string
  kind: NodeKind
  data: WNodeData
  /** Presencia remota + acciones, ya estabilizadas (ver useNodeBoard). */
  board: NodeBoard
  selected: boolean
  isConnectable?: boolean
  /** Hex del acento efectivo. */
  accent: string
  /** Radio del borde de la tarjeta (px): los anillos lo siguen. */
  radius?: number
  handles?: boolean
  /** 'x' = solo ancho (el alto sale del contenido) · 'xy' = libre (zonas). */
  resize?: 'x' | 'xy' | null
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  className?: string
  /** Doble clic en cualquier parte del nodo que no sea un campo editable. */
  onDoubleClick?: () => void
  children: ReactNode
}

export function NodeShell({
  id,
  kind,
  data,
  board,
  selected,
  isConnectable = true,
  accent,
  radius = 18,
  handles = true,
  resize = null,
  minWidth = 160,
  maxWidth = 1200,
  minHeight = 120,
  className,
  onDoubleClick,
  children,
}: NodeShellProps) {
  const connecting = useConnection((c) => c.inProgress)
  const isTarget = useConnection((c) => (c.inProgress ? c.toNode?.id === id && c.fromNode.id !== id : false))
  const remoteSel = board.selectedBy
  const remoteEdit = board.editingBy

  const style = { '--accent': accent, '--wz-radius': `${radius}px` } as CSSProperties

  return (
    <div
      className={cn(
        'wz-node',
        `wz-node--${kind}`,
        selected && 'is-selected',
        connecting && 'is-connecting',
        isTarget && 'is-target',
        className,
      )}
      style={style}
      data-kind={kind}
      onDoubleClick={
        onDoubleClick
          ? (e: MouseEvent) => {
              e.stopPropagation()
              // Doble clic sobre un handle o un control de tamaño no es "editar".
              if ((e.target as Element).closest?.('.react-flow__handle, .react-flow__resize-control')) return
              onDoubleClick()
            }
          : undefined
      }
    >
      <div className="wz-body">
        {children}
        <span className="wz-sel-ring" aria-hidden />
        {remoteEdit?.length ? (
          <RemoteEditing users={remoteEdit} radius={radius} />
        ) : remoteSel?.length ? (
          <RemoteRings users={remoteSel} />
        ) : null}
        {remoteSel?.length ? <RemoteAvatars users={remoteSel} /> : null}
        <NodeBadges id={id} votes={data.votes} comments={data.comments} meId={board.meId} actions={board.actions} />
      </div>

      {handles
        ? HANDLES.map((h) => (
            <Handle
              key={h.id}
              id={h.id}
              type="source"
              position={h.position}
              isConnectable={isConnectable}
              className="wz-handle"
            />
          ))
        : null}

      {resize === 'x' && selected ? <WidthResizer minWidth={minWidth} maxWidth={maxWidth} /> : null}
      {resize === 'xy' ? (
        <NodeResizer
          isVisible={selected}
          minWidth={minWidth}
          minHeight={minHeight}
          maxWidth={maxWidth}
          handleClassName="wz-resize-handle"
          lineClassName="wz-resize-line"
        />
      ) : null}
    </div>
  )
}

// ───────────────────────────── Redimensionado horizontal ─────────────────────────────

const WidthResizer = memo(function WidthResizer({ minWidth, maxWidth }: { minWidth: number; maxWidth: number }) {
  return (
    <>
      <NodeResizeControl
        position="left"
        variant={ResizeControlVariant.Line}
        resizeDirection="horizontal"
        minWidth={minWidth}
        maxWidth={maxWidth}
        className="wz-resize-x"
      />
      <NodeResizeControl
        position="right"
        variant={ResizeControlVariant.Line}
        resizeDirection="horizontal"
        minWidth={minWidth}
        maxWidth={maxWidth}
        className="wz-resize-x"
      />
      <NodeResizeControl
        position="bottom-right"
        variant={ResizeControlVariant.Handle}
        resizeDirection="horizontal"
        minWidth={minWidth}
        maxWidth={maxWidth}
        className="wz-resize-grip"
      />
    </>
  )
})

// ───────────────────────────── Presencia remota ─────────────────────────────

function samePeople(a: { users: readonly PresenceUser[] }, b: { users: readonly PresenceUser[] }): boolean {
  if (a.users === b.users) return true
  if (a.users.length !== b.users.length) return false
  return a.users.every((u, i) => {
    const o = b.users[i]
    return !!o && o.id === u.id && o.color === u.color && o.name === u.name && o.initials === u.initials
  })
}

const RemoteRings = memo(function RemoteRings({ users }: { users: readonly PresenceUser[] }) {
  const [a, b] = users
  if (!a) return null
  return (
    <>
      <span className="wz-remote-ring" style={{ '--c': a.color } as CSSProperties} aria-hidden />
      {b ? <span className="wz-remote-ring is-second" style={{ '--c': b.color } as CSSProperties} aria-hidden /> : null}
    </>
  )
}, samePeople)

const RemoteAvatars = memo(function RemoteAvatars({ users }: { users: readonly PresenceUser[] }) {
  const shown = users.slice(0, 3)
  const label = `Seleccionado por ${joinNames(users.map((u) => u.name))}`
  return (
    <div className="wz-remote-avatars" role="img" aria-label={label} title={label}>
      {shown.map((u) => (
        <Avatar key={u.id} user={u} size="xs" ring />
      ))}
    </div>
  )
}, samePeople)

const RemoteEditing = memo(
  function RemoteEditing({ users, radius }: { users: readonly PresenceUser[]; radius: number }) {
    const first = users[0]
    if (!first) return null
    const names = joinNames(users.map((u) => u.name))
    const text = `${names} ${users.length > 1 ? 'están escribiendo' : 'está escribiendo'}`
    const style = { '--c': first.color, '--on': readableOn(first.color) } as CSSProperties
    return (
      <>
        <svg className="wz-remote-edit" style={style} aria-hidden>
          <rect x="0" y="0" width="100%" height="100%" rx={radius + 6} ry={radius + 6} />
        </svg>
        <div className="wz-typing" style={style} role="status" aria-live="polite">
          <span className="wz-typing__avatar">{first.initials}</span>
          <span className="wz-typing__text">{text}</span>
          <span className="wz-typing__dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        </div>
      </>
    )
  },
  (a, b) => a.radius === b.radius && samePeople(a, b),
)

// ───────────────────────────── Votos y comentarios ─────────────────────────────

const stop = (e: MouseEvent) => e.stopPropagation()

function NodeBadges({
  id,
  votes,
  comments,
  meId,
  actions,
}: {
  id: string
  votes: unknown
  comments: unknown
  meId: string
  actions: BoardActions
}) {
  const voteList = Array.isArray(votes) ? votes.filter((v): v is string => typeof v === 'string') : []
  const commentCount = Array.isArray(comments) ? comments.length : 0
  if (!voteList.length && !commentCount) return null
  const mine = voteList.includes(meId)
  return (
    <div className="wz-badges wz-interactive">
      {voteList.length ? (
        <button
          type="button"
          className={cn('wz-badge nodrag nopan', mine && 'is-mine')}
          aria-pressed={mine}
          aria-label={`${voteList.length} ${voteList.length === 1 ? 'voto' : 'votos'}. ${mine ? 'Quitar mi voto' : 'Sumar mi voto'}`}
          title={mine ? 'Quitar mi voto' : 'Sumar mi voto'}
          onClick={(e) => {
            e.stopPropagation()
            actions.toggleVote(id)
          }}
          onDoubleClick={stop}
        >
          <span aria-hidden>👍</span>
          {voteList.length}
        </button>
      ) : null}
      {commentCount ? (
        <button
          type="button"
          className="wz-badge nodrag nopan"
          aria-label={`Ver ${commentCount} ${commentCount === 1 ? 'comentario' : 'comentarios'}`}
          title="Ver comentarios"
          onClick={(e) => {
            e.stopPropagation()
            actions.selectNodes([id])
          }}
          onDoubleClick={stop}
        >
          <span aria-hidden>💬</span>
          {commentCount}
        </button>
      ) : null}
    </div>
  )
}
