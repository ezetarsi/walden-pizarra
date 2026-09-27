/**
 * Cálculos puros del plan de implementación (fechas, textos, armado del timeline).
 *
 * Fechas: siempre 'AAAA-MM-DD' (día calendario de Argentina). Nunca `new Date('2026-11-09')`
 * con formato local (en UTC-3 muestra el día anterior): se arma `Date.UTC(...)` y se formatea
 * con `timeZone: 'UTC'`.
 *
 * Importa `shared/plan` por ruta relativa (no `@shared`) para poder testearlo con vitest, que no tiene los alias.
 */
import { daysBetween, type PlanAsk, type PlanDoc, type PlanItem, type PlanMilestone, type PlanPhase, type PlanStatus } from '../../../shared/plan'

// ───────────────────────────── Etiquetas ─────────────────────────────

export const STATUS_LABEL: Record<PlanStatus, string> = {
  pendiente: 'Pendiente',
  en_curso: 'En curso',
  hecho: 'Listo',
  bloqueado: 'Trabado',
}

export const OWNER_LABEL: Record<PlanItem['owner'], string> = {
  sebigus: 'Sebigus',
  walden: 'Walden',
  ambos: 'Ambos',
}

export const PRIORITY_LABEL: Record<PlanItem['priority'], string> = {
  imprescindible: 'Imprescindible',
  importante: 'Importante',
  deseable: 'Deseable',
}

export const RISK_LABEL = { alto: 'Alto', medio: 'Medio', bajo: 'Bajo' } as const

// ───────────────────────────── Fechas ─────────────────────────────

/** 'AAAA-MM-DD' → ms UTC de ese día (00:00 UTC). */
export function dayMs(d: string): number {
  const [y, m, dd] = d.split('-').map(Number)
  return Date.UTC(y, m - 1, dd)
}

function fromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(d: string, n: number): string {
  return fromMs(dayMs(d) + n * 86_400_000)
}

/** 0 = lunes … 6 = domingo. */
export function weekdayMon0(d: string): number {
  return (new Date(dayMs(d)).getUTCDay() + 6) % 7
}

/** Lunes de la semana que contiene `d`. */
export function mondayOf(d: string): string {
  return addDays(d, -weekdayMon0(d))
}

/** Domingo de la semana que contiene `d`. */
export function sundayOf(d: string): string {
  return addDays(mondayOf(d), 6)
}

const minD = (a: string, b: string) => (a < b ? a : b)
const maxD = (a: string, b: string) => (a > b ? a : b)
export { minD as minDate, maxD as maxDate }

/** ¿Se tocan los rangos [aStart, aEnd] y [bStart, bEnd]? (inclusive) */
export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd
}

const partsFmt = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const monthLongFmt = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', month: 'long' })
const monthShortFmt = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', month: 'short' })

type DayParts = { weekday: string; day: string; month: string; year: string }
const partsCache = new Map<string, DayParts>()

function dayParts(d: string): DayParts {
  let p = partsCache.get(d)
  if (!p) {
    const out: DayParts = { weekday: '', day: '', month: '', year: '' }
    for (const part of partsFmt.formatToParts(dayMs(d))) {
      if (part.type === 'weekday' || part.type === 'day' || part.type === 'month' || part.type === 'year') {
        out[part.type] = part.value.replace(/\.$/, '')
      }
    }
    p = out
    partsCache.set(d, p)
  }
  return p
}

/**
 * "lun 9 nov". Con `refYear` (año de hoy), agrega el año solo si es otro: "vie 22 ene 2027".
 */
export function fmtDay(d: string, opts: { weekday?: boolean; refYear?: string } = {}): string {
  const p = dayParts(d)
  const base = `${p.day} ${p.month}`
  const withWd = opts.weekday === false ? base : `${p.weekday} ${base}`
  return opts.refYear && d.slice(0, 4) !== opts.refYear ? `${withWd} ${p.year}` : withWd
}

