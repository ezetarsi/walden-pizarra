/**
 * Utilidades para los tests del servidor (no se incluye en el build: solo lo importan *.test.ts).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Hono } from 'hono'
import { loadConfig, type Config } from './config'
import type { Db } from './db'
import { silentLogger } from './log'
import { prepareDatabase } from './server'
import { createApp } from './app'
import type { AppEnv } from './context'

export const TEST_PASSWORDS = {
  ezequiel: 'clave-ezequiel-123',
  brian: 'clave-brian-456',
  valentin: 'clave-valentin-789',
} as const

export function makeTempDir(prefix = 'walden-test-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

export function removeDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  } catch {
    /* en Windows un archivo puede quedar tomado un instante; no es grave en tests */
  }
}

export function testConfig(dataDir: string, overrides: Partial<Config> = {}, withPasswords = true): Config {
  return loadConfig(
    {
      NODE_ENV: 'test',
      DATA_DIR: dataDir,
      API_PORT: '0',
      HOST: '127.0.0.1',
      ...(withPasswords
        ? {
            WALDEN_PASSWORD_EZEQUIEL: TEST_PASSWORDS.ezequiel,
            WALDEN_PASSWORD_BRIAN: TEST_PASSWORDS.brian,
            WALDEN_PASSWORD_VALENTIN: TEST_PASSWORDS.valentin,
          }
        : {}),
    },
    overrides,
  )
}

export type TestApp = {
  app: Hono<AppEnv>
  db: Db
  config: Config
  dir: string
  cleanup: () => void
}

/** App HTTP completa sobre una base temporal (sin servidor de tiempo real). */
export async function makeTestApp(overrides: Partial<Config> = {}, withPasswords = true): Promise<TestApp> {
  const dir = makeTempDir()
  const config = testConfig(dir, overrides, withPasswords)
  const db = await prepareDatabase(config, silentLogger)
  const app = createApp({ db, config, log: silentLogger })
  return {
    app,
    db,
    config,
    dir,
    cleanup: () => {
      try {
        db.close()
      } catch {
        /* ya cerrada */
      }
      removeDir(dir)
    },
  }
}

export function jsonInit(method: string, body?: unknown, headers: Record<string, string> = {}): RequestInit {
  return {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }
}

/** Extrae "walden_sid=…" del Set-Cookie de una respuesta. */
export function sessionCookieFrom(res: Response): string | null {
  const raw = res.headers.get('set-cookie')
  const m = raw ? /walden_sid=([^;]*)/.exec(raw) : null
  return m && m[1] ? `walden_sid=${m[1]}` : null
}

export async function loginAs(
  app: Hono<AppEnv>,
  username: keyof typeof TEST_PASSWORDS,
  password: string = TEST_PASSWORDS[username],
): Promise<string> {
  const res = await app.request('/api/auth/login', jsonInit('POST', { username, password }))
  if (res.status !== 200) throw new Error(`login ${username} → ${res.status} ${await res.text()}`)
  const cookie = sessionCookieFrom(res)
  if (!cookie) throw new Error('login sin cookie')
  return cookie
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

export async function waitFor(check: () => boolean | Promise<boolean>, label: string, timeoutMs = 5000): Promise<void> {
  const start = Date.now()
  while (!(await check())) {
    if (Date.now() - start > timeoutMs) throw new Error(`Tiempo agotado esperando: ${label}`)
    await sleep(15)
  }
}
