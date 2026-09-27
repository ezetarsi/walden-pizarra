/**
 * Cálculos puros del timeline de DESARROLLO (/plan/desarrollo): semana actual, "hoy", agenda,
 * geometría del timeline por día y del burn-up.
 *
 * Fechas: 'AAAA-MM-DD' (día calendario de Argentina), con los helpers de `model.ts`.
 * Importa `shared/*` por ruta relativa (no `@shared`) para poder testearlo con vitest.
 */
import { burnUp, devDayNumber, type DevDay, type DevDoc, type DevFeature, type DevModule, type DevSprint, type DevTask } from '../../../shared/dev'
import { daysBetween, type PlanStatus } from '../../../shared/plan'
import { rangeDays, weekRange, xOf, type BarLabel, type GanttRange, type MeasureText } from './ganttLayout'
import { addDays, approxTextWidth, dayMs, fmtDay, maxDate, minDate, stackRows, weekdayMon0 } from './model'

// ───────────────────────────── Básicos ─────────────────────────────

export const isWeekend = (d: string): boolean => weekdayMon0(d) >= 5

const weekdayLongFmt = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', weekday: 'long' })

/** "lunes 28 sep" (con año solo si es otro que `refYear`). */
export function fmtDayLong(d: string, refYear?: string): string {
  return `${weekdayLongFmt.format(dayMs(d))} ${fmtDay(d, { weekday: false, refYear })}`
}

/** "Lunes 28 sep". */
export const capitalize = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)

/** Features que tienen que estar para el arranque (terminan ese día o antes). */
export function launchFeatures(doc: DevDoc): DevFeature[] {
  return doc.features.filter((f) => f.end <= doc.target.date)
}

export function doneCount(features: DevFeature[]): { done: number; total: number } {
  return { done: features.filter((f) => f.status === 'hecho').length, total: features.length }
}

/** "medio día de trabajo", "1 día de trabajo", "1,5 días de trabajo". */
export function estimateLabel(days: number): string {
  if (days === 0.5) return 'medio día de trabajo'
  const n = Number.isInteger(days) ? String(days) : days.toLocaleString('es-AR', { maximumFractionDigits: 1 })
  return `${n} ${days === 1 ? 'día' : 'días'} de trabajo`
}

/** "Día 5" (o antes de empezar, "Faltan 3 días"). */
export function dayLabel(doc: DevDoc, date: string): string {
  const n = devDayNumber(doc, date)
  return n >= 1 ? `Día ${n}` : n === 0 ? 'Mañana arrancamos' : `Faltan ${1 - n} días`
}

/** Atrasada: no está hecha y ya pasó su fin. */
export function isLate(f: DevFeature, today: string): boolean {
  return f.status !== 'hecho' && f.end < today
}

/** Estado de una feature en palabras cortas, contando atrasos: "Listo el vie 25 sep", "Atrasada 2 días"… */
export function featureWhen(f: DevFeature, today: string): string {
  const refYear = today.slice(0, 4)
  if (f.status === 'hecho') return f.doneOn ? `Lista el ${fmtDay(f.doneOn, { refYear })}` : 'Lista'
  if (f.status === 'bloqueado') return 'Trabada: hay que destrabarla'
  const late = daysBetween(f.end, today)
  if (late > 0) return late === 1 ? 'Atrasada 1 día' : `Atrasada ${late} días`
  const startsIn = daysBetween(today, f.start)
  if (startsIn > 0 && f.status === 'pendiente') return startsIn === 1 ? 'Empieza mañana' : `Empieza en ${startsIn} días`
  const endsIn = daysBetween(today, f.end)
  return endsIn === 0 ? 'Termina hoy' : endsIn === 1 ? 'Termina mañana' : `Termina en ${endsIn} días`
}

// ───────────────────────────── Semanas ─────────────────────────────

export type SprintFocus = {
  sprint: DevSprint | null
  /** current = contiene hoy · next = el fin de semana, la que arranca el lunes · upcoming = todavía no empezó ninguna · past = ya terminaron todas. */
  kind: 'current' | 'next' | 'upcoming' | 'past'
  /** Si `kind` es 'next': la semana que se está cerrando. */
  closing: DevSprint | null
}

/** Semana que conviene mostrar: la actual; el sábado y el domingo, la que arranca el lunes. */
export function sprintFocus(doc: DevDoc, today: string): SprintFocus {
  const sorted = [...doc.sprints].sort((a, b) => a.start.localeCompare(b.start))
  const cur = sorted.find((s) => s.start <= today && today <= s.end) ?? null
  const next = sorted.find((s) => s.start > today) ?? null
  if (isWeekend(today) && next && daysBetween(today, next.start) <= 2) return { sprint: next, kind: 'next', closing: cur }
  if (cur) return { sprint: cur, kind: 'current', closing: null }
  if (next) return { sprint: next, kind: 'upcoming', closing: null }
  return { sprint: sorted[sorted.length - 1] ?? null, kind: 'past', closing: null }
}

