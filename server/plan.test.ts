import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { planDoc, type PlanDoc, type PlanResponse } from '../shared/plan'
import { getMeta, migrate, SCHEMA_VERSION } from './db'
import type { Logger } from './log'
import {
  countPlanHistory,
  getPlan,
  getPlanHistoryEntry,
  listPlanHistory,
  PLAN_HISTORY_MAX,
  PlanInvalidError,
  readStoredPlan,
  savePlan,
} from './plan'
import { loginAs, makeTestApp, type TestApp } from './testing'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function realPlan(): PlanDoc {
  return planDoc.parse(JSON.parse(fs.readFileSync(path.join(ROOT, 'plan', 'plan.json'), 'utf8')))
}

describe('GET /api/plan', () => {
  let t: TestApp
  let cookie: string
  beforeAll(async () => {
    t = await makeTestApp()
    cookie = await loginAs(t.app, 'brian')
  })
  afterAll(() => t.cleanup())

  it('la migración crea las tablas del plan', () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(3)
    expect(getMeta(t.db, 'schema_version')).toBe(String(SCHEMA_VERSION))
    const tables = t.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'plan%' ORDER BY name")
      .all()
      .map((r) => r.name)
    expect(tables).toEqual(['plan', 'plan_history'])
    expect(migrate(t.db)).toBe(SCHEMA_VERSION)
  })

  it('sin sesión responde 401', async () => {
    const res = await t.app.request('/api/plan')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: expect.any(String) })
  })

  it('sin plan cargado responde plan: null', async () => {
    const res = await t.app.request('/api/plan', { headers: { Cookie: cookie } })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({ plan: null, updatedAt: null, updatedBy: null } satisfies PlanResponse)
  })

  it('después de savePlan devuelve el plan, cuándo y quién', async () => {
    const plan = realPlan()
    const saved = savePlan(t.db, plan, 'ezequiel', 1_790_000_000_000)
    expect(saved).toEqual({ changed: true, updatedAt: 1_790_000_000_000 })
    const res = await t.app.request('/api/plan', { headers: { Cookie: cookie } })
    expect(res.status).toBe(200)
    const body = (await res.json()) as PlanResponse
    expect(body.updatedAt).toBe(1_790_000_000_000)
    expect(body.updatedBy).toBe('ezequiel')
    expect(body.plan).toEqual(plan)
  })

  it('no hay forma de escribir el plan por la API', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await t.app.request('/api/plan', {
        method,
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: method === 'DELETE' ? undefined : '{}',
      })
      expect(res.status, method).toBe(404)
    }
    expect(readStoredPlan(t.db)).not.toBeNull()
  })
})

describe('savePlan / getPlan', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await makeTestApp()
  })
  afterAll(() => t.cleanup())

  it('guarda, agrega al historial y no duplica si el contenido es idéntico', () => {
    const plan = realPlan()
    expect(savePlan(t.db, plan, 'ezequiel', 1000)).toEqual({ changed: true, updatedAt: 1000 })
    expect(savePlan(t.db, plan, 'brian', 2000)).toEqual({ changed: false, updatedAt: 1000 })
    expect(countPlanHistory(t.db)).toBe(1)
    const changed = { ...plan, title: 'Plan nuevo' }
    expect(savePlan(t.db, changed, null, 3000)).toEqual({ changed: true, updatedAt: 3000 })
    expect(getPlan(t.db)).toEqual({ plan: changed, updatedAt: 3000, updatedBy: null })
    const history = listPlanHistory(t.db)
    expect(history.map((h) => [h.updatedAt, h.updatedBy])).toEqual([
      [3000, null],
      [1000, 'ezequiel'],
    ])
    expect(JSON.parse(getPlanHistoryEntry(t.db, history[1].id)!.json)).toEqual(plan)
  })

  it(`conserva solo las últimas ${PLAN_HISTORY_MAX} versiones`, () => {
    const plan = realPlan()
    const before = countPlanHistory(t.db)
    const extra = PLAN_HISTORY_MAX + 5
    for (let i = 0; i < extra; i++) savePlan(t.db, { ...plan, subtitle: `Versión ${i}` }, 'ezequiel', 10_000 + i)
    expect(before + extra).toBeGreaterThan(PLAN_HISTORY_MAX)
    expect(countPlanHistory(t.db)).toBe(PLAN_HISTORY_MAX)
    const history = listPlanHistory(t.db)
    expect(history).toHaveLength(PLAN_HISTORY_MAX)
    expect(history[0].updatedAt).toBe(10_000 + extra - 1)
    expect(history[PLAN_HISTORY_MAX - 1].updatedAt).toBe(10_000 + extra - PLAN_HISTORY_MAX)
    expect(getPlan(t.db).plan?.subtitle).toBe(`Versión ${extra - 1}`)
  })

  it('rechaza un plan con problemas y no toca lo guardado', () => {
    const current = readStoredPlan(t.db)
    const count = countPlanHistory(t.db)
    const broken = realPlan()
    broken.items[0] = { ...broken.items[0], lane: 'no-existe' }
    expect(() => savePlan(t.db, broken, 'ezequiel')).toThrow(PlanInvalidError)
    const notSchema = { ...realPlan(), version: 2 } as unknown as PlanDoc
    expect(() => savePlan(t.db, notSchema, 'ezequiel')).toThrow(PlanInvalidError)
    expect(readStoredPlan(t.db)).toEqual(current)
    expect(countPlanHistory(t.db)).toBe(count)
  })

  it('si lo guardado no cumple el formato, responde plan: null y avisa una sola vez en el log', () => {
    const errors: string[] = []
    const log: Logger = { info: () => {}, warn: () => {}, error: (msg) => errors.push(msg) }
    t.db.prepare('UPDATE plan SET json = ? WHERE id = 1').run(JSON.stringify({ version: 1, title: 'viejo' }))
    expect(getPlan(t.db, log)).toEqual({ plan: null, updatedAt: null, updatedBy: null })
    expect(getPlan(t.db, log)).toEqual({ plan: null, updatedAt: null, updatedBy: null })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('no cumple el formato')

    t.db.prepare('UPDATE plan SET json = ? WHERE id = 1').run('{roto')
    expect(getPlan(t.db, log).plan).toBeNull()
    expect(errors).toHaveLength(2)
    expect(errors[1]).toContain('no es un JSON válido')

    // Cargar uno bueno lo arregla.
    const plan = realPlan()
    savePlan(t.db, plan, 'ezequiel', 99_999)
    expect(getPlan(t.db, log)).toEqual({ plan, updatedAt: 99_999, updatedBy: 'ezequiel' })
  })
})
