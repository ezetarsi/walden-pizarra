import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { burnUp, devDayNumber, devDoc, devProblems, devProgress, devWarnings, featureDone, sprintName, sprintShort, type DevDoc, type DevFeature, type DevTask } from './dev'
import { planDoc, planProblems, type PlanDoc } from './plan'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'plan', file), 'utf8'))
}

function task(over: Partial<DevTask> = {}): DevTask {
  return { title: 'Paso', done: false, ...over }
}

function feature(over: Partial<DevFeature> = {}): DevFeature {
  return {
    id: 'f-a',
    title: 'Feature',
    summary: 'Qué hace',
    module: 'ml',
    sprint: 's1',
    start: '2026-09-28',
    end: '2026-09-30',
    status: 'pendiente',
    estimateDays: 2,
    dependsOn: [],
    needs: [],
    impl: [],
    tasks: [],
    ...over,
  }
}

/** Timeline mínimo válido (no depende del contenido de plan/desarrollo.json). */
function baseDev(): DevDoc {
  return {
    version: 1,
    updatedAt: '2026-09-26T21:30:00-03:00',
    title: 'Timeline de prueba',
    subtitle: 'Subtítulo',
    start: '2026-09-22',
    target: { label: 'Arranque', date: '2026-11-09' },
    focus: { start: '2026-09-21', end: '2026-10-11' },
    modules: [
      { id: 'ml', label: 'Mercado Libre', accent: 'amber' },
      { id: 'stock', label: 'Stock', accent: 'sky' },
    ],
    sprints: [
      { id: 's0', n: 0, title: 'Semana 0', start: '2026-09-21', end: '2026-09-27', goal: 'Arrancar' },
      { id: 's1', n: 1, title: 'Semana 1', start: '2026-09-28', end: '2026-10-04', goal: 'Conectar' },
    ],
    features: [
      feature({ id: 'f-a', sprint: 's0', start: '2026-09-22', end: '2026-09-23', status: 'hecho', doneOn: '2026-09-23', impl: ['tarea-a'] }),
      feature({ id: 'f-b', module: 'stock', dependsOn: ['f-a'], impl: ['tarea-b'] }),
    ],
    days: [{ date: '2026-09-22', done: ['Algo'], next: [], blockers: [] }],
    decisions: [],
  }
}

/** Plan de implementación mínimo con las tareas a las que apunta baseDev(). */
function basePlan(): PlanDoc {
  const item = (id: string) => ({
    id,
    title: 'Tarea',
    detail: 'Detalle',
    phase: 'fase-0',
    lane: 'erp',
    start: '2026-10-01',
    end: '2026-10-10',
    status: 'pendiente' as const,
    owner: 'sebigus' as const,
    priority: 'importante' as const,
  })
  return planDoc.parse({
    version: 1,
    updatedAt: '2026-09-26T17:00:00-03:00',
    title: 'Plan de prueba',
    subtitle: 'Subtítulo',
    goal: { label: 'Arranque', date: '2026-11-09', detail: 'Detalle' },
    focus: { start: '2026-09-21', end: '2026-11-29' },
    phases: [{ id: 'fase-0', short: 'Fase 0', name: 'Arranque', start: '2026-09-22', end: '2026-11-08', accent: 'sky', objective: 'Objetivo' }],
    lanes: [{ id: 'erp', label: 'ERP', accent: 'sky' }],
    items: [item('tarea-a'), item('tarea-b')],
    milestones: [],
    asks: [],
    decisions: [],
    risks: [],
    facts: [],
    pains: [],
    log: [],
  })
}

describe('plan/desarrollo.json', () => {
  it('cumple el formato (devDoc) y no tiene problemas, ni siquiera contra plan/plan.json', () => {
    const parsed = devDoc.safeParse(readJson('desarrollo.json'))
    if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'))
    const plan = planDoc.parse(readJson('plan.json'))
    expect(planProblems(plan)).toEqual([])
    expect(devProblems(parsed.data, plan)).toEqual([])
    expect(parsed.data.features.length).toBeGreaterThan(0)
    // Cada feature apunta a algo del plan de implementación que hace posible.
    expect(parsed.data.features.some((f) => f.impl.length > 0)).toBe(true)
  })
})