export function sprintFeatures(doc: DevDoc, sprintId: string): DevFeature[] {
  return doc.features.filter((f) => f.sprint === sprintId).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
}

// ───────────────────────────── Hoy ─────────────────────────────

export type TaskGroup = { feature: DevFeature; tasks: DevTask[] }
export type DayTasks = { date: string; groups: TaskGroup[]; total: number; done: number }

/** Tareas planificadas para `date`, agrupadas por feature (en el orden del documento). */
export function tasksOn(doc: DevDoc, date: string): DayTasks {
  const groups: TaskGroup[] = []
  let total = 0
  let done = 0
  for (const f of doc.features) {
    const tasks = f.tasks.filter((t) => t.date === date)
    if (!tasks.length) continue
    groups.push({ feature: f, tasks })
    total += tasks.length
    done += tasks.filter((t) => t.done).length
  }
  return { date, groups, total, done }
}

export type AgendaFocus = {
  /** 'today' = hoy (día hábil con tareas) · 'next' = el próximo día hábil con tareas. */
  kind: 'today' | 'next'
  /** Por qué no es hoy. */
  reason: 'weekend' | 'empty' | null
  day: DayTasks
}

/** Lo de hoy; si es fin de semana o hoy no hay nada, el próximo día hábil con tareas. */
export function agendaFocus(doc: DevDoc, today: string): AgendaFocus {
  const t = tasksOn(doc, today)
  if (!isWeekend(today) && t.total) return { kind: 'today', reason: null, day: t }
  const dates = new Set<string>()
  for (const f of doc.features) for (const task of f.tasks) if (task.date && task.date > today && !isWeekend(task.date)) dates.add(task.date)
  const next = [...dates].sort()[0]
  const reason = isWeekend(today) ? 'weekend' : 'empty'
  if (!next) return { kind: 'today', reason, day: t }
  return { kind: 'next', reason, day: tasksOn(doc, next) }
}

/** Tareas que tenían fecha antes de hoy y siguen sin tildar. */
export function overdueTasks(doc: DevDoc, today: string): TaskGroup[] {
  const out: TaskGroup[] = []
  for (const f of doc.features) {
    const tasks = f.tasks.filter((t) => !t.done && t.date && t.date < today)
    if (tasks.length) out.push({ feature: f, tasks })
  }
  return out
}

/** Features en curso y trabadas (lo que hay que mirar todos los días). */
export function activeFeatures(doc: DevDoc): { enCurso: DevFeature[]; bloqueadas: DevFeature[] } {
  return {
    enCurso: doc.features.filter((f) => f.status === 'en_curso'),
    bloqueadas: doc.features.filter((f) => f.status === 'bloqueado'),
  }
}

/** Partes diarios, el más nuevo primero. */
export function sortedDays(doc: DevDoc): DevDay[] {
  return [...doc.days].sort((a, b) => b.date.localeCompare(a.date))
}

// ───────────────────────────── Dependencias e implementación ─────────────────────────────

export function dependencies(doc: DevDoc, f: DevFeature): DevFeature[] {
  const byId = new Map(doc.features.map((x) => [x.id, x]))
  return f.dependsOn.map((id) => byId.get(id)).filter((x): x is DevFeature => !!x)
}

/** Features que dependen de `f`. */
export function dependents(doc: DevDoc, f: DevFeature): DevFeature[] {
  return doc.features.filter((x) => x.dependsOn.includes(f.id))
}

/** Features de desarrollo que alimentan una tarea del plan de implementación. */
export function featuresForImpl(doc: DevDoc, itemId: string): DevFeature[] {
  return doc.features.filter((f) => f.impl.includes(itemId)).sort((a, b) => a.start.localeCompare(b.start))
}

// ───────────────────────────── Rango del timeline ─────────────────────────────

export type DevZoom = 'focus' | 'launch' | 'all'

export function devFullRange(doc: DevDoc): { start: string; end: string } {
  let start = minDate(doc.start, doc.focus.start)
  let end = maxDate(doc.focus.end, doc.target.date)
  for (const s of doc.sprints) {
    start = minDate(start, s.start)
    end = maxDate(end, s.end)
  }
  for (const f of doc.features) {
    start = minDate(start, f.start)
    end = maxDate(end, f.end)
  }
  return { start, end }
}