/** "noviembre" / "nov". */
export function fmtMonth(d: string, style: 'long' | 'short' = 'long'): string {
  return (style === 'long' ? monthLongFmt : monthShortFmt).format(dayMs(d)).replace(/\.$/, '')
}

/** Duración inclusiva en palabras: "1 día", "5 días", "1 semana", "2 semanas", "~8 semanas". */
export function durationLabel(start: string, end: string): string {
  const days = daysBetween(start, end) + 1
  if (days === 7) return '1 semana'
  if (days < 14) return `${days} ${days === 1 ? 'día' : 'días'}`
  const weeks = days / 7
  return Number.isInteger(weeks) ? `${weeks} semanas` : `~${Math.round(weeks)} semanas`
}

/** "lun 12 oct → dom 25 oct · 2 semanas" (o "sáb 26 sep · 1 día" si es un solo día). */
export function rangeLabel(start: string, end: string, refYear?: string): string {
  const dur = durationLabel(start, end)
  if (start === end) return `${fmtDay(start, { refYear })} · ${dur}`
  return `${fmtDay(start, { refYear })} → ${fmtDay(end, { refYear })} · ${dur}`
}

/** Relativo a hoy en días: "hoy", "mañana", "en 5 días", "ayer", "hace 3 días". */
export function relDays(n: number): string {
  if (n === 0) return 'hoy'
  if (n === 1) return 'mañana'
  if (n === -1) return 'ayer'
  return n > 0 ? `en ${n} días` : `hace ${-n} días`
}

export type Countdown = { kind: 'before'; days: number } | { kind: 'today' } | { kind: 'after'; days: number }

export function countdownTo(goalDate: string, today: string): Countdown {
  const d = daysBetween(today, goalDate)
  if (d > 0) return { kind: 'before', days: d }
  if (d === 0) return { kind: 'today' }
  return { kind: 'after', days: -d }
}

/** Texto del contador: "Faltan 44 días para el arranque" / "¡Hoy es el arranque!" / "Arrancamos hace 3 días". */
export function countdownText(c: Countdown): string {
  if (c.kind === 'today') return '¡Hoy es el arranque!'
  if (c.kind === 'after') return c.days === 1 ? 'Arrancamos ayer' : `Arrancamos hace ${c.days} días`
  return c.days === 1 ? 'Falta 1 día para el arranque' : `Faltan ${c.days} días para el arranque`
}

// ───────────────────────────── Derivados del plan ─────────────────────────────

/** Tareas de las fases que terminan antes (o el día) del arranque: Fase 0 y Fase 1. */
export function launchItems(plan: PlanDoc): PlanItem[] {
  const phases = new Set(plan.phases.filter((p) => p.end <= plan.goal.date).map((p) => p.id))
  return plan.items.filter((i) => phases.has(i.phase))
}

/**
 * Semana que conviene mostrar en "Esta semana": de lunes a viernes, la actual; el fin de semana,
 * la que viene (un sábado lo que importa es lo que arranca el lunes, no lo que ya se cerró).
 */
export function focusWeek(today: string): { start: string; end: string; label: string } {
  const weekend = weekdayMon0(today) >= 5
  const start = weekend ? addDays(mondayOf(today), 7) : mondayOf(today)
  return { start, end: addDays(start, 6), label: weekend ? 'La semana que viene' : 'Esta semana' }
}