describe('devProblems', () => {
  it('un timeline correcto no tiene problemas (con y sin plan)', () => {
    const d = baseDev()
    expect(devDoc.safeParse(d).success).toBe(true)
    expect(devProblems(d)).toEqual([])
    expect(devProblems(d, basePlan())).toEqual([])
    expect(devProblems(d, null)).toEqual([])
  })

  it('detecta módulo, semana y dependencia inexistentes', () => {
    const d = baseDev()
    d.features[1] = feature({ id: 'f-b', module: 'wms', sprint: 's9', dependsOn: ['f-fantasma'] })
    const problems = devProblems(d)
    expect(problems).toContain('feature f-b: módulo inexistente "wms"')
    expect(problems).toContain('feature f-b: semana inexistente "s9"')
    expect(problems).toContain('feature f-b: depende de una feature inexistente "f-fantasma"')
  })

  it('las "impl" se revisan solo si se pasa el plan de implementación', () => {
    const d = baseDev()
    d.features[1].impl = ['tarea-b', 'tarea-fantasma']
    expect(devProblems(d)).toEqual([])
    expect(devProblems(d, basePlan())).toEqual(['feature f-b: tarea de implementación inexistente "tarea-fantasma"'])
  })

  it('detecta dependencias en círculo (una sola vez por ciclo)', () => {
    const d = baseDev()
    d.features.push(feature({ id: 'f-c', dependsOn: ['f-d'] }), feature({ id: 'f-d', dependsOn: ['f-e'] }), feature({ id: 'f-e', dependsOn: ['f-c'] }))
    const problems = devProblems(d)
    expect(problems).toEqual(['dependencias en círculo: f-c → f-d → f-e → f-c'])
  })

  it('detecta una feature que depende de sí misma', () => {
    const d = baseDev()
    d.features.push(feature({ id: 'f-x', dependsOn: ['f-x'] }))
    expect(devProblems(d)).toContain('feature f-x: depende de sí misma')
  })

  it('una feature hecha no puede tener tareas sin tildar', () => {
    const d = baseDev()
    d.features[0].tasks = [task({ done: true, doneOn: '2026-09-22' }), task({ title: 'Falta esto' })]
    expect(devProblems(d)).toContain('feature f-a: está hecha pero tiene tareas sin tildar')
  })

  it('detecta ids repetidos, fechas al revés y estados incoherentes', () => {
    const d = baseDev()
    d.modules.push({ ...d.modules[0] })
    d.sprints.push({ ...d.sprints[0] })
    d.features.push(feature({ id: 'f-a' }))
    d.days.push({ ...d.days[0] })
    d.focus = { start: '2026-10-11', end: '2026-09-21' }
    d.sprints[1] = { ...d.sprints[1], end: '2026-09-01' }
    d.features[1] = feature({ id: 'f-b', start: '2026-10-05', end: '2026-10-01', progress: 40, doneOn: '2026-10-01', tasks: [task({ doneOn: '2026-10-01' })] })
    const problems = devProblems(d)
    expect(problems).toContain('id repetido en módulos: ml')
    expect(problems).toContain('id repetido en semanas: s0')
    expect(problems).toContain('id repetido en features: f-a')
    expect(problems).toContain('id repetido en días: 2026-09-22')
    expect(problems.some((p) => p.startsWith('foco:'))).toBe(true)
    expect(problems.some((p) => p.startsWith('semana s1:'))).toBe(true)
    expect(problems.some((p) => p.startsWith('feature f-b: empieza'))).toBe(true)
    expect(problems).toContain('feature f-b: progress solo va con status en_curso')
    expect(problems).toContain('feature f-b: tiene doneOn pero no está hecha')
    expect(problems).toContain('feature f-b: la tarea "Paso" tiene doneOn pero no está tildada')
  })

  it('el schema rechaza fechas mal escritas, ids con mayúsculas y partes diarios vacíos', () => {
    const d = baseDev() as unknown as { features: Record<string, unknown>[]; days: Record<string, unknown>[] }
    d.features[0].start = '22/09/2026'
    d.features[1].id = 'Feature B'
    d.days[0].done = []
    const parsed = devDoc.safeParse(d)
    expect(parsed.success).toBe(false)
    const paths = parsed.success ? [] : parsed.error.issues.map((i) => i.path.join('.'))
    expect(paths).toContain('features.0.start')
    expect(paths).toContain('features.1.id')
    expect(paths).toContain('days.0.done')
  })
})

