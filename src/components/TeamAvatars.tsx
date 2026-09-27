import type { PublicUser } from '@shared/types'
import { Avatar, Tooltip, type AvatarSize } from '@/ui'

/**
 * Avatares del equipo apilados, con puntito verde para quienes están conectados
 * ahora a alguna pizarra. Cada avatar tiene tooltip con nombre, rol y estado.
 */
export function TeamAvatars({
  users,
  online,
  size = 'sm',
}: {
  users: PublicUser[]
  /** ids de usuarios conectados ahora. */
  online: ReadonlySet<string>
  size?: AvatarSize
}) {
  if (!users.length) return null
  // Primero los que están en línea.
  const sorted = [...users].sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id)))
  return (
    <ul className="flex items-center -space-x-2" aria-label="Equipo del proyecto">
      {sorted.map((u) => {
        const isOnline = online.has(u.id)
        const label = `${u.displayName}${u.role ? ` · ${u.role}` : ''}${isOnline ? ' · En línea' : ''}`
        return (
          <li key={u.id} className="relative">
            <Tooltip content={label} side="bottom">
              <span tabIndex={0} role="img" aria-label={label} className="relative inline-flex rounded-full transition-transform hover:z-10 hover:-translate-y-0.5">
                <Avatar user={u} size={size} ring />
                {isOnline ? <span className="wp-online-badge" aria-hidden="true" /> : null}
              </span>
            </Tooltip>
          </li>
        )
      })}
    </ul>
  )
}
