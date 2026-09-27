import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { daysBetween, itemDone, planDoc, planProblems, progressOf, todayAR, type PlanDoc, type PlanItem } from './plan'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function item(over: Partial<PlanItem> = {}): PlanItem {
  return {
    id: 'tarea-a',
    title: 'Tarea',
    detail: 'Detalle',
    phase: 'fase-0',
    lane: 'erp',
    start: '2026-10-01',
    end: '2026-10-10',
    status: 'pendiente',
    owner: 'sebigus',
    priority: 'importante',
    ...over,
  }
}

/** Plan mínimo válido (no depende del contenido de plan/plan.json). */
function basePlan(): PlanDoc {
  return {
    version: 1,
    updatedAt: '2026-09-26T17:00:00-03:00',
    title: 'Plan de prueba',
    subtitle: 'Subtítulo',
    goal: { label: 'Arranque', date: '2026-11-09', detail: 'Detalle' },
    focus: { start: '2026-09-21', end: '2026-11-29' },
    phases: [
      { id: 'fase-0', short: 'Fase 0', name: 'Arranque', start: '2026-09-22', end: '2026-10-04', accent: 'sky', objective: 'Objetivo' },
      { id: 'fase-1', short: 'Fase 1', name: 'Núcleo', start: '2026-10-05', end: '2026-11-08', accent: 'violet', objective: 'Objetivo' },
    ],
    lanes: [{ id: 'erp', label: 'ERP', accent: 'sky' }],
    items: [item({ id: 'tarea-a' }), item({ id: 'tarea-b', phase: 'fase-1', start: '2026-10-05', end: '2026-10-14' })],
    milestones: [{ id: 'arranque', title: 'Arranque', date: '2026-11-09', kind: 'arranque', status: 'pendiente' }],
    asks: [{ id: 'accesos', title: 'Accesos', detail: 'Detalle', who: 'brian', status: 'pendiente', blocks: ['tarea-a'] }],
    decisions: [],
    risks: [],
    facts: [],
    pains: [{ title: 'Dolor', detail: 'Detalle', solvedBy: ['tarea-b'] }],
    log: [],
  }
}

describe('plan/plan.json', () => {
  it('cumple el formato (planDoc) y no tiene problemas de consistencia', () => {
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'plan', 'plan.json'), 'utf8'))
    const parsed = planDoc.safeParse(raw)
    if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'))
    expect(planProblems(parsed.data)).toEqual([])
    expect(parsed.data.items.length).toBeGreaterThan(0)
  })
})

describe('planProblems', () => {
  it('un plan correcto no tiene problemas', () => {
    const p = basePlan()
    expect(planDoc.safeParse(p).success).toBe(true)
    expect(planProblems(p)).toEqual([])
  })

  it('detecta ids repetidos', () => {
    const p = basePlan()
    p.items.push(item({ id: 'tarea-a' }))
    p.phases.push({ ...p.phases[0] })
    p.asks.push({ ...p.asks[0] })
    const problems = planProblems(p)
    expect(problems).toContain('id repetido en tareas: tarea-a')
    expect(problems).toContain('id repetido en fases: fase-0')
    expect(problems).toContain('id repetido en pedidos: accesos')
  })

  it('detecta referencias rotas (fase, fila, pedidos y dolores)', () => {
    const p = basePlan()
    p.items[0] = item({ id: 'tarea-a', phase: 'fase-9', lane: 'wms' })
    p.asks[0].blocks = ['fantasma']
    p.pains[0].solvedBy = ['otra-fantasma']
    const problems = planProblems(p)
    expect(problems).toContain('tarea tarea-a: fase inexistente "fase-9"')
    expect(problems).toContain('tarea tarea-a: fila inexistente "wms"')
    expect(problems).toContain('pedido accesos: bloquea una tarea inexistente "fantasma"')
    expect(problems.some((x) => x.includes('otra-fantasma'))).toBe(true)
  })

  it('detecta fechas al revés y progress fuera de en_curso', () => {
    const p = basePlan()
    p.focus = { start: '2026-12-01', end: '2026-11-01' }
    p.phases[1].end = '2026-10-01'
    p.items[0] = item({ id: 'tarea-a', start: '2026-10-10', end: '2026-10-01', progress: 30 })
    const problems = planProblems(p)
    expect(problems.some((x) => x.startsWith('foco:'))).toBe(true)
    expect(problems.some((x) => x.startsWith('fase fase-1:'))).toBe(true)
    expect(problems.some((x) => x.startsWith('tarea tarea-a: empieza'))).toBe(true)
    expect(problems).toContain('tarea tarea-a: progress solo va con status en_curso')
  })

  it('el schema rechaza fechas mal escritas e ids con mayúsculas', () => {
    const p = basePlan() as unknown as { items: Record<string, unknown>[] }
    p.items[0].start = '1/10/2026'
    p.items[1].id = 'Tarea B'
    const parsed = planDoc.safeParse(p)
    expect(parsed.success).toBe(false)
    const paths = parsed.success ? [] : parsed.error.issues.map((i) => i.path.join('.'))
    expect(paths).toContain('items.0.start')
    expect(paths).toContain('items.1.id')
  })
})

describe('cálculos del plan', () => {
  it('daysBetween cuenta días calendario (b - a), cruzando meses y años', () => {
    expect(daysBetween('2026-09-26', '2026-09-26')).toBe(0)
    expect(daysBetween('2026-09-26', '2026-11-09')).toBe(44)
    expect(daysBetween('2026-11-09', '2026-09-26')).toBe(-44)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2)
  })

  it('todayAR usa el día de Argentina (UTC-3), no el UTC', () => {
    expect(todayAR(new Date('2026-09-27T02:30:00Z'))).toBe('2026-09-26')
    expect(todayAR(new Date('2026-09-27T03:30:00Z'))).toBe('2026-09-27')
    expect(todayAR()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('itemDone: hecho 1, en curso según progress (50 si falta), resto 0', () => {
    expect(itemDone(item({ status: 'hecho' }))).toBe(1)
    expect(itemDone(item({ status: 'en_curso', progress: 30 }))).toBe(0.3)
    expect(itemDone(item({ status: 'en_curso' }))).toBe(0.5)
    expect(itemDone(item({ status: 'pendiente' }))).toBe(0)
    expect(itemDone(item({ status: 'bloqueado' }))).toBe(0)
  })

  it('progressOf pondera por duración en días', () => {
    expect(progressOf([])).toBe(0)
    // 10 días hecha + 10 días pendiente = 50 %
    const a = item({ id: 'a', start: '2026-10-01', end: '2026-10-10', status: 'hecho' })
    const b = item({ id: 'b', start: '2026-10-11', end: '2026-10-20', status: 'pendiente' })
    expect(progressOf([a, b])).toBe(50)
    // 1 día hecha + 9 días pendiente = 10 %
    const c = item({ id: 'c', start: '2026-10-01', end: '2026-10-01', status: 'hecho' })
    const d = item({ id: 'd', start: '2026-10-02', end: '2026-10-10', status: 'pendiente' })
    expect(progressOf([c, d])).toBe(10)
    // En curso al 40 % sola = 40 %
    expect(progressOf([item({ status: 'en_curso', progress: 40 })])).toBe(40)
    expect(progressOf([a])).toBe(100)
  })
})
