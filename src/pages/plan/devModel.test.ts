/**
 * Cálculos del timeline de desarrollo: semana en foco, "hoy", agenda, rangos, barras y burn-up.
 */
import { describe, expect, it } from 'vitest'
import { devDoc, type DevDoc } from '../../../shared/dev'
import raw from '../../../plan/desarrollo.json'
import { rangeDays } from './ganttLayout'
import {
  agendaDays,
  agendaFocus,
  burnSeries,
  dayColumns,
  dayLabel,
  devRange,
  estimateLabel,
  featuresForImpl,
  featureWhen,
  isWeekend,
  launchFeatures,
  layoutDevLanes,
  layoutSprints,
  niceTicks,
  overdueTasks,
  sprintFocus,
  tasksOn,
} from './devModel'
import { weekdayMon0 } from './model'

/** Documento chico y controlado (lun 21 sep → dom 11 oct 2026). */
const doc: DevDoc = devDoc.parse({
  version: 1,
  updatedAt: '2026-09-26T21:30:00-03:00',
  title: 'Dev',
  subtitle: 'Prueba',
  start: '2026-09-22',
  target: { label: 'Arranque', date: '2026-10-09' },
  focus: { start: '2026-09-21', end: '2026-10-04' },
  modules: [
    { id: 'ml', label: 'Mercado Libre', accent: 'yellow' },
    { id: 'stock', label: 'Stock', accent: 'cyan' },
    { id: 'vacio', label: 'Sin nada', accent: 'slate' },
  ],
  sprints: [
    { id: 's0', n: 0, title: 'Cero', start: '2026-09-21', end: '2026-09-27', goal: 'G0' },
    { id: 's1', n: 1, title: 'Uno', start: '2026-09-28', end: '2026-10-04', goal: 'G1' },
    { id: 's2', n: 2, title: 'Dos', start: '2026-10-05', end: '2026-10-11', goal: 'G2' },
  ],
  features: [
    {
      id: 'a', title: 'A', summary: 'a', module: 'ml', sprint: 's0', start: '2026-09-22', end: '2026-09-24', status: 'hecho',
      estimateDays: 2, doneOn: '2026-09-24',
      tasks: [
        { title: 'a1', date: '2026-09-22', done: true },
        { title: 'a2', date: '2026-09-22', done: true },
        { title: 'a3', date: '2026-09-24', done: true },
      ],
      impl: ['x'],
    },
    {
      id: 'b', title: 'B', summary: 'b', module: 'ml', sprint: 's1', start: '2026-09-23', end: '2026-09-29', status: 'en_curso',
      estimateDays: 3, dependsOn: ['a'],
      tasks: [
        { title: 'b1', date: '2026-09-25', done: true },
        { title: 'b2', date: '2026-09-28', done: false },
      ],
      impl: ['x', 'y'],
    },
    {
      id: 'c', title: 'C', summary: 'c', module: 'stock', sprint: 's2', start: '2026-10-05', end: '2026-10-09', status: 'pendiente',
      estimateDays: 1,
      tasks: [{ title: 'c1', date: '2026-10-06', done: false }],
    },
    {
      id: 'd', title: 'D', summary: 'd', module: 'stock', sprint: 's2', start: '2026-10-20', end: '2026-10-30', status: 'pendiente',
      estimateDays: 4,
    },
  ],
  days: [
    { date: '2026-09-22', done: ['x'] },
    { date: '2026-09-25', done: ['y'], blockers: ['z'] },
  ],
  decisions: [],
})

describe('básicos', () => {
  it('fin de semana, día N y estimación en palabras', () => {
    expect(isWeekend('2026-09-26')).toBe(true)
    expect(isWeekend('2026-09-28')).toBe(false)
    expect(dayLabel(doc, '2026-09-22')).toBe('Día 1')
    expect(dayLabel(doc, '2026-09-26')).toBe('Día 5')
    expect(dayLabel(doc, '2026-09-21')).toBe('Mañana arrancamos')
    expect(dayLabel(doc, '2026-09-19')).toBe('Faltan 3 días')
    expect(estimateLabel(0.5)).toBe('medio día de trabajo')
    expect(estimateLabel(1)).toBe('1 día de trabajo')
    expect(estimateLabel(1.5)).toBe('1,5 días de trabajo')
    expect(estimateLabel(3)).toBe('3 días de trabajo')
  })

  it('features para el arranque y por tarea de implementación', () => {
    expect(launchFeatures(doc).map((f) => f.id)).toEqual(['a', 'b', 'c'])
    expect(featuresForImpl(doc, 'x').map((f) => f.id)).toEqual(['a', 'b'])
    expect(featuresForImpl(doc, 'nada')).toEqual([])
  })

  it('estado en palabras, con atrasos', () => {
    expect(featureWhen(doc.features[1], '2026-10-01')).toBe('Atrasada 2 días')
    expect(featureWhen(doc.features[2], '2026-10-01')).toBe('Empieza en 4 días')
    expect(featureWhen(doc.features[1], '2026-09-29')).toBe('Termina hoy')
  })
})