/** Lo de la semana de `focusWeek`: en curso, trabado o que se toca con esa semana. */
export function thisWeekItems(plan: PlanDoc, today: string): PlanItem[] {
  const { start: mon, end: sun } = focusWeek(today)
  const order: Record<PlanStatus, number> = { bloqueado: 0, en_curso: 1, pendiente: 2, hecho: 3 }
  return plan.items
    .filter((i) => i.status === 'en_curso' || i.status === 'bloqueado' || overlaps(i.start, i.end, mon, sun))
    .sort((a, b) => order[a.status] - order[b.status] || a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
}

/** Próximo hito sin cumplir (por fecha). Si hay atrasados, el más viejo primero. */
export function nextMilestone(plan: PlanDoc): PlanMilestone | null {
  const pending = plan.milestones.filter((m) => m.status !== 'hecho' && m.kind !== 'congelamiento' && m.kind !== 'evento')
  pending.sort((a, b) => a.date.localeCompare(b.date))
  return pending[0] ?? null
}

/** Fase que contiene hoy; si hoy cae en un hueco, la próxima; si ya pasaron todas, la última. */
export function currentPhase(plan: PlanDoc, today: string): PlanPhase | null {
  const sorted = [...plan.phases].sort((a, b) => a.start.localeCompare(b.start))
  return (
    sorted.find((p) => p.start <= today && today <= p.end) ??
    sorted.find((p) => p.start > today) ??
    sorted[sorted.length - 1] ??
    null
  )
}

/** Pedidos pendientes primero (por vencimiento; sin fecha al final), después los hechos. */
export function sortAsks(asks: PlanAsk[]): { pending: PlanAsk[]; done: PlanAsk[] } {
  const byDue = (a: PlanAsk, b: PlanAsk) => (a.due ?? '9999').localeCompare(b.due ?? '9999')
  return {
    pending: asks.filter((a) => a.status === 'pendiente').sort(byDue),
    done: asks.filter((a) => a.status === 'hecho').sort(byDue),
  }
}

/** Pares [inicio, fin] de congelamiento (hitos kind 'congelamiento' ordenados por fecha). */
export function freezeRanges(plan: PlanDoc): Array<{ start: string; end: string | null; startId: string; endId: string | null }> {
  const f = plan.milestones.filter((m) => m.kind === 'congelamiento').sort((a, b) => a.date.localeCompare(b.date))
  const out: Array<{ start: string; end: string | null; startId: string; endId: string | null }> = []
  for (let i = 0; i < f.length; i += 2) {
    const s = f[i]
    const e = f[i + 1]
    // El fin es el día anterior al hito de "descongelamiento".
    out.push({ start: s.date, end: e ? addDays(e.date, -1) : null, startId: s.id, endId: e?.id ?? null })
  }
  return out
}

/** Rango completo del proyecto (mínimo inicio → máximo fin). */
export function fullRange(plan: PlanDoc): { start: string; end: string } {
  let start = plan.focus.start
  let end = plan.focus.end
  for (const p of plan.phases) {
    start = minD(start, p.start)
    end = maxD(end, p.end)
  }
  for (const i of plan.items) {
    start = minD(start, i.start)
    end = maxD(end, i.end)
  }
  for (const m of plan.milestones) {
    start = minD(start, m.date)
    end = maxD(end, m.date)
  }
  return { start, end }
}

// ───────────────────────────── Apilado ─────────────────────────────

/**
 * Reparte intervalos [from, to) en sub-filas sin solaparse (greedy por inicio).
 * Devuelve la fila de cada entrada (en el mismo orden) y la cantidad de filas.
 */
export function stackRows(spans: Array<{ from: number; to: number }>): { rows: number[]; count: number } {
  const order = spans.map((s, i) => ({ ...s, i })).sort((a, b) => a.from - b.from || a.to - b.to)
  const ends: number[] = []
  const rows = new Array<number>(spans.length).fill(0)
  for (const s of order) {
    let r = ends.findIndex((e) => e <= s.from)
    if (r === -1) {
      r = ends.length
      ends.push(s.to)
    } else {
      ends[r] = s.to
    }
    rows[s.i] = r
  }
  return { rows, count: Math.max(1, ends.length) }
}

/** Ancho aproximado (px) de un texto en la barra (12px, Geist). */
export function approxTextWidth(s: string, px = 12): number {
  return Math.ceil(s.length * px * 0.54)
}
