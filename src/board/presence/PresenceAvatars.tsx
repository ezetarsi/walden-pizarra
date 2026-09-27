/**
 * Avatares de quienes están en la pizarra (en la barra superior).
 * Clic en otra persona → seguir su vista (clic de nuevo → dejar de seguir).
 */
import { useSyncExternalStore } from 'react'
import type { PresenceUser, PublicUser } from '@shared/types'
import { Avatar, Tooltip } from '@/ui'
import { cn } from '@/lib/cn'
import { useBoardInternals } from '../internals'
import { useCanvasUi } from '../canvasUi'
import type { Peer } from './PresenceStore'

type Entry = { clientId: number; user: PresenceUser; presenting: boolean; editing: boolean }

/** Una entrada por usuario (si alguien tiene dos pestañas, se muestra una sola vez). */
function uniquePeers(peers: Peer[], meId: string): Entry[] {
  const byUser = new Map<string, Entry>()
  for (const p of peers) {
    if (p.user.id === meId) continue
    const prev = byUser.get(p.user.id)
    const entry: Entry = { clientId: p.clientId, user: p.user, presenting: !!p.presenting, editing: !!p.editing }
    if (!prev || (entry.presenting && !prev.presenting)) byUser.set(p.user.id, entry)
  }
  return Array.from(byUser.values())
}

export function PresenceAvatars({ me }: { me: PublicUser }) {
  const { presence } = useBoardInternals()
  const { following, setFollowing } = useCanvasUi()
  const peers = useSyncExternalStore(presence.subscribePeers, presence.getPeers)
  const others = uniquePeers(peers, me.id)
  const shown = others.slice(0, 5)
  const rest = others.length - shown.length

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label="Personas en la pizarra">
      <div className="flex items-center -space-x-1.5">
        {shown.map((p) => {
          const isFollowing = following === p.clientId
          const label = isFollowing ? `Dejar de seguir a ${p.user.name}` : `Seguir a ${p.user.name}`
          return (
            <Tooltip
              key={p.user.id}
              content={
                <span className="flex flex-col">
                  <span>{label}</span>
                  {p.presenting ? <span className="text-white/60">Está presentando</span> : p.editing ? <span className="text-white/60">Está escribiendo…</span> : null}
                </span>
              }
              side="bottom"
            >
              <button
                type="button"
                aria-label={label}
                aria-pressed={isFollowing}
                onClick={() => setFollowing(isFollowing ? null : p.clientId)}
                className={cn(
                  'wz-presence-avatar relative rounded-full transition-transform duration-150 hover:z-10 hover:-translate-y-0.5',
                  isFollowing && 'is-following z-10',
                )}
                style={{ ['--c' as string]: p.user.color }}
              >
                <Avatar user={p.user} size="sm" />
                <span className="wz-presence-dot" aria-hidden="true" />
              </button>
            </Tooltip>
          )
        })}
        {rest > 0 ? (
          <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-surface-3 px-1.5 text-[11px] font-semibold text-muted ring-2 ring-[var(--bg)]">
            +{rest}
          </span>
        ) : null}
      </div>
      <Tooltip content={`Vos (${me.displayName})`} side="bottom">
        <span className="wz-presence-me relative rounded-full" style={{ ['--c' as string]: me.color }}>
          <Avatar user={me} size="sm" />
        </span>
      </Tooltip>
    </div>
  )
}
