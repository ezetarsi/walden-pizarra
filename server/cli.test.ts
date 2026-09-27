import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DB_FILENAME, openDb } from './db'
import { getUserByUsername } from './users'
import { verifyPassword } from './passwords'
import { makeTempDir, removeDir } from './testing'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TSX = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs')
const CLI = path.join(ROOT, 'server', 'cli', 'users.ts')

/** Corre la CLI en `cwd` (sin .env) con DATA_DIR relativo, como lo haría alguien desde otra carpeta. */
function cli(cwd: string, args: string[], input?: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, DATA_DIR: './data', NODE_ENV: 'test' }
  for (const k of Object.keys(env)) if (k.startsWith('WALDEN_PASSWORD_')) delete env[k]
  const r = spawnSync(process.execPath, [TSX, CLI, ...args], { cwd, env, input, encoding: 'utf8', timeout: 60_000 })
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
}

describe('CLI de usuarios', () => {
  let cwd: string
  beforeAll(() => {
    cwd = makeTempDir('walden-cli-')
  })
  afterAll(() => removeDir(cwd))

  it('sin base en DATA_DIR se niega a crear una (salvo --init) y dice qué ruta miró', () => {
    const r = cli(cwd, ['disable', 'brian'])
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('No encontré la base de datos')
    expect(r.stderr).toContain(path.join(cwd, 'data', DB_FILENAME))
    expect(fs.existsSync(path.join(cwd, 'data'))).toBe(false)
  }, 60_000)

  it('--init crea la base; después los comandos muestran la ruta y set-password --stdin no imprime la clave', async () => {
    const init = cli(cwd, ['list', '--init'])
    expect(init.code).toBe(0)
    expect(init.stdout).toContain(path.join(cwd, 'data', DB_FILENAME))
    expect(init.stdout).toContain('brian')

    const set = cli(cwd, ['set-password', 'brian', '--stdin'], 'una-clave-por-stdin\n')
    expect(set.code).toBe(0)
    expect(set.stdout).toContain(path.join(cwd, 'data', DB_FILENAME))
    expect(set.stdout).not.toContain('una-clave-por-stdin')
    const db = openDb(path.join(cwd, 'data'))
    try {
      const brian = getUserByUsername(db, 'brian')!
      expect(await verifyPassword('una-clave-por-stdin', brian.passwordHash)).toBe(true)
    } finally {
      db.close()
    }

    const unknown = cli(cwd, ['list', '--algo'])
    expect(unknown.code).toBe(1)
    expect(unknown.stderr).toContain('Opción desconocida')
  }, 120_000)
})
