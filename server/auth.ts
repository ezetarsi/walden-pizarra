/**
 * Sesiones (cookie walden_sid + sha256 del token en DB), renovación deslizante,
 * rate limit de login y middleware de autenticación.
 */
import { createHash, randomBytes } from 'node:crypto'
import { getCookie, setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { asNumber, type Db } from './db'
import type { Config } from './config'
import { requestIsHttps, type AppContext, type AppEnv } from './context'
import { getUserById, type UserRow } from './users'

export const SESSION_COOKIE = 'walden_sid'
const DAY = 24 * 60 * 60 * 1000
export const SESSION_TTL_MS = 30 * DAY
/** Si a la sesión le quedan menos de 15 días, se extiende y se reemite la cookie. */
export const SESSION_RENEW_BELOW_MS = 15 * DAY
/** last_seen_at se actualiza como mucho cada 5 minutos. */
export const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000

export const MSG_UNAUTHORIZED = 'Necesitás iniciar sesión'

// ───────────────────────────── Sesiones ─────────────────────────────

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export type SessionMeta = { userAgent?: string | null; ip?: string | null }

export type NewSession = { token: string; tokenHash: string; expiresAt: number }

export function createSession(db: Db, userId: string, meta: SessionMeta = {}, now = Date.now()): NewSession {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  const expiresAt = now + SESSION_TTL_MS
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, user_agent, ip)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(tokenHash, userId, now, expiresAt, now, (meta.userAgent ?? '').slice(0, 300), (meta.ip ?? '').slice(0, 100))
  return { token, tokenHash, expiresAt }
}

export type ActiveSession = {
  tokenHash: string
  user: UserRow
  expiresAt: number
  lastSeenAt: number
}

/** Busca una sesión vigente de un usuario habilitado. Token inválido/vencido → null. */
export function findSession(db: Db, token: string | undefined | null, now = Date.now()): ActiveSession | null {
  if (!token || token.length > 200) return null
  const tokenHash = hashToken(token)
  const row = db
    .prepare('SELECT user_id, expires_at, last_seen_at FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .get(tokenHash, now)
  if (!row) return null
  const user = getUserById(db, String(row.user_id))
  if (!user || user.disabled) return null
  return { tokenHash, user, expiresAt: asNumber(row.expires_at), lastSeenAt: asNumber(row.last_seen_at) }
}

/**
 * Renovación deslizante + last_seen_at. Devuelve el nuevo vencimiento si hubo que reemitir la cookie.
 */
export function touchSession(db: Db, s: ActiveSession, now = Date.now()): { renewedUntil: number | null } {
  const renew = s.expiresAt - now < SESSION_RENEW_BELOW_MS
  if (renew) {
    const expiresAt = now + SESSION_TTL_MS
    db.prepare('UPDATE sessions SET expires_at = ?, last_seen_at = ? WHERE token_hash = ?').run(expiresAt, now, s.tokenHash)
    return { renewedUntil: expiresAt }
  }
  if (now - s.lastSeenAt >= LAST_SEEN_THROTTLE_MS) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(now, s.tokenHash)
  }
  return { renewedUntil: null }
}

export function deleteSession(db: Db, tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash)
}

/** Borra todas las sesiones del usuario (menos `exceptHash`). Devuelve los hashes borrados. */
export function deleteUserSessions(db: Db, userId: string, exceptHash?: string): string[] {
  const rows = db.prepare('SELECT token_hash FROM sessions WHERE user_id = ?').all(userId)
  const hashes = rows.map((r) => String(r.token_hash)).filter((h) => h !== exceptHash)
  const del = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
  for (const h of hashes) del.run(h)
  return hashes
}

export function purgeExpiredSessions(db: Db, now = Date.now()): number {
  const r = db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now)
  return Number(r.changes)
}

// ───────────────────────────── Cookies ─────────────────────────────

/** ¿La request llegó por HTTPS? (directo, o vía proxy confiable con X-Forwarded-Proto). */
export function isSecureRequest(c: AppContext, config: Pick<Config, 'cookieSecure' | 'trustProxy'>): boolean {
  if (config.cookieSecure === 'always') return true
  if (config.cookieSecure === 'never') return false
  return requestIsHttps(c, config.trustProxy)
}

export function setSessionCookie(c: AppContext, config: Config, token: string, expiresAt: number, now = Date.now()): void {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: Math.max(0, Math.round((expiresAt - now) / 1000)),
    secure: isSecureRequest(c, config),
  })
}