/**
 * Rango (en semanas completas) de cada zoom: el foco del documento, hasta el arranque (+1 semana)
 * o todo. Si hoy quedó fuera del foco (el documento no se actualizó), el foco pasa a ser la semana
 * anterior, la actual y la siguiente.
 */
export function devRange(doc: DevDoc, zoom: DevZoom, today: string): GanttRange {
  if (zoom === 'focus') {
    if (doc.focus.start <= today && today <= doc.focus.end) return weekRange(doc.focus.start, doc.focus.end)
    return weekRange(addDays(today, -7), addDays(today, 7))
  }
  if (zoom === 'launch') return weekRange(minDate(doc.start, doc.focus.start), addDays(doc.target.date, 7))
  const r = devFullRange(doc)
  return weekRange(r.start, r.end)
}

// ───────────────────────────── Geometría del timeline por día ─────────────────────────────

const WEEKDAY_INITIAL = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

export type DayColumn = { date: string; left: number; weekend: boolean; day: number; initial: string; monthStart: boolean }

export function dayColumns(r: GanttRange, dayW: number): DayColumn[] {
  const out: DayColumn[] = []
  for (let d = r.start, i = 0; d <= r.end; d = addDays(d, 1), i++) {
    const wd = weekdayMon0(d)
    out.push({ date: d, left: i * dayW, weekend: wd >= 5, day: Number(d.slice(8)), initial: WEEKDAY_INITIAL[wd], monthStart: d.endsWith('-01') })
  }
  return out
}

export type SprintSeg = { sprint: DevSprint; left: number; width: number; clippedStart: boolean; clippedEnd: boolean }

export function layoutSprints(doc: DevDoc, r: GanttRange, dayW: number): SprintSeg[] {
  return doc.sprints
    .filter((s) => s.start <= r.end && s.end >= r.start)
    .map((s) => {
      const a = maxDate(s.start, r.start)
      const b = minDate(s.end, r.end)
      return { sprint: s, left: xOf(r, a, dayW), width: (daysBetween(a, b) + 1) * dayW, clippedStart: s.start < r.start, clippedEnd: s.end > r.end }
    })
}

export const DOT = 5
const DOT_GAP = 2
const BAR_PAD = 18
const ICON_W = 14
const LABEL_GAP = 6
const STACK_GAP = 6

export type TaskDot = { x: number; done: boolean; title: string; date: string }

export type DevBar = {
  feature: DevFeature
  left: number
  width: number
  row: number
  label: BarLabel
  clippedStart: boolean
  clippedEnd: boolean
  /** Puntos de las tareas (x relativo al borde izquierdo de la barra, centro del punto). */
  dots: TaskDot[]
}

export type DevLane = { module: DevModule; bars: DevBar[]; rows: number; done: number; total: number }

const approx: MeasureText = (t, px) => approxTextWidth(t, px)

/** Barras por módulo (en el orden del documento), apiladas en sub-filas. Módulos sin nada en el rango se omiten. */
export function layoutDevLanes(doc: DevDoc, r: GanttRange, dayW: number, measure: MeasureText = approx): DevLane[] {
  const W = rangeDays(r) * dayW
  const out: DevLane[] = []
  for (const module of doc.modules) {
    const all = doc.features.filter((f) => f.module === module.id)
    const features = all.filter((f) => f.start <= r.end && f.end >= r.start)
    if (!features.length) continue
    const pre = features.map((feature) => {
      const s = maxDate(feature.start, r.start)
      const e = minDate(feature.end, r.end)
      const left = xOf(r, s, dayW)
      const width = Math.max(dayW, (daysBetween(s, e) + 1) * dayW)
      const icons = feature.status === 'hecho' || feature.status === 'bloqueado' ? ICON_W : 0
      const labelW = Math.ceil(measure(feature.title, 12)) + BAR_PAD + icons
      let label: BarLabel = 'inside'
      let from = left
      let to = left + width
      if (labelW > width) {
        if (left + width + LABEL_GAP + labelW <= W) {
          label = 'right'
          to = left + width + LABEL_GAP + labelW
        } else if (left - LABEL_GAP - labelW >= 0) {
          label = 'left'
          from = left - LABEL_GAP - labelW
        }
      }
      // Puntos: agrupados por día, centrados en la columna del día.
      const byDate = new Map<string, DevTask[]>()
      for (const t of feature.tasks) {
        if (!t.date || t.date < s || t.date > e) continue
        const list = byDate.get(t.date) ?? []
        list.push(t)
        byDate.set(t.date, list)
      }
      const dots: TaskDot[] = []
      for (const [date, tasks] of byDate) {
        const cx = xOf(r, date, dayW) + dayW / 2 - left
        const span = tasks.length * DOT + (tasks.length - 1) * DOT_GAP
        tasks.forEach((t, i) => dots.push({ x: cx - span / 2 + DOT / 2 + i * (DOT + DOT_GAP), done: t.done, title: t.title, date }))
      }
      return { feature, left, width, label, from, to: to + STACK_GAP, clippedStart: feature.start < r.start, clippedEnd: feature.end > r.end, dots }
    })
    const { rows, count } = stackRows(pre)
    out.push({
      module,
      rows: count,
      done: all.filter((f) => f.status === 'hecho').length,
      total: all.length,
      bars: pre.map((p, i) => ({
        feature: p.feature,
        left: p.left,
        width: p.width,
        label: p.label,
        row: rows[i],
        clippedStart: p.clippedStart,
        clippedEnd: p.clippedEnd,
        dots: p.dots,
      })),
    })
  }
  return out
}

