/**
 * Cálculos del plan: fechas sin corrimientos de zona horaria, textos y armado del timeline.
 */
import { describe, expect, it } from 'vitest'
import { planDoc, type PlanDoc } from '../../../shared/plan'
import raw from '../../../plan/plan.json'
import { layoutLanes, layoutMarkers, layoutMonths, layoutWeeks, rangeDays, weekRange } from './ganttLayout'
import {
  addDays,
  countdownText,
  countdownTo,
  currentPhase,
  durationLabel,
  fmtDay,
  fmtMonth,
  freezeRanges,
  fullRange,
  launchItems,
  mondayOf,
  nextMilestone,
  rangeLabel,
  relDays,
  sortAsks,
  stackRows,
  sundayOf,
  thisWeekItems,
  focusWeek,
} from './model'

const plan: PlanDoc = planDoc.parse(raw)

describe('fechas', () => {
  it('formatea el día calendario sin correrse por la zona horaria', () => {
    expect(fmtDay('2026-11-09')).toBe('lun 9 nov')
    expect(fmtDay('2026-11-09', { weekday: false })).toBe('9 nov')
    expect(fmtDay('2027-01-22', { refYear: '2026' })).toBe('vie 22 ene 2027')
    expect(fmtDay('2026-10-05', { refYear: '2026' })).toBe('lun 5 oct')
    expect(fmtMonth('2026-11-01')).toBe('noviembre')
  })

  it('semanas de lunes a domingo', () => {
    expect(mondayOf('2026-09-26')).toBe('2026-09-21')
    expect(sundayOf('2026-09-26')).toBe('2026-09-27')
    expect(mondayOf('2026-09-21')).toBe('2026-09-21')
    expect(mondayOf('2026-09-27')).toBe('2026-09-21')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('duraciones y rangos en palabras', () => {
    expect(durationLabel('2026-09-26', '2026-09-26')).toBe('1 día')
    expect(durationLabel('2026-10-12', '2026-10-16')).toBe('5 días')
    expect(durationLabel('2026-10-05', '2026-10-11')).toBe('1 semana')
    expect(durationLabel('2026-10-12', '2026-10-25')).toBe('2 semanas')
    expect(durationLabel('2026-12-01', '2027-01-22')).toBe('~8 semanas')
    expect(rangeLabel('2026-10-12', '2026-10-25')).toBe('lun 12 oct → dom 25 oct · 2 semanas')
    expect(rangeLabel('2026-09-26', '2026-09-26')).toMatch(/^sáb 26 sept? · 1 día$/)
  })

  it('relativos y contador', () => {
    expect(relDays(0)).toBe('hoy')
    expect(relDays(1)).toBe('mañana')
    expect(relDays(-1)).toBe('ayer')
    expect(relDays(5)).toBe('en 5 días')
    expect(relDays(-3)).toBe('hace 3 días')
    expect(countdownText(countdownTo('2026-11-09', '2026-09-26'))).toBe('Faltan 44 días para el arranque')
    expect(countdownText(countdownTo('2026-11-09', '2026-11-08'))).toBe('Falta 1 día para el arranque')
    expect(countdownText(countdownTo('2026-11-09', '2026-11-09'))).toBe('¡Hoy es el arranque!')
    expect(countdownText(countdownTo('2026-11-09', '2026-11-12'))).toBe('Arrancamos hace 3 días')
  })
})

describe('derivados del plan', () => {
  it('el avance al arranque cuenta solo las fases que terminan antes del arranque', () => {
    const phases = new Set(launchItems(plan).map((i) => i.phase))
    expect([...phases].sort()).toEqual(['fase-0', 'fase-1', 'fase-pruebas'])
  })

  it('esta semana, próximo hito y fase actual', () => {
    // Jueves 24: la semana actual (21 al 27).
    const weekday = thisWeekItems(plan, '2026-09-24').map((i) => i.id)
    expect(weekday).toContain('f0-plan')
    expect(weekday).not.toContain('f0-datos') // arranca el lunes 28
    // Sábado 26: ya se muestra la semana que viene (28/9 al 4/10).
    expect(focusWeek('2026-09-26')).toEqual({ start: '2026-09-28', end: '2026-10-04', label: 'La semana que viene' })
    expect(focusWeek('2026-09-24').label).toBe('Esta semana')
    const weekend = thisWeekItems(plan, '2026-09-26').map((i) => i.id)
    expect(weekend).toContain('f0-datos')
    expect(weekend).not.toContain('f0-plan')
    expect(nextMilestone(plan)?.id).toBe('m-accesos')
    expect(currentPhase(plan, '2026-09-26')?.id).toBe('fase-0')
    expect(currentPhase(plan, '2026-11-25')?.id).toBe('fase-2') // hueco entre 1b y 2 → la próxima
    expect(currentPhase(plan, '2030-01-01')?.id).toBe('fase-temporada')
  })

  it('pedidos pendientes primero, por vencimiento', () => {
    const { pending, done } = sortAsks(plan.asks)
    expect(pending.length + done.length).toBe(plan.asks.length)
    const dues = pending.map((a) => a.due ?? '9999')
    expect([...dues].sort()).toEqual(dues)
  })

  it('congelamiento: del 26/11 al día anterior al fin', () => {
    expect(freezeRanges(plan)).toEqual([
      { start: '2026-11-26', end: '2027-01-10', startId: 'm-congelamiento', endId: 'm-descongelamiento' },
    ])
  })

  it('rango completo', () => {
    expect(fullRange(plan)).toEqual({ start: '2026-09-21', end: '2027-01-11' })
  })
})

describe('timeline', () => {
  it('apila intervalos sin solaparlos', () => {
    const { rows, count } = stackRows([
      { from: 0, to: 10 },
      { from: 5, to: 15 },
      { from: 10, to: 20 },
      { from: 16, to: 30 },
    ])
    expect(rows).toEqual([0, 1, 0, 1])
    expect(count).toBe(2)
  })

  it('las barras de una misma fila nunca se pisan (incluida la etiqueta de afuera)', () => {
    for (const dayW of [8, 14, 20]) {
      for (const r of [weekRange(plan.focus.start, plan.focus.end), weekRange(fullRange(plan).start, fullRange(plan).end)]) {
        const W = rangeDays(r) * dayW
        for (const lane of layoutLanes(plan, r, dayW)) {
          const byRow = new Map<number, Array<[number, number]>>()
          for (const b of lane.bars) {
            expect(b.left).toBeGreaterThanOrEqual(0)
            expect(b.left + b.width).toBeLessThanOrEqual(W + 0.001)
            const list = byRow.get(b.row) ?? []
            list.push([b.left, b.left + b.width])
            byRow.set(b.row, list)
          }
          for (const list of byRow.values()) {
            list.sort((a, b) => a[0] - b[0])
            for (let i = 1; i < list.length; i++) expect(list[i][0]).toBeGreaterThanOrEqual(list[i - 1][1])
          }
        }
      }
    }
  })

  it('en el foco no aparecen filas vacías y los hitos quedan dentro del rango', () => {
    const r = weekRange(plan.focus.start, plan.focus.end)
    const lanes = layoutLanes(plan, r, 20).map((l) => l.lane.id)
    // Las filas sin nada dentro del foco no se dibujan.
    const vacias = plan.lanes.filter((l) => !plan.items.some((i) => i.lane === l.id && i.start <= r.end && i.end >= r.start)).map((l) => l.id)
    for (const v of vacias) expect(lanes).not.toContain(v)
    expect(lanes).toHaveLength(plan.lanes.length - vacias.length)
    const { markers } = layoutMarkers(plan, r, 20)
    expect(markers.some((m) => m.type === 'freeze')).toBe(true)
    expect(markers.some((m) => m.type === 'milestone' && m.milestone.kind === 'arranque')).toBe(true)
    expect(markers.every((m) => m.type !== 'milestone' || (m.milestone.date >= r.start && m.milestone.date <= r.end))).toBe(true)
  })

  it('meses y semanas cubren el rango', () => {
    const r = weekRange('2026-09-22', '2026-11-29')
    expect(r).toEqual({ start: '2026-09-21', end: '2026-11-29' })
    const months = layoutMonths(r, 10, fmtMonth)
    expect(months.map((m) => m.key)).toEqual(['2026-09', '2026-10', '2026-11'])
    expect(months.reduce((s, m) => s + m.width, 0)).toBe(rangeDays(r) * 10)
    const weeks = layoutWeeks(r, 10)
    expect(weeks).toHaveLength(10)
    expect(weeks[0]).toEqual({ date: '2026-09-21', left: 0, day: 21 })
  })
})
