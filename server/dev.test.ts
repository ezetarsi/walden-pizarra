import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { devDoc, type DevDoc, type DevResponse } from '../shared/dev'
import { planDoc, type PlanDoc, type PlanResponse } from '../shared/plan'
import { getMeta, migrate, SCHEMA_VERSION } from './db'
import {
  brokenImplRefs,
  countDevHistory,
  DEV_HISTORY_MAX,
  DevInvalidError,
  getDev,
  getDevHistoryEntry,
  listDevHistory,
  readStoredDev,
  saveDev,
} from './dev'
import type { Logger } from './log'
import { countPlanHistory, readStoredPlan, savePlan } from './plan'
import { loginAs, makeTestApp, type TestApp } from './testing'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function realPlan(): PlanDoc {
  return planDoc.parse(JSON.parse(fs.readFileSync(path.join(ROOT, 'plan', 'plan.json'), 'utf8')))
}

function realDev(): DevDoc {
  return devDoc.parse(JSON.parse(fs.readFileSync(path.join(ROOT, 'plan', 'desarrollo.json'), 'utf8')))
}

describe('GET /api/plan/desarrollo', () => {
  let t: TestApp
  let cookie: string
  beforeAll(async () => {
    t = await makeTestApp()
    cookie = await loginAs(t.app, 'valentin')
  })
  afterAll(() => t.cleanup())

  it('la migración crea las tablas del timeline sin tocar las del plan', () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(4)
    expect(getMeta(t.db, 'schema_version')).toBe(String(SCHEMA_VERSION))
    const tables = t.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND (name LIKE 'plan%' OR name LIKE 'dev_plan%') ORDER BY name")
      .all()
      .map((r) => r.name)
    expect(tables).toEqual(['dev_plan', 'dev_plan_history', 'plan', 'plan_history'])
    expect(migrate(t.db)).toBe(SCHEMA_VERSION)
  })

  it('sin sesión responde 401', async () => {
    const res = await t.app.request('/api/plan/desarrollo')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: expect.any(String) })
  })

  it('sin timeline cargado responde dev: null', async () => {
    const res = await t.app.request('/api/plan/desarrollo', { headers: { Cookie: cookie } })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({ dev: null, updatedAt: null, updatedBy: null } satisfies DevResponse)
  })

  it('después de saveDev devuelve el timeline, cuándo y quién (y /api/plan sigue igual)', async () => {
    const plan = realPlan()
    const dev = realDev()
    savePlan(t.db, plan, 'ezequiel', 1_790_000_000_000)
    const saved = saveDev(t.db, dev, 'ezequiel', 1_790_000_100_000)
    expect(saved).toEqual({ changed: true, updatedAt: 1_790_000_100_000, implChecked: true })

    const res = await t.app.request('/api/plan/desarrollo', { headers: { Cookie: cookie } })
    expect(res.status).toBe(200)
    const body = (await res.json()) as DevResponse
    expect(body).toEqual({ dev, updatedAt: 1_790_000_100_000, updatedBy: 'ezequiel' })

    const planRes = await t.app.request('/api/plan', { headers: { Cookie: cookie } })
    expect(((await planRes.json()) as PlanResponse).plan).toEqual(plan)
  })

  it('no hay forma de escribir el timeline por la API', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await t.app.request('/api/plan/desarrollo', {
        method,
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: method === 'DELETE' ? undefined : '{}',
      })
      expect(res.status, method).toBe(404)
    }
    expect(countDevHistory(t.db)).toBe(1)
  })
})

