import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { devDoc } from '../shared/dev'
import { planDoc, planProblems, type PlanDoc } from '../shared/plan'
import { DB_FILENAME, openDb } from './db'
import { countDevHistory, getDev } from './dev'
import { makeTempDir, removeDir } from './testing'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TSX = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs')
const CLI = path.join(ROOT, 'server', 'cli', 'plan.ts')
const PLAN_FILE = path.join(ROOT, 'plan', 'plan.json')
const DEV_FILE = path.join(ROOT, 'plan', 'desarrollo.json')

/** Corre la CLI en `cwd` (sin .env) con DATA_DIR relativo, como lo haría alguien desde otra carpeta. */
function cli(cwd: string, args: string[]) {
  const env: NodeJS.ProcessEnv = { ...process.env, DATA_DIR: './data', NODE_ENV: 'test' }
  for (const k of Object.keys(env)) if (k.startsWith('WALDEN_PASSWORD_')) delete env[k]
  const r = spawnSync(process.execPath, [TSX, CLI, ...args], { cwd, env, encoding: 'utf8', timeout: 60_000 })
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
}

const readRaw = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'))

describe('CLI del timeline de desarrollo (plan dev …)', () => {
  let cwd: string
  const dataDir = () => path.join(cwd, 'data')
  const write = (name: string, value: unknown) => {
    fs.writeFileSync(path.join(cwd, name), JSON.stringify(value))
    return name
  }
  beforeAll(() => {
    cwd = makeTempDir('walden-dev-cli-')
  })
  afterAll(() => removeDir(cwd))

  it('dev validate revisa el archivo y sus "impl" contra plan/plan.json, sin necesitar (ni crear) una base', () => {
    const ok = cli(cwd, ['dev', 'validate', DEV_FILE])
    expect(ok.stderr).toBe('')
    expect(ok.code).toBe(0)
    expect(ok.stdout).toContain('está bien')
    // En la carpeta temporal no hay plan/plan.json: usa el del proyecto.
    expect(ok.stdout).toContain(`revisadas contra ${PLAN_FILE}`)
    expect(ok.stdout).toMatch(/Features: \d+ hechas · \d+ en curso · \d+ pendientes/)
    expect(ok.stdout).toMatch(/Avance: \d+ %/)
    expect(ok.stdout).toMatch(/Hoy: .*\d{2}\/\d{2}\/\d{4}/)
    expect(ok.stdout).toContain('Semana 0')
    expect(ok.stdout).toContain('Tareas de hoy')
    expect(fs.existsSync(dataDir())).toBe(false)

    const dev = readRaw(DEV_FILE)
    dev.features[0].estimateDays = 0
    dev.days[0].done = []
    const bad = cli(cwd, ['dev', 'validate', write('dev-roto.json', dev)])
    expect(bad.code).toBe(1)
    expect(bad.stderr).toContain('no cumple el formato del timeline de desarrollo')
    expect(bad.stderr).toContain(`features[0] (${dev.features[0].id}).estimateDays`)
    expect(bad.stderr).toContain(`days[0] (${dev.days[0].date}).done`)

    const refs = readRaw(DEV_FILE)
    refs.features[1].impl = ['tarea-fantasma']
    refs.features[2].module = 'modulo-fantasma'
    const badRefs = cli(cwd, ['dev', 'validate', write('dev-refs.json', refs)])
    expect(badRefs.code).toBe(1)
    expect(badRefs.stderr).toContain(`feature ${refs.features[1].id}: tarea de implementación inexistente "tarea-fantasma"`)
    expect(badRefs.stderr).toContain('módulo inexistente "modulo-fantasma"')
    expect(fs.existsSync(dataDir())).toBe(false)
  }, 120_000)

  it('dev validate --plan revisa contra otro plan (y se niega si ese plan está roto)', () => {
    const plan = readRaw(PLAN_FILE) as PlanDoc
    const dev = devDoc.parse(readRaw(DEV_FILE))
    const used = new Set(dev.features.flatMap((f) => f.impl))
    const gone = plan.items.find((i) => used.has(i.id))!.id
    const smaller = { ...plan, items: plan.items.filter((i) => i.id !== gone) }
    // Si ese plan más chico tiene otras referencias rotas (pedidos, dolores), se las sacamos: acá interesa el timeline.
    smaller.asks = smaller.asks.map((a) => ({ ...a, blocks: a.blocks.filter((b) => b !== gone) }))
    smaller.pains = smaller.pains.map((p) => ({ ...p, solvedBy: p.solvedBy.filter((s) => s !== gone) }))
    expect(planProblems(planDoc.parse(smaller))).toEqual([])

    const res = cli(cwd, ['dev', 'validate', DEV_FILE, '--plan', write('plan-chico.json', smaller)])
    expect(res.code).toBe(1)
    expect(res.stderr).toContain(`tarea de implementación inexistente "${gone}"`)

    const okPlan = cli(cwd, ['dev', 'validate', DEV_FILE, `--plan=${PLAN_FILE}`])
    expect(okPlan.code).toBe(0)
    expect(okPlan.stdout).toContain(`revisadas contra ${PLAN_FILE}`)

    const brokenPlan = { ...plan, items: [{ ...plan.items[0], lane: 'fila-fantasma' }, ...plan.items.slice(1)] }
    const res2 = cli(cwd, ['dev', 'validate', DEV_FILE, '--plan', write('plan-roto.json', brokenPlan)])
    expect(res2.code).toBe(1)
    expect(res2.stderr).toContain('fila inexistente "fila-fantasma"')

    const misplaced = cli(cwd, ['dev', 'history', '--plan', PLAN_FILE])
    expect(misplaced.code).toBe(1)
    expect(misplaced.stderr).toContain('--plan solo se usa con dev validate')
  }, 120_000)

  it('dev import: se niega sin base, se revisa contra el plan cargado, y export/history lo muestran', () => {
    const refused = cli(cwd, ['dev', 'import', DEV_FILE, '--por', 'ezequiel'])
    expect(refused.code).toBe(1)
    expect(refused.stderr).toContain('No encontré la base de datos')
    expect(fs.existsSync(dataDir())).toBe(false)

    // Un archivo roto no crea ni toca la base.
    const broken = cli(cwd, ['dev', 'import', 'dev-roto.json', '--init'])
    expect(broken.code).toBe(1)
    expect(fs.existsSync(dataDir())).toBe(false)

    // Sin plan de implementación cargado: carga igual pero avisa que no revisó las "impl".
    const first = cli(cwd, ['dev', 'import', DEV_FILE, '--por', 'ezequiel', '--init'])
    expect(first.stderr).toBe('')
    expect(first.code).toBe(0)
    expect(first.stdout).toContain(path.join(cwd, 'data', DB_FILENAME))
    expect(first.stdout).toContain('Timeline de desarrollo cargado')
    expect(first.stdout).toContain('no se revisó que las "impl" existan')
    expect(first.stdout).toMatch(/Avance: \d+ %/)

    // Con el plan cargado, un timeline que apunta a tareas que no existen se rechaza y no se guarda.
    expect(cli(cwd, ['import', PLAN_FILE, '--por', 'ezequiel']).code).toBe(0)
    const badRefs = readRaw(DEV_FILE)
    badRefs.features[1].impl = ['tarea-fantasma']
    badRefs.subtitle = 'Otra versión'
    const rejected = cli(cwd, ['dev', 'import', write('dev-impl.json', badRefs)])
    expect(rejected.code).toBe(1)
    expect(rejected.stderr).toContain('tarea de implementación inexistente "tarea-fantasma"')
    expect(rejected.stderr).toContain('cargalo primero')

    const expected = devDoc.parse(readRaw(DEV_FILE))
    const db = openDb(dataDir())
    try {
      expect(getDev(db).dev).toEqual(expected)
      expect(getDev(db).updatedBy).toBe('ezequiel')
      expect(countDevHistory(db)).toBe(1)
    } finally {
      db.close()
    }

    const again = cli(cwd, ['dev', 'import', DEV_FILE, '--por=brian'])
    expect(again.code).toBe(0)
    expect(again.stdout).toContain('Sin cambios')
    expect(again.stdout).not.toContain('no se revisó')

    const unknownUser = cli(cwd, ['dev', 'import', DEV_FILE, '--por', 'nadie'])
    expect(unknownUser.code).toBe(1)
    expect(unknownUser.stderr).toContain('No existe el usuario "nadie"')

    const exported = cli(cwd, ['dev', 'export'])
    expect(exported.code).toBe(0)
    expect(JSON.parse(exported.stdout)).toEqual(expected)
    expect(exported.stderr).toContain(DB_FILENAME)

    const history = cli(cwd, ['dev', 'history'])
    expect(history.code).toBe(0)
    expect(history.stdout).toContain('Versiones del timeline de desarrollo')
    expect(history.stdout).toContain('#1')
    expect(history.stdout).toContain('ezequiel')
    expect(history.stdout).toContain('vigente')

    const missing = cli(cwd, ['dev', 'export', '9'])
    expect(missing.code).toBe(1)
    expect(missing.stderr).toContain('No hay una versión #9')
    expect(missing.stderr).toContain('npm run plan -- dev history')

    const unknownCmd = cli(cwd, ['dev', 'borrar'])
    expect(unknownCmd.code).toBe(1)
    expect(unknownCmd.stderr).toContain('Comando desconocido: "dev borrar"')

    const help = cli(cwd, ['dev'])
    expect(help.code).toBe(0)
    expect(help.stdout).toContain('dev validate')
  }, 240_000)

  it('import de un plan que deja "impl" del timeline sin su tarea: carga, pero avisa', () => {
    const plan = readRaw(PLAN_FILE) as PlanDoc
    const dev = devDoc.parse(readRaw(DEV_FILE))
    const used = new Set(dev.features.flatMap((f) => f.impl))
    const gone = plan.items.find((i) => used.has(i.id))!.id
    const smaller = {
      ...plan,
      items: plan.items.filter((i) => i.id !== gone),
      asks: plan.asks.map((a) => ({ ...a, blocks: a.blocks.filter((b) => b !== gone) })),
      pains: plan.pains.map((p) => ({ ...p, solvedBy: p.solvedBy.filter((s) => s !== gone) })),
    }
    const res = cli(cwd, ['import', write('plan-sin-tarea.json', smaller)])
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('Plan cargado')
    expect(res.stdout).toContain('El timeline de desarrollo cargado apunta a')
    expect(res.stdout).toContain(gone)
  }, 120_000)
})