describe('semana en foco', () => {
  it('de lunes a viernes, la actual; el fin de semana, la que arranca el lunes', () => {
    expect(sprintFocus(doc, '2026-09-24')).toMatchObject({ kind: 'current', sprint: { id: 's0' }, closing: null })
    expect(sprintFocus(doc, '2026-09-26')).toMatchObject({ kind: 'next', sprint: { id: 's1' }, closing: { id: 's0' } })
    expect(sprintFocus(doc, '2026-09-27')).toMatchObject({ kind: 'next', sprint: { id: 's1' } })
    expect(sprintFocus(doc, '2026-09-10')).toMatchObject({ kind: 'upcoming', sprint: { id: 's0' } })
    // Último fin de semana: no hay próxima, queda la actual.
    expect(sprintFocus(doc, '2026-10-10')).toMatchObject({ kind: 'current', sprint: { id: 's2' } })
    expect(sprintFocus(doc, '2026-12-01')).toMatchObject({ kind: 'past', sprint: { id: 's2' } })
  })
})

describe('hoy', () => {
  it('agrupa las tareas del día por feature', () => {
    const t = tasksOn(doc, '2026-09-22')
    expect(t.groups.map((g) => g.feature.id)).toEqual(['a'])
    expect(t).toMatchObject({ total: 2, done: 2 })
  })

  it('día hábil con tareas: hoy', () => {
    expect(agendaFocus(doc, '2026-09-25')).toMatchObject({ kind: 'today', reason: null, day: { date: '2026-09-25', total: 1 } })
  })

  it('fin de semana o día sin tareas: el próximo día hábil con tareas', () => {
    expect(agendaFocus(doc, '2026-09-26')).toMatchObject({ kind: 'next', reason: 'weekend', day: { date: '2026-09-28' } })
    expect(agendaFocus(doc, '2026-09-23')).toMatchObject({ kind: 'next', reason: 'empty', day: { date: '2026-09-24' } })
    // Después de la última tarea no hay "próximo": queda hoy, vacío.
    expect(agendaFocus(doc, '2026-10-07')).toMatchObject({ kind: 'today', reason: 'empty', day: { total: 0 } })
  })

  it('tareas atrasadas: con fecha anterior a hoy y sin tildar', () => {
    expect(overdueTasks(doc, '2026-09-28')).toEqual([])
    const late = overdueTasks(doc, '2026-10-07')
    expect(late.map((g) => [g.feature.id, g.tasks.map((t) => t.title)])).toEqual([
      ['b', ['b2']],
      ['c', ['c1']],
    ])
  })
})

describe('agenda por día (celular)', () => {
  it('saltea los fines de semana vacíos y no repite las features que ya tienen tareas', () => {
    const days = agendaDays(doc, '2026-09-26', 5)
    expect(days.map((d) => d.date)).toEqual(['2026-09-28', '2026-09-29', '2026-09-30'])
    const mon = days[0]
    expect(mon.groups.map((g) => g.feature.id)).toEqual(['b'])
    expect(mon.running.map((f) => f.id)).toEqual([])
    const tue = days[1]
    expect(tue.ends.map((f) => f.id)).toEqual(['b'])
    const d22 = agendaDays(doc, '2026-09-22', 1)[0]
    expect(d22.groups.map((g) => g.feature.id)).toEqual(['a'])
    expect(d22.starts).toEqual([]) // 'a' arranca ese día pero ya aparece con sus tareas
  })
})

describe('rangos del timeline', () => {
  it('siempre semanas completas (lunes a domingo)', () => {
    for (const zoom of ['focus', 'launch', 'all'] as const) {
      for (const today of ['2026-09-26', '2026-10-14']) {
        const r = devRange(doc, zoom, today)
        expect(weekdayMon0(r.start)).toBe(0)
        expect(weekdayMon0(r.end)).toBe(6)
        expect(rangeDays(r) % 7).toBe(0)
      }
    }
  })

  it('el foco del documento, o alrededor de hoy si hoy quedó afuera', () => {
    expect(devRange(doc, 'focus', '2026-09-26')).toEqual({ start: '2026-09-21', end: '2026-10-04' })
    const r = devRange(doc, 'focus', '2026-10-14')
    expect(r.start <= '2026-10-14' && '2026-10-14' <= r.end).toBe(true)
    expect(r).toEqual({ start: '2026-10-05', end: '2026-10-25' })
  })

  it('hasta el arranque (+1 semana) y todo', () => {
    expect(devRange(doc, 'launch', '2026-09-26')).toEqual({ start: '2026-09-21', end: '2026-10-18' })
    expect(devRange(doc, 'all', '2026-09-26')).toEqual({ start: '2026-09-21', end: '2026-11-01' })
  })
})

