/**
 * Configuración del servidor a partir de variables de entorno (ver SPEC §4.1 y .env.example).
 */
import path from 'node:path'

export type CookieSecureMode = 'auto' | 'always' | 'never'

export type Config = {
  port: number
  host: string
  /** Carpeta absoluta donde viven walden.db y credenciales-iniciales.txt. */
  dataDir: string
  /** Carpeta absoluta con el build del cliente (dist/). */
  staticDir: string
  nodeEnv: string
  isProduction: boolean
  /** auto = Secure si la request llegó por https (o X-Forwarded-Proto: https con TRUST_PROXY). */
  cookieSecure: CookieSecureMode
  trustProxy: boolean
  /**
   * Cuántos proxies confiables hay adelante (TRUST_PROXY_HOPS, por defecto 1). La IP del cliente es
   * la N-ésima de X-Forwarded-For contando desde la DERECHA: las de la izquierda las puede inventar él.
   */
  trustProxyHops: number
  /** Contraseñas iniciales por username (solo se usan al crear el usuario semilla). */
  initialPasswords: Record<string, string>
}

type Env = Record<string, string | undefined>

function str(env: Env, key: string): string | undefined {
  const v = env[key]
  if (v === undefined) return undefined
  const t = v.trim()
  return t === '' ? undefined : t
}

function bool(env: Env, key: string, fallback: boolean): boolean {
  const v = str(env, key)?.toLowerCase()
  if (v === undefined) return fallback
  if (['1', 'true', 'yes', 'si', 'sí', 'on'].includes(v)) return true
  if (['0', 'false', 'no', 'off'].includes(v)) return false
  throw new Error(`${key} tiene que ser true o false (valor recibido: "${v}")`)
}

function port(env: Env, key: string, fallback: number): number {
  const v = str(env, key)
  if (v === undefined) return fallback
  const n = Number(v)
  if (!Number.isInteger(n) || n < 0 || n > 65535) throw new Error(`${key} no es un puerto válido: "${v}"`)
  return n
}

/** Lee la configuración. `overrides` se usa en tests. */
export function loadConfig(env: Env = process.env, overrides: Partial<Config> = {}): Config {
  const nodeEnv = str(env, 'NODE_ENV') ?? 'development'
  const secureRaw = str(env, 'COOKIE_SECURE')?.toLowerCase()
  let cookieSecure: CookieSecureMode = 'auto'
  if (secureRaw !== undefined && secureRaw !== 'auto') cookieSecure = bool(env, 'COOKIE_SECURE', false) ? 'always' : 'never'

  const initialPasswords: Record<string, string> = {}
  for (const [key, value] of Object.entries(env)) {
    const m = /^WALDEN_PASSWORD_([A-Z0-9_]+)$/.exec(key)
    if (m && value && value.trim()) initialPasswords[m[1].toLowerCase()] = value.trim()
  }

  const isProduction = nodeEnv === 'production'
  const config: Config = {
    // En producción manda PORT (lo definen Railway, Fly, Render…). En desarrollo la API usa
    // API_PORT: PORT suele ser el puerto de Vite (lo setean algunas herramientas) y chocarían.
    port: isProduction ? port(env, 'PORT', 8787) : port(env, 'API_PORT', 8787),
    host: str(env, 'HOST') ?? '0.0.0.0',
    dataDir: path.resolve(str(env, 'DATA_DIR') ?? './data'),
    staticDir: path.resolve(str(env, 'STATIC_DIR') ?? './dist'),
    nodeEnv,
    isProduction,
    cookieSecure,
    trustProxy: bool(env, 'TRUST_PROXY', false),
    trustProxyHops: hops(env, 'TRUST_PROXY_HOPS', 1),
    initialPasswords,
  }
  return { ...config, ...overrides }
}

function hops(env: Env, key: string, fallback: number): number {
  const v = str(env, key)
  if (v === undefined) return fallback
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1 || n > 10) throw new Error(`${key} tiene que ser un número entre 1 y 10 (valor recibido: "${v}")`)
  return n
}

/** Advertencias de configuración para mostrar al arrancar (vacío = todo bien). */
export function configWarnings(config: Pick<Config, 'isProduction' | 'trustProxy' | 'cookieSecure'>): string[] {
  const out: string[] = []
  if (config.isProduction && !config.trustProxy) {
    out.push(
      'TRUST_PROXY=false en producción. Si hay un proxy adelante (Caddy, nginx, Railway, Fly…), poné TRUST_PROXY=true: ' +
        'si no, todos los intentos de login parecen venir de la IP del proxy (un bloqueo afecta a todos)' +
        (config.cookieSecure === 'auto'
          ? ' y la cookie de sesión sale sin Secure aunque el sitio sea https (o poné COOKIE_SECURE=true).'
          : '.'),
    )
  }
  return out
}