describe('saveDev / getDev', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await makeTestApp()
  })
  afterAll(() => t.cleanup())

  it('sin plan de implementación cargado guarda igual, pero avisa que no revisó las "impl"', () => {
    const dev = realDev()
    expect(saveDev(t.db, dev, 'ezequiel', 1000)).toEqual({ changed: true, updatedAt: 1000, implChecked: false })
    expect(getDev(t.db)).toEqual({ dev, updatedAt: 1000, updatedBy: 'ezequiel' })
  })

  it('no duplica si el contenido es idéntico y guarda el historial', () => {
    savePlan(t.db, realPlan(), 'ezequiel', 1500)
    const dev = realDev()
    expect(saveDev(t.db, dev, 'brian', 2000)).toEqual({ changed: false, updatedAt: 1000, implChecked: true })
    expect(countDevHistory(t.db)).toBe(1)
    const changed = { ...dev, subtitle: 'Otra cosa' }
    expect(saveDev(t.db, changed, null, 3000)).toEqual({ changed: true, updatedAt: 3000, implChecked: true })
    expect(getDev(t.db)).toEqual({ dev: changed, updatedAt: 3000, updatedBy: null })
    const history = listDevHistory(t.db)
    expect(history.map((h) => [h.updatedAt, h.updatedBy])).toEqual([
      [3000, null],
      [1000, 'ezequiel'],
    ])
    expect(JSON.parse(getDevHistoryEntry(t.db, history[1].id)!.json)).toEqual(dev)
    // El plan de implementación tiene su propio historial.
    expect(countPlanHistory(t.db)).toBe(1)
  })

  it('rechaza "impl" que no existen en el plan cargado y no toca lo guardado', () => {
    const current = readStoredDev(t.db)
    const count = countDevHistory(t.db)
    const broken = realDev()
    broken.features[0] = { ...broken.features[0], impl: [...broken.features[0].impl, 'tarea-fantasma'] }
    let error: unknown
    try {
      saveDev(t.db, broken, 'ezequiel')
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(DevInvalidError)
    expect((error as DevInvalidError).problems).toEqual([`feature ${broken.features[0].id}: tarea de implementación inexistente "tarea-fantasma"`])

    const cycle = realDev()
    cycle.features[0] = { ...cycle.features[0], dependsOn: [cycle.features[0].id] }
    expect(() => saveDev(t.db, cycle, 'ezequiel')).toThrow(DevInvalidError)
    const notSchema = { ...realDev(), version: 2 } as unknown as DevDoc
    expect(() => saveDev(t.db, notSchema, 'ezequiel')).toThrow(DevInvalidError)

    expect(readStoredDev(t.db)).toEqual(current)
    expect(countDevHistory(t.db)).toBe(count)
  })

  it(`conserva solo las últimas ${DEV_HISTORY_MAX} versiones`, () => {
    const dev = realDev()
    const extra = DEV_HISTORY_MAX + 3
    for (let i = 0; i < extra; i++) saveDev(t.db, { ...dev, subtitle: `Versión ${i}` }, 'ezequiel', 10_000 + i)
    expect(countDevHistory(t.db)).toBe(DEV_HISTORY_MAX)
    const history = listDevHistory(t.db)
    expect(history[0].updatedAt).toBe(10_000 + extra - 1)
    expect(history[DEV_HISTORY_MAX - 1].updatedAt).toBe(10_000 + extra - DEV_HISTORY_MAX)
    expect(getDev(t.db).dev?.subtitle).toBe(`Versión ${extra - 1}`)
  })

  it('si lo guardado no cumple el formato, responde dev: null y avisa una sola vez en el log', () => {
    const errors: string[] = []
    const log: Logger = { info: () => {}, warn: () => {}, error: (msg) => errors.push(msg) }
    t.db.prepare('UPDATE dev_plan SET json = ? WHERE id = 1').run(JSON.stringify({ version: 1, title: 'viejo' }))
    expect(getDev(t.db, log)).toEqual({ dev: null, updatedAt: null, updatedBy: null })
    expect(getDev(t.db, log)).toEqual({ dev: null, updatedAt: null, updatedBy: null })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('timeline de desarrollo')
    expect(errors[0]).toContain('no cumple el formato')
    // El plan de implementación no se ve afectado.
    expect(readStoredPlan(t.db)).not.toBeNull()

    const dev = realDev()
    saveDev(t.db, dev, 'ezequiel', 99_999)
    expect(getDev(t.db, log)).toEqual({ dev, updatedAt: 99_999, updatedBy: 'ezequiel' })
  })

  it('brokenImplRefs lista las "impl" que un plan nuevo ya no tiene', () => {
    const dev = realDev()
    const plan = realPlan()
    expect(brokenImplRefs(dev, plan)).toEqual([])
    const target = dev.features.find((f) => f.impl.length > 0)!
    const gone = target.impl[0]
    const smaller = { ...plan, items: plan.items.filter((i) => i.id !== gone) }
    const broken = brokenImplRefs(dev, smaller)
    expect(broken.length).toBeGreaterThan(0)
    expect(broken).toContainEqual({ feature: target.id, impl: gone })
    expect(broken.every((b) => b.impl === gone)).toBe(true)
  })
})