export function clearSessionCookie(c: AppContext, config: Config): void {
  setCookie(c, SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 0,
    expires: new Date(0),
    secure: isSecureRequest(c, config),
  })
}

export function readSessionToken(c: AppContext): string | undefined {
  return getCookie(c, SESSION_COOKIE)
}

/** Parser mínimo de header Cookie (para el upgrade de WebSocket, fuera de Hono). */
export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i <= 0) continue
    const name = part.slice(0, i).trim()
    let value = part.slice(i + 1).trim()
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1)
    if (!(name in out)) {
      try {
        out[name] = decodeURIComponent(value)
      } catch {
        out[name] = value
      }
    }
  }
  return out
}

// ───────────────────────────── Middleware ─────────────────────────────

/** Exige sesión. Deja `user` y `sessionHash` en el contexto. Renueva la cookie si corresponde. */
export function requireAuth(db: Db, config: Config) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const token = readSessionToken(c)
    const session = findSession(db, token)
    if (!session || !token) return c.json({ error: MSG_UNAUTHORIZED }, 401)
    const { renewedUntil } = touchSession(db, session)
    if (renewedUntil !== null) setSessionCookie(c, config, token, renewedUntil)
    c.set('user', session.user)
    c.set('sessionHash', session.tokenHash)
    await next()
  })
}

// ───────────────────────────── Rate limit de login ─────────────────────────────

export const MSG_TOO_MANY = 'Demasiados intentos. Esperá unos minutos y probá de nuevo.'

/** Largo máximo de una clave (las claves incluyen datos que manda el cliente). */
const LIMITER_KEY_MAX = 200

/**
 * Ventana deslizante en memoria: máx. `max` fallos cada `windowMs` por clave.
 * Acotada: como mucho `maxKeys` claves (si se llena, se descartan las más viejas).
 */
export class RateLimiter {
  private readonly failures = new Map<string, number[]>()
  private lastSweep = 0

  constructor(
    readonly max = 8,
    readonly windowMs = 15 * 60 * 1000,
    readonly maxKeys = 50_000,
  ) {}

  /** Fallos dentro de la ventana para esa clave. */
  count(key: string, now = Date.now()): number {
    return this.recent(key.slice(0, LIMITER_KEY_MAX), now).length
  }

  private recent(key: string, now: number): number[] {
    const list = this.failures.get(key)
    if (!list) return []
    const fresh = list.filter((t) => now - t < this.windowMs)
    if (fresh.length) this.failures.set(key, fresh)
    else this.failures.delete(key)
    return fresh
  }

  /** ms que faltan para poder reintentar (0 = permitido). */
  retryAfterMs(keys: string[], now = Date.now()): number {
    let wait = 0
    for (const raw of keys) {
      const fresh = this.recent(raw.slice(0, LIMITER_KEY_MAX), now)
      if (fresh.length >= this.max) wait = Math.max(wait, fresh[fresh.length - this.max] + this.windowMs - now)
    }
    return wait
  }

  /** Registra un fallo en cada clave. Devuelve los fallos acumulados por clave (mismo orden). */
  recordFailure(keys: string[], now = Date.now()): number[] {
    this.sweep(now)
    return keys.map((raw) => {
      const key = raw.slice(0, LIMITER_KEY_MAX)
      const fresh = this.recent(key, now)
      fresh.push(now)
      // Reinsertar deja la clave al final del Map (orden = actividad más reciente).
      this.failures.delete(key)
      this.failures.set(key, fresh)
      // Nunca más fallos guardados que los necesarios para decidir.
      if (fresh.length > this.max * 2) fresh.splice(0, fresh.length - this.max * 2)
      return fresh.length
    })
  }

  reset(key: string): void {
    this.failures.delete(key.slice(0, LIMITER_KEY_MAX))
  }

  /** Limpia claves viejas de vez en cuando (y si se llenó, las menos activas) para que el mapa no crezca sin límite. */
  private sweep(now: number): void {
    if (this.failures.size >= this.maxKeys || now - this.lastSweep >= 60_000) {
      this.lastSweep = now
      for (const key of Array.from(this.failures.keys())) this.recent(key, now)
    }
    if (this.failures.size < this.maxKeys) return
    const excess = this.failures.size - this.maxKeys + 1
    let i = 0
    for (const key of this.failures.keys()) {
      if (i++ >= excess) break
      this.failures.delete(key)
    }
  }
}

/** Nombre histórico (el limitador nació para el login). */
export { RateLimiter as LoginRateLimiter }
