/**
 * Headers de seguridad, CSP (producción), chequeo de Origin (anti-CSRF) y Content-Type JSON.
 */
import { createMiddleware } from 'hono/factory'
import type { Config } from './config'
import { originMatchesHost, requestHost, requestIsHttps, type AppEnv } from './context'

/**
 * CSP de producción. `wsOrigin` es el WebSocket del MISMO host (ej. "wss://pizarra.walden.com"):
 * se nombra explícito porque algunos navegadores viejos no incluyen ws/wss en 'self'. Nunca
 * "ws: wss:" a secas, que dejaría abrir sockets contra cualquier host.
 */
export function buildCsp(wsOrigin?: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    wsOrigin ? `connect-src 'self' ${wsOrigin}` : "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ')
}

/** Host válido para meter en un header (nombre/IPv4/[IPv6] con puerto opcional). */
const SAFE_HOST_RE = /^(?:[a-z0-9.-]+|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i

/** HSTS: un año. Solo se manda en respuestas que llegaron por HTTPS. */
export const HSTS = 'max-age=31536000'

export function securityHeaders(config: Pick<Config, 'isProduction' | 'trustProxy'>) {
  return createMiddleware<AppEnv>(async (c, next) => {
    await next()
    const h = c.res.headers
    h.set('X-Content-Type-Options', 'nosniff')
    h.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    h.set('X-Frame-Options', 'DENY')
    h.set('Cross-Origin-Opener-Policy', 'same-origin')
    h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
    if (config.isProduction) {
      const https = requestIsHttps(c, config.trustProxy)
      const host = requestHost(
        { host: c.req.header('host'), forwardedHost: c.req.header('x-forwarded-host') },
        config.trustProxy,
        c.req.url,
      )
      const wsOrigin = host && SAFE_HOST_RE.test(host) ? `${https ? 'wss' : 'ws'}://${host}` : undefined
      h.set('Content-Security-Policy', buildCsp(wsOrigin))
      if (https) h.set('Strict-Transport-Security', HSTS)
    }
    if (c.req.path.startsWith('/api/') && !h.has('Cache-Control')) h.set('Cache-Control', 'no-store')
  })
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Anti-CSRF: en métodos que modifican, si viene `Origin` tiene que ser del mismo host
 * (Host, o X-Forwarded-Host con TRUST_PROXY). Complementa SameSite=Lax de la cookie.
 */
export function originCheck(config: Pick<Config, 'trustProxy'>) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (MUTATING.has(c.req.method)) {
      const host = requestHost(
        { host: c.req.header('host'), forwardedHost: c.req.header('x-forwarded-host') },
        config.trustProxy,
        c.req.url,
      )
      if (!originMatchesHost(c.req.header('origin'), host)) {
        return c.json({ error: 'Origen no permitido' }, 403)
      }
    }
    await next()
  })
}

function hasBody(headers: { contentLength?: string; transferEncoding?: string }): boolean {
  if (headers.transferEncoding) return true
  const len = Number(headers.contentLength ?? '0')
  return Number.isFinite(len) && len > 0
}

/** Si una request que modifica trae cuerpo, tiene que ser JSON. */
export function requireJsonBody() {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (MUTATING.has(c.req.method)) {
      const withBody = hasBody({
        contentLength: c.req.header('content-length'),
        transferEncoding: c.req.header('transfer-encoding'),
      })
      const type = (c.req.header('content-type') ?? '').trim().toLowerCase()
      // Con cuerpo (o con un Content-Type declarado) exigimos JSON: application/json o application/*+json.
      if ((withBody || type) && !/^application\/([a-z0-9.-]+\+)?json(\s*;|$)/.test(type)) {
        return c.json({ error: 'El cuerpo tiene que ser JSON (Content-Type: application/json)' }, 415)
      }
    }
    await next()
  })
}