describe('geometría del timeline', () => {
  const r = { start: '2026-09-21', end: '2026-10-11' }
  const measure = (t: string) => t.length * 7

  it('columnas por día con fin de semana e inicial', () => {
    const cols = dayColumns(r, 10)
    expect(cols).toHaveLength(21)
    expect(cols[0]).toMatchObject({ date: '2026-09-21', left: 0, initial: 'L', weekend: false, day: 21 })
    expect(cols[5]).toMatchObject({ initial: 'S', weekend: true })
    expect(cols[10]).toMatchObject({ date: '2026-10-01', monthStart: true })
  })

  it('semanas recortadas al rango', () => {
    const segs = layoutSprints(doc, { start: '2026-09-28', end: '2026-10-11' }, 10)
    expect(segs.map((s) => [s.sprint.id, s.left, s.width])).toEqual([
      ['s1', 0, 70],
      ['s2', 70, 70],
    ])
  })

  it('barras por módulo, sin módulos vacíos, con puntos por tarea', () => {
    const lanes = layoutDevLanes(doc, r, 20, measure)
    expect(lanes.map((l) => l.module.id)).toEqual(['ml', 'stock'])
    const ml = lanes[0]
    expect(ml).toMatchObject({ done: 1, total: 2 })
    // 'a' (22→24) y 'b' (23→29) se pisan: van en sub-filas distintas.
    expect(ml.rows).toBe(2)
    const [a, b] = ml.bars
    expect(a.row).not.toBe(b.row)
    expect(a).toMatchObject({ left: 20, width: 60 })
    // Dos tareas el 22 (centradas en la columna) y una el 24.
    expect(a.dots).toHaveLength(3)
    const [d1, d2, d3] = a.dots
    expect((d1.x + d2.x) / 2).toBeCloseTo(10) // centro del primer día de la barra
    expect(d3.x).toBeCloseTo(50)
    expect(a.dots.every((d) => d.done)).toBe(true)
    // 'd' (20→30 oct) queda fuera del rango.
    expect(lanes[1].bars.map((x) => x.feature.id)).toEqual(['c'])
  })

  it('recorta las barras al rango y lo marca', () => {
    const lanes = layoutDevLanes(doc, { start: '2026-09-28', end: '2026-10-04' }, 20, measure)
    const b = lanes[0].bars.find((x) => x.feature.id === 'b')!
    expect(b).toMatchObject({ left: 0, width: 40, clippedStart: true, clippedEnd: false })
    expect(b.dots.map((d) => d.done)).toEqual([false]) // la del 25 quedó afuera
  })
})

describe('burn-up', () => {
  it('planificado completo, terminado solo hasta hoy', () => {
    const s = burnSeries(doc, '2026-09-26')
    expect(s.start).toBe('2026-09-22')
    expect(s.end).toBe('2026-10-30')
    expect(s.total).toBe(10)
    expect(s.planned[0]).toEqual({ date: '2026-09-22', value: 0 })
    expect(s.planned[s.planned.length - 1]).toEqual({ date: '2026-10-30', value: 10 })
    expect(s.done[s.done.length - 1]).toEqual({ date: '2026-09-26', value: 2 })
    expect(s.done.every((p) => p.date <= '2026-09-26')).toBe(true)
    expect(s).toMatchObject({ plannedNow: 2, doneNow: 2, plannedAtTarget: 6 })
  })

  it('antes de empezar, el terminado queda en cero en el primer día', () => {
    const s = burnSeries(doc, '2026-09-01')
    expect(s.done).toEqual([{ date: '2026-09-22', value: 0 }])
  })

  it('pasos lindos para el eje', () => {
    expect(niceTicks(96.5, 3)).toEqual([0, 50, 100])
    expect(niceTicks(10, 4)).toEqual([0, 5, 10])
    expect(niceTicks(0)).toEqual([0])
  })
})

describe('plan/desarrollo.json', () => {
  it('se puede armar el timeline completo sin errores', () => {
    const real = devDoc.parse(raw)
    for (const zoom of ['focus', 'launch', 'all'] as const) {
      const r = devRange(real, zoom, '2026-09-26')
      const lanes = layoutDevLanes(real, r, 24)
      for (const l of lanes) for (const b of l.bars) expect(b.width).toBeGreaterThan(0)
    }
    expect(burnSeries(real, '2026-09-26').total).toBeGreaterThan(0)
  })
})
