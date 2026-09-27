/**
 * Tipos compartidos por la app HTTP (Hono) y helpers de request.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isIP } from 'node:net'
import type { Context } from 'hono'
import type { BoardContent } from '../shared/types'
import type { Config } from './config'
import type { Db } from './db'
import type { Logger } from './log'
import type { UserRow } from './users'

/**
 * Lo que la API necesita del servidor de tiempo real. Lo implementa `Realtime` (realtime.ts);
 * en tests de API se puede omitir (se usa un stub sin salas abiertas).
 */
export type RealtimeHub = {
  /** ids únicos de usuarios con una conexión WS abierta a la pizarra. */
  activeUsers: (boardId: string) => string[]
  /** Estado Yjs actual si la sala está abierta en memoria (si no, null → leer de la DB). */
  currentState: (boardId: string) => Uint8Array | null
  /** Contenido actual si la sala está abierta en memoria (si no, null). */
  currentContent: (boardId: string) => BoardContent | null
  /** Cierra todas las conexiones de la pizarra (ej. 4404 al borrarla). */
  closeBoard: (boardId: string, code: number, reason: string) => void
  /** Cierra las conexiones abiertas con esas sesiones (logout / cambio de contraseña). */
  closeSessions: (tokenHashes: string[], code: number, reason: string) => void
  /** Propaga nombre/emoji al Y.Doc en vivo (doc.getMap('meta')) si la sala está abierta. */
  setLiveMeta: (boardId: string, meta: LiveMeta) => void
}

/** Metadatos "en vivo" que el cliente lee de doc.getMap('meta') (barra superior). */
export type LiveMeta = { name?: string; emoji?: string }

export type AppDeps = {
  db: Db
  config: Config
  log: Logger
  realtime?: RealtimeHub
}

/**
 * Bindings de @hono/node-server (incoming/outgoing). Son opcionales porque en tests
 * `app.request()` no los provee.
 */
export type NodeBindings = {
  incoming?: IncomingMessage
  outgoing?: ServerResponse
}

export type AppVariables = {
  user: UserRow
  sessionHash: string
}

export type AppEnv = {
  Bindings: NodeBindings
  Variables: AppVariables
}

export type AppContext = Context<AppEnv>

/** Primer valor de un header que puede venir como lista separada por comas. */
export function firstHeaderValue(v: string | undefined | null): string | undefined {
  if (!v) return undefined
  const first = v.split(',')[0]?.trim()
  return first || undefined
}

/**
 * IP válida (v4 o v6) o undefined. Acepta las formas con puerto que agregan algunos proxies
 * ("1.2.3.4:5678", "[::1]:80"). Cualquier otra cosa (texto inventado, 8 KB de basura) se descarta.
 */
export function normalizeIp(v: string | undefined | null): string | undefined {
  if (!v) return undefined
  let s = v.trim()
  if (s.length > 64) return undefined
  const bracketed = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(s)
  if (bracketed) s = bracketed[1]
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(s)) s = s.slice(0, s.lastIndexOf(':'))
  return isIP(s) ? s.toLowerCase() : undefined
}

/**
 * IP del cliente. Con TRUST_PROXY se usa X-Forwarded-For contando `hops` desde la DERECHA (lo que
 * agregaron nuestros proxies): los valores de la izquierda los manda el cliente y se pueden falsear.
 * Si el header no trae una IP válida en esa posición, se usa X-Real-IP o la dirección del socket.
 */
export function clientIp(c: AppContext, trustProxy: boolean, hops = 1): string {
  // c.env puede no existir en tests (app.request sin bindings).
  const env = c.env as NodeBindings | undefined
  const socketIp = normalizeIp(env?.incoming?.socket?.remoteAddress) ?? 'desconocida'
  if (!trustProxy) return socketIp
  const list = (c.req.header('x-forwarded-for') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const fwd = list.length >= hops ? normalizeIp(list[list.length - hops]) : undefined
  return fwd ?? normalizeIp(c.req.header('x-real-ip')) ?? socketIp
}

/** ¿La request llegó por HTTPS? (directo, o vía proxy confiable con X-Forwarded-Proto). */
export function requestIsHttps(c: AppContext, trustProxy: boolean): boolean {
  if (trustProxy && firstHeaderValue(c.req.header('x-forwarded-proto'))?.toLowerCase() === 'https') return true
  try {
    return new URL(c.req.url).protocol === 'https:'
  } catch {
    return false
  }
}

/** Host "esperado" de la request (Host, o X-Forwarded-Host con TRUST_PROXY). */
export function requestHost(
  headers: { host?: string | undefined; forwardedHost?: string | undefined },
  trustProxy: boolean,
  fallbackUrl?: string,
): string | undefined {
  if (trustProxy) {
    const fwd = firstHeaderValue(headers.forwardedHost)
    if (fwd) return fwd.toLowerCase()
  }
  if (headers.host) return headers.host.trim().toLowerCase()
  if (fallbackUrl) {
    try {
      return new URL(fallbackUrl).host.toLowerCase()
    } catch {
      return undefined
    }
  }
  return undefined
}

/** true si el header Origin apunta al mismo host que la request. Origin ausente → true. */
export function originMatchesHost(origin: string | undefined, host: string | undefined): boolean {
  if (origin === undefined) return true
  if (!host || origin === 'null') return false
  try {
    const o = new URL(origin)
    const h = new URL(`${o.protocol}//${host}`)
    // URL normaliza los puertos por defecto (80/443), así "localhost:80" === "localhost" en http.
    return o.hostname.toLowerCase() === h.hostname.toLowerCase() && o.port === h.port
  } catch {
    return false
  }
}
