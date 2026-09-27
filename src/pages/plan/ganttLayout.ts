/**
 * Geometría del timeline (Gantt): rango en semanas completas, barras por fila con sub-filas
 * sin solaparse (incluida la etiqueta cuando va afuera de la barra), hitos, meses y semanas.
 * Todo en px a partir de `dayW` (ancho de un día).
 */
import { daysBetween, type PlanDoc, type PlanItem, type PlanLane, type PlanMilestone } from '../../../shared/plan'
import { addDays, approxTextWidth, freezeRanges, maxDate, minDate, mondayOf, stackRows, sundayOf } from './model'

export type GanttRange = { start: string; end: string }

/** Rango ajustado a semanas completas (lunes → domingo). */
export function weekRange(start: string, end: string): GanttRange {
  return { start: mondayOf(start), end: sundayOf(end) }
}

export function rangeDays(r: GanttRange): number {
  return daysBetween(r.start, r.end) + 1
}

/** x (px) del inicio del día `d`. */
export function xOf(r: GanttRange, d: string, dayW: number): number {
  return daysBetween(r.start, d) * dayW
}

const BAR_PAD = 18 // padding horizontal + borde
const ICON_W = 14 // estrella o check dentro de la barra (ícono + gap)

/** Mide el ancho (px) de un texto con cierto tamaño de letra. Por defecto, una estimación. */
export type MeasureText = (text: string, px: number) => number
const approx: MeasureText = (t, px) => approxTextWidth(t, px)
const LABEL_GAP = 6
const STACK_GAP = 6

export type BarLabel = 'inside' | 'right' | 'left'

export type BarLayout = {
  item: PlanItem
  left: number
  width: number
  row: number
  label: BarLabel
  /** La barra sigue antes/después del rango visible. */
  clippedStart: boolean
  clippedEnd: boolean
}

export type LaneLayout = { lane: PlanLane; bars: BarLayout[]; rows: number }

/** Barras por fila (en el orden del plan). Las filas sin tareas en el rango se omiten. */
export function layoutLanes(plan: PlanDoc, r: GanttRange, dayW: number, measure: MeasureText = approx): LaneLayout[] {
  const W = rangeDays(r) * dayW
  const out: LaneLayout[] = []
  for (const lane of plan.lanes) {
    const items = plan.items.filter((i) => i.lane === lane.id && i.start <= r.end && i.end >= r.start)
    if (!items.length) continue
    const pre = items.map((item) => {
      const s = maxDate(item.start, r.start)
      const e = minDate(item.end, r.end)
      const left = xOf(r, s, dayW)
      const width = Math.max(dayW, (daysBetween(s, e) + 1) * dayW)
      const icons = (item.priority === 'imprescindible' ? ICON_W : 0) + (item.status === 'hecho' || item.status === 'bloqueado' ? ICON_W : 0)
      const labelW = Math.ceil(measure(item.title, 12)) + BAR_PAD + icons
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
      return { item, left, width, label, from, to: to + STACK_GAP, clippedStart: item.start < r.start, clippedEnd: item.end > r.end }
    })
    const { rows, count } = stackRows(pre)
    out.push({
      lane,
      rows: count,
      bars: pre.map((p, i) => ({
        item: p.item,
        left: p.left,
        width: p.width,
        label: p.label,
        row: rows[i],
        clippedStart: p.clippedStart,
        clippedEnd: p.clippedEnd,
      })),
    })
  }
  return out
}

export type MarkerLayout =
  | { type: 'milestone'; milestone: PlanMilestone; x: number; row: number; labelLeft: boolean }
  | { type: 'freeze'; label: string; x: number; row: number; labelLeft: boolean; start: string; end: string | null }

export const FREEZE_LABEL = 'Congelamiento (temporada alta)'

/** Hitos + etiqueta del congelamiento en la fila de hitos, apilados para que no se pisen. */
export function layoutMarkers(plan: PlanDoc, r: GanttRange, dayW: number, measure: MeasureText = approx): { markers: MarkerLayout[]; rows: number } {
  const W = rangeDays(r) * dayW
  type Base = MarkerLayout extends infer T ? (T extends MarkerLayout ? Omit<T, 'row' | 'labelLeft'> : never) : never
  type Pre = { m: Base; text: string; icon: number }
  const pre: Pre[] = []
  for (const m of plan.milestones) {
    if (m.kind === 'congelamiento' || m.date < r.start || m.date > r.end) continue
    const text = m.kind === 'arranque' ? 'Arranque' : m.title
    pre.push({ m: { type: 'milestone', milestone: m, x: xOf(r, m.date, dayW) + dayW / 2 }, text, icon: m.kind === 'arranque' ? 22 : 12 })
  }
  for (const f of freezeRanges(plan)) {
    const end = f.end ?? r.end
    if (f.start > r.end || end < r.start) continue
    const s = maxDate(f.start, r.start)
    pre.push({ m: { type: 'freeze', label: FREEZE_LABEL, x: xOf(r, s, dayW) + 2, start: f.start, end: f.end }, text: FREEZE_LABEL, icon: 14 })
  }
  const spans = pre.map((p) => {
    const w = Math.ceil(measure(p.text, 11)) + 8
    const right = p.m.x + p.icon + w
    if (right > W && p.m.x - p.icon - w >= 0) return { from: p.m.x - p.icon - w, to: p.m.x + p.icon + STACK_GAP, labelLeft: true }
    return { from: p.m.x - p.icon, to: right + STACK_GAP, labelLeft: false }
  })
  const { rows, count } = stackRows(spans)
  return {
    rows: pre.length ? count : 1,
    markers: pre.map((p, i) => ({ ...p.m, row: rows[i], labelLeft: spans[i].labelLeft }) as MarkerLayout),
  }
}

export type MonthSeg = { key: string; left: number; width: number; label: string; short: string; year: string }

export function layoutMonths(r: GanttRange, dayW: number, monthLabel: (d: string, style: 'long' | 'short') => string): MonthSeg[] {
  const out: MonthSeg[] = []
  let cur = r.start
  while (cur <= r.end) {
    const [y, m] = cur.split('-').map(Number)
    const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
    const segEnd = minDate(addDays(next, -1), r.end)
    out.push({
      key: cur.slice(0, 7),
      left: xOf(r, cur, dayW),
      width: (daysBetween(cur, segEnd) + 1) * dayW,
      label: monthLabel(cur, 'long'),
      short: monthLabel(cur, 'short'),
      year: String(y),
    })
    cur = next
  }
  return out
}

export type WeekTick = { date: string; left: number; day: number }

export function layoutWeeks(r: GanttRange, dayW: number): WeekTick[] {
  const out: WeekTick[] = []
  for (let d = r.start; d <= r.end; d = addDays(d, 7)) {
    out.push({ date: d, left: xOf(r, d, dayW), day: Number(d.slice(8)) })
  }
  return out
}
