import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { planDoc } from '../shared/plan'
import { DB_FILENAME, openDb } from './db'
import { countPlanHistory, getPlan } from './plan'
import { makeTempDir, removeDir } from './testing'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TSX = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs')
const CLI = path.join(ROOT, 'server', 'cli', 'plan.ts')
const PLAN_FILE = path.join(ROOT, 'plan', 'plan.json')

/** Corre la CLI en `cwd` (sin .env) con DATA_DIR relativo, como lo haría alguien desde otra carpeta. */
function cli(cwd: string, args: string[]) {
  const env: NodeJS.ProcessEnv = { ...process.env, DATA_DIR: './data', NODE_ENV: 'test' }
  for (const k of Object.keys(env)) if (k.startsWith('WALDEN_PASSWORD_')) delete env[k]
  const r = spawnSync(process.execPath, [TSX, CLI, ...args], { cwd, env, encoding: 'utf8', timeout: 60_000 })
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
}

describe('CLI del plan', () => {
  let cwd: string
  const dataDir = () => path.join(cwd, 'data')
  beforeAll(() => {
    cwd = makeTempDir('walden-plan-cli-')
  })
  afterAll(() => removeDir(cwd))

  it('validate revisa el archivo sin necesitar (ni crear) una base', () => {
    const ok = cli(cwd, ['validate', PLAN_FILE])
    expect(ok.stderr).toBe('')
    expect(ok.code).toBe(0)
    expect(ok.stdout).toContain('está bien')
    expect(ok.stdout).toMatch(/\d+ tareas/)
    expect(ok.stdout).toMatch(/Avance total: \d+ %/)
    expect(fs.existsSync(dataDir())).toBe(false)

    const plan = JSON.parse(fs.readFileSync(PLAN_FILE, 'utf8'))
    plan.items[0].lane = 'fila-que-no-existe'
    plan.items[1].start = '1/10/2026'
    fs.writeFileSync(path.join(cwd, 'roto.json'), JSON.stringify(plan))
    const bad = cli(cwd, ['validate', 'roto.json'])
    expect(bad.code).toBe(1)
    expect(bad.stderr).toContain('no cumple el formato del plan')
    expect(bad.stderr).toContain(`items[1] (${plan.items[1].id}).start`)

    plan.items[1].start = plan.items[1].end
    fs.writeFileSync(path.join(cwd, 'roto.json'), JSON.stringify(plan))
    const refs = cli(cwd, ['validate', 'roto.json'])
    expect(refs.code).toBe(1)
    expect(refs.stderr).toContain('fila inexistente "fila-que-no-existe"')

    fs.writeFileSync(path.join(cwd, 'no-json.json'), '{ "version": 1, ')
    const notJson = cli(cwd, ['validate', 'no-json.json'])
    expect(notJson.code).toBe(1)
    expect(notJson.stderr).toContain('no es un JSON válido')
    expect(fs.existsSync(dataDir())).toBe(false)
  }, 120_000)

  it('import sin base se niega (salvo --init); con --init carga el plan y export/history lo muestran', () => {
    const refused = cli(cwd, ['import', PLAN_FILE, '--por', 'ezequiel'])
    expect(refused.code).toBe(1)
    expect(refused.stderr).toContain('No encontré la base de datos')
    expect(refused.stderr).toContain(path.join(cwd, 'data', DB_FILENAME))
    expect(fs.existsSync(dataDir())).toBe(false)

    // Un archivo roto no crea ni toca la base.
    const broken = cli(cwd, ['import', 'roto.json', '--init'])
    expect(broken.code).toBe(1)
    expect(fs.existsSync(dataDir())).toBe(false)

    const imported = cli(cwd, ['import', PLAN_FILE, '--por', 'ezequiel', '--init'])
    expect(imported.code).toBe(0)
    expect(imported.stdout).toContain(path.join(cwd, 'data', DB_FILENAME))
    expect(imported.stdout).toContain('Plan cargado')

    const expected = planDoc.parse(JSON.parse(fs.readFileSync(PLAN_FILE, 'utf8')))
    const db = openDb(dataDir())
    try {
      const res = getPlan(db)
      expect(res.plan).toEqual(expected)
      expect(res.updatedBy).toBe('ezequiel')
      expect(countPlanHistory(db)).toBe(1)
    } finally {
      db.close()
    }

    const again = cli(cwd, ['import', PLAN_FILE, '--por=brian'])
    expect(again.code).toBe(0)
    expect(again.stdout).toContain('Sin cambios')

    const unknownUser = cli(cwd, ['import', PLAN_FILE, '--por', 'nadie'])
    expect(unknownUser.code).toBe(1)
    expect(unknownUser.stderr).toContain('No existe el usuario "nadie"')

    const exported = cli(cwd, ['export'])
    expect(exported.code).toBe(0)
    expect(JSON.parse(exported.stdout)).toEqual(expected)
    expect(exported.stderr).toContain(DB_FILENAME)

    const history = cli(cwd, ['history'])
    expect(history.code).toBe(0)
    expect(history.stdout).toContain('#1')
    expect(history.stdout).toContain('ezequiel')
    expect(history.stdout).toContain('vigente')

    const missing = cli(cwd, ['export', '7'])
    expect(missing.code).toBe(1)
    expect(missing.stderr).toContain('No hay una versión #7')

    const wrongFlag = cli(cwd, ['history', '--por', 'ezequiel'])
    expect(wrongFlag.code).toBe(1)
    expect(wrongFlag.stderr).toContain('--por solo se usa con import')

    const unknownCmd = cli(cwd, ['borrar'])
    expect(unknownCmd.code).toBe(1)
    expect(unknownCmd.stderr).toContain('Comando desconocido')
  }, 180_000)
})