// ───────────────────────────── Burn-up ─────────────────────────────

export type BurnPoint = { date: string; value: number }

export type BurnSeries = {
  start: string
  end: string
  planned: BurnPoint[]
  /** Solo hasta hoy (lo que viene no está hecho todavía). */
  done: BurnPoint[]
  /** Total de días de trabajo estimados. */
  total: number
  /** Planificado a hoy y hecho a hoy. */
  plannedNow: number
  doneNow: number
  /** Planificado para el arranque. */
  plannedAtTarget: number
}

/** Series del burn-up desde el primer día hasta la última entrega (o el arranque). */
export function burnSeries(doc: DevDoc, today: string): BurnSeries {
  const rows = burnUp(doc)
  const start = minDate(doc.start, rows[0]?.date ?? doc.start)
  const end = maxDate(rows[rows.length - 1]?.date ?? doc.target.date, doc.target.date)
  const at = (date: string, key: 'planned' | 'done') => {
    let v = 0
    for (const row of rows) if (row.date <= date) v = row[key]
    return v
  }
  const planned: BurnPoint[] = [{ date: start, value: 0 }]
  for (const row of rows) {
    if (row.date === start) planned[0] = { date: start, value: row.planned }
    else planned.push({ date: row.date, value: row.planned })
  }
  const lastDoneDate = minDate(maxDate(today, start), end)
  const done: BurnPoint[] = [{ date: start, value: at(start, 'done') }]
  for (const row of rows) if (row.date > start && row.date <= lastDoneDate) done.push({ date: row.date, value: row.done })
  if (done[done.length - 1].date < lastDoneDate) done.push({ date: lastDoneDate, value: at(lastDoneDate, 'done') })
  const total = doc.features.reduce((s, f) => s + f.estimateDays, 0)
  return {
    start,
    end,
    planned,
    done,
    total,
    plannedNow: at(today, 'planned'),
    doneNow: at(today, 'done'),
    plannedAtTarget: at(doc.target.date, 'planned'),
  }
}

/** Pasos lindos para el eje Y (días de trabajo). */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0]
  const raw = max / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v * 100) / 100)
  if (out[out.length - 1] < max) out.push(Math.round((out[out.length - 1] + step) * 100) / 100)
  return out
}

// ───────────────────────────── Agenda (celular) ─────────────────────────────

export type AgendaDay = {
  date: string
  groups: TaskGroup[]
  /** Features que empiezan ese día (las que ya aparecen con tareas no se repiten). */
  starts: DevFeature[]
  /** Features que terminan ese día. */
  ends: DevFeature[]
  /** Features en marcha ese día sin tareas marcadas para ese día. */
  running: DevFeature[]
}

/** `count` días desde `from`; se omiten los fines de semana sin nada. */
export function agendaDays(doc: DevDoc, from: string, count: number): AgendaDay[] {
  const out: AgendaDay[] = []
  for (let i = 0; i < count; i++) {
    const date = addDays(from, i)
    const { groups } = tasksOn(doc, date)
    const withTasks = new Set(groups.map((g) => g.feature.id))
    const starts = doc.features.filter((f) => f.start === date && !withTasks.has(f.id))
    const ends = doc.features.filter((f) => f.end === date && f.start !== date && !withTasks.has(f.id))
    const running = doc.features.filter(
      (f) => f.start < date && f.end > date && !withTasks.has(f.id) && f.status !== 'hecho',
    )
    const empty = !groups.length && !starts.length && !ends.length
    if (isWeekend(date) && empty) continue
    out.push({ date, groups, starts, ends, running })
  }
  return out
}

/** Estados en el orden en que conviene mirarlos. */
export const STATUS_ORDER: Record<PlanStatus, number> = { bloqueado: 0, en_curso: 1, pendiente: 2, hecho: 3 }