describe('cálculos del timeline', () => {
  it('featureDone: hecha 1, en curso según tareas (o progress, 50 si falta), pendiente según lo tildado', () => {
    expect(featureDone(feature({ status: 'hecho' }))).toBe(1)
    expect(featureDone(feature({ status: 'en_curso', tasks: [task({ done: true }), task(), task(), task({ done: true })] }))).toBe(0.5)
    expect(featureDone(feature({ status: 'en_curso', progress: 30 }))).toBe(0.3)
    expect(featureDone(feature({ status: 'en_curso' }))).toBe(0.5)
    expect(featureDone(feature({ status: 'pendiente' }))).toBe(0)
    expect(featureDone(feature({ status: 'pendiente', tasks: [task({ done: true }), task(), task(), task()] }))).toBe(0.25)
    expect(featureDone(feature({ status: 'bloqueado' }))).toBe(0)
  })

  it('devProgress pondera por estimación', () => {
    expect(devProgress([])).toBe(0)
    const a = feature({ id: 'a', status: 'hecho', estimateDays: 1 })
    const b = feature({ id: 'b', status: 'pendiente', estimateDays: 3 })
    expect(devProgress([a, b])).toBe(25)
    const c = feature({ id: 'c', status: 'en_curso', estimateDays: 2, tasks: [task({ done: true }), task()] })
    // 1 + 2·0,5 = 2 de 6 días → 33 %
    expect(devProgress([a, b, c])).toBe(33)
    expect(devProgress([a])).toBe(100)
  })

  it('devDayNumber: el primer día es el 1', () => {
    const d = baseDev()
    expect(devDayNumber(d, '2026-09-22')).toBe(1)
    expect(devDayNumber(d, '2026-09-26')).toBe(5)
    expect(devDayNumber(d, '2026-10-01')).toBe(10)
    expect(devDayNumber(d, '2026-09-21')).toBe(0)
  })

  it('burnUp acumula lo planificado por fecha de fin y lo hecho por doneOn (o fin)', () => {
    const d = baseDev()
    d.features = [
      feature({ id: 'a', end: '2026-09-23', status: 'hecho', doneOn: '2026-09-24', estimateDays: 2 }),
      feature({ id: 'b', end: '2026-09-25', status: 'hecho', estimateDays: 1 }),
      feature({ id: 'c', end: '2026-09-30', status: 'en_curso', estimateDays: 3 }),
    ]
    expect(burnUp(d)).toEqual([
      { date: '2026-09-23', planned: 2, done: 0 },
      { date: '2026-09-24', planned: 2, done: 2 },
      { date: '2026-09-25', planned: 3, done: 3 },
      { date: '2026-09-30', planned: 6, done: 3 },
    ])
    d.features = []
    expect(burnUp(d)).toEqual([])
  })
})

describe('advertencias y nombres de semanas', () => {
  const real = devDoc.parse(readJson('desarrollo.json'))

  it('el timeline real no tiene advertencias', () => {
    expect(devWarnings(real)).toEqual([])
  })

  it('avisa dependencias que se pisan, fechas fuera de la semana y tareas en fin de semana', () => {
    const doc = structuredClone(real)
    const a = doc.features.find((f) => f.id === 'd-articulos')!
    const shell = doc.features.find((f) => f.id === 'd-shell')!
    shell.end = '2026-10-02' // que d-shell termine después de que arranque d-articulos
    a.start = '2026-09-28'
    a.tasks.push({ title: 'Algo pendiente', date: '2026-10-10', done: false }) // sábado y fuera de la feature
    const w = devWarnings(doc)
    expect(w.some((x) => x.startsWith('d-articulos empieza el 2026-09-28 pero d-shell'))).toBe(true)
    expect(w.some((x) => x.includes('empieza fuera de su semana'))).toBe(true)
    expect(w.some((x) => x.includes('cae fuera de la feature'))).toBe(true)
    expect(w.some((x) => x.includes('cae en fin de semana'))).toBe(true)
  })

  it('las tareas del domingo del corte y las ya hechas no avisan', () => {
    const doc = structuredClone(real)
    const w = devWarnings(doc)
    expect(w.some((x) => x.includes('Corte real'))).toBe(false)
  })

  it('nombra las semanas simples y las de varias semanas', () => {
    const s = (n: number, start: string, end: string) => ({ id: 's', n, title: 't', start, end, goal: 'g' })
    expect(sprintName(s(3, '2026-10-12', '2026-10-18'))).toBe('Semana 3')
    expect(sprintName(s(7, '2026-11-09', '2026-11-22'))).toBe('Semanas 7–8')
    expect(sprintShort(s(9, '2026-11-23', '2027-01-10'))).toBe('S9–15')
  })
})
