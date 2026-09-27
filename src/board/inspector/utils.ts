/**
 * Utilidades del inspector sin componentes (separadas para que Fast Refresh
 * pueda recargar los componentes sin perder estado).
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { PublicUser } from '@shared/types'
import { own } from '../nodes/safe'
import { normalize } from './iconKeywords'

/** "Ctrl" o "⌘" según la plataforma (para los tooltips). */
export const MOD_KEY =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.userAgent) ? '⌘' : 'Ctrl'

/** "Ahora" que se actualiza cada `ms` (para los "hace 5 minutos"). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

const mediaLists = new Map<string, MediaQueryList | null>()
function mediaList(query: string): MediaQueryList | null {
  let m = mediaLists.get(query)
  if (m === undefined) {
    m = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query) : null
    mediaLists.set(query, m)
  }
  return m
}

/** `matchMedia(query).matches` reactivo. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    useCallback(
      (cb: () => void) => {
        const m = mediaList(query)
        m?.addEventListener('change', cb)
        return () => m?.removeEventListener('change', cb)
      },
      [query],
    ),
    () => mediaList(query)?.matches ?? false,
    () => false,
  )
}

/** Pantalla angosta (teléfono): el inspector pasa a ser una hoja inferior. Mismo corte que board.css. */
export const NARROW_QUERY = '(max-width: 640px)'

export function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s
}

/** Usuario para mostrar aunque ya no exista en la lista (deshabilitado, borrado…). */
export function userOrGhost(usersById: Record<string, PublicUser>, rawId: unknown): PublicUser {
  // El id viene del documento: puede no ser string, o ser "constructor" (no leer Object.prototype).
  const id = typeof rawId === 'string' ? rawId : ''
  return (
    own(usersById, id) ?? {
      id,
      username: id,
      displayName: id ? id.charAt(0).toUpperCase() + id.slice(1) : 'Alguien',
      role: '',
      color: '#64748b',
      initials: (id.charAt(0) || '?').toUpperCase(),
    }
  )
}

/** URL segura para abrir (solo http/https). Agrega https:// si falta. */
export function safeHref(raw: string | undefined): string | null {
  const v = raw?.trim()
  if (!v) return null
  const withProto = /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`
  try {
    const u = new URL(withProto)
    const hostOk = u.hostname.includes('.') || u.hostname === 'localhost'
    return (u.protocol === 'http:' || u.protocol === 'https:') && hostOk ? u.href : null
  } catch {
    return null
  }
}

/** Largo máximo de una etiqueta / capacidad, y cantidad máxima por nodo. */
export const MAX_TAG = 40
const MAX_TAGS = 30

/** Normaliza y agrega etiquetas nuevas (sin repetidas, ignorando mayúsculas/tildes). */
export function mergeTags(current: string[], incoming: string[]): string[] {
  const out = [...current]
  const seen = new Set(current.map(normalize))
  for (const raw of incoming) {
    if (out.length >= MAX_TAGS) break
    const t = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TAG)
    if (!t) continue
    const k = normalize(t)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(t)
  }
  return out
}
