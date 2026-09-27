/**
 * Timeline de DESARROLLO: lo que construimos nosotros, día a día, semana a semana y feature a feature.
 * (El de IMPLEMENTACIÓN —la puesta en marcha en Walden— es shared/plan.ts.)
 *
 * Fuente de verdad: `plan/desarrollo.json`. Se valida con `devDoc` + `devProblems` y se sube con
 * `bash scripts/plan-push.sh`. La web solo lo lee (GET /api/plan/desarrollo).
 *
 * Avance: una feature 'hecho' vale 100 %; 'en_curso' vale lo que marquen sus tareas (tildadas / total)
 * o, si no tiene tareas, su `progress`. Así el día a día se actualiza tildando tareas.
 */
import { z } from 'zod'
import { ACCENTS } from './types'
import { PLAN_STATUSES, daysBetween, type PlanDoc } from './plan'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD')
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'id en minúsculas, números y guiones')
const text = (max: number) => z.string().min(1).max(max)
const status = z.enum(PLAN_STATUSES)

/** Fila del timeline: área del sistema (Mercado Libre, Stock, Depósito…). */
export const devModule = z.object({
  id,
  label: text(60),
  accent: z.enum(ACCENTS),
})

/** Semana de trabajo (sprint), de lunes a domingo. */
export const devSprint = z.object({
  id,
  /** Número de semana: 0, 1, 2… */
  n: z.number().int().min(0).max(99),
  title: text(90),
  start: isoDate,
  end: isoDate,
  /** Qué tiene que quedar andando al final de la semana. */
  goal: text(500),
  /** Qué mostramos en la demo del viernes. */
  demo: text(400).optional(),
})

/** Paso concreto de una feature. `date` = día planificado; `doneOn` = día en que se terminó. */
export const devTask = z.object({
  title: text(200),
  date: isoDate.optional(),
  done: z.boolean(),
  doneOn: isoDate.optional(),
})

export const devFeature = z.object({
  id,
  title: text(100),
  /** Qué hace, en lenguaje de la operación (lo lee Walden). */
  summary: text(700),
  /** Notas técnicas (para nosotros). */
  tech: text(1200).optional(),
  module: id,
  sprint: id,
  start: isoDate,
  end: isoDate,
  status,
  /** 0–100, solo para 'en_curso' sin tareas. */
  progress: z.number().int().min(0).max(100).optional(),
  /** Estimación en días de trabajo (para el avance ponderado y el burn-up). */
  estimateDays: z.number().min(0.5).max(60),
  /** Día en que quedó terminada (para el burn-up). */
  doneOn: isoDate.optional(),
  /** Features que tienen que estar antes. */
  dependsOn: z.array(id).max(20).default([]),
  /** Cosas externas que necesitamos (de Walden, de un proveedor, un acceso…). */
  needs: z.array(text(200)).max(10).default([]),
  /** Tareas del plan de implementación que esta feature hace posibles (ids de plan.json). */
  impl: z.array(id).max(12).default([]),
  tasks: z.array(devTask).max(40).default([]),
})

/** Parte diario (tipo standup): lo que se hizo, lo que sigue y lo que traba. */
export const devDay = z.object({
  date: isoDate,
  done: z.array(text(400)).min(1).max(30),
  next: z.array(text(400)).max(20).default([]),
  blockers: z.array(text(400)).max(20).default([]),
})

export const devDecision = z.object({
  date: isoDate,
  title: text(140),
  detail: text(1200),
  state: z.enum(['tomada', 'propuesta']),
})

export const devDoc = z.object({
  version: z.literal(1),
  updatedAt: z.string().datetime({ offset: true }),
  title: text(100),
  subtitle: text(400),
  /** Primer día de desarrollo (para "Día N"). */
  start: isoDate,
  /** Hasta dónde apunta (normalmente el arranque). */
  target: z.object({ label: text(120), date: isoDate }),
  /** Rango que muestra el timeline por defecto (unas dos semanas alrededor de hoy). */
  focus: z.object({ start: isoDate, end: isoDate }),
  modules: z.array(devModule).min(1).max(20),
  sprints: z.array(devSprint).min(1).max(60),
  features: z.array(devFeature).max(300),
  days: z.array(devDay).max(1000),
  decisions: z.array(devDecision).max(100),
})

export type DevDoc = z.infer<typeof devDoc>
export type DevModule = z.infer<typeof devModule>
export type DevSprint = z.infer<typeof devSprint>
export type DevTask = z.infer<typeof devTask>
export type DevFeature = z.infer<typeof devFeature>
export type DevDay = z.infer<typeof devDay>
export type DevDecision = z.infer<typeof devDecision>

/** Respuesta de GET /api/plan/desarrollo. `dev` es null si todavía no se cargó. */
export type DevResponse = { dev: DevDoc | null; updatedAt: number | null; updatedBy: string | null }

// ───────────────────────────── Validación cruzada ─────────────────────────────

/**
 * Errores que el schema no ve. Si se pasa el plan de implementación, también valida que cada
 * `impl` apunte a una tarea que exista ahí. Vacío = OK.
 */
export function devProblems(doc: DevDoc, plan?: PlanDoc | null): string[] {
  const out: string[] = []
  const unique = (kind: string, ids: string[]) => {
    const seen = new Set<string>()
    for (const x of ids) {
      if (seen.has(x)) out.push(`id repetido en ${kind}: ${x}`)
      seen.add(x)
    }
    return seen
  }
  const modules = unique('módulos', doc.modules.map((m) => m.id))
  const sprints = unique('semanas', doc.sprints.map((s) => s.id))
  const features = unique('features', doc.features.map((f) => f.id))
  unique('días', doc.days.map((d) => d.date))
  const range = (what: string, start: string, end: string) => {
    if (start > end) out.push(`${what}: empieza (${start}) después de terminar (${end})`)
  }
  range('foco', doc.focus.start, doc.focus.end)
  for (const s of doc.sprints) range(`semana ${s.id}`, s.start, s.end)
  const implIds = plan ? new Set(plan.items.map((i) => i.id)) : null
  for (const f of doc.features) {
    range(`feature ${f.id}`, f.start, f.end)
    if (!modules.has(f.module)) out.push(`feature ${f.id}: módulo inexistente "${f.module}"`)
    if (!sprints.has(f.sprint)) out.push(`feature ${f.id}: semana inexistente "${f.sprint}"`)
    for (const d of f.dependsOn) {
      if (d === f.id) out.push(`feature ${f.id}: depende de sí misma`)
      else if (!features.has(d)) out.push(`feature ${f.id}: depende de una feature inexistente "${d}"`)
    }
    if (implIds) for (const i of f.impl) if (!implIds.has(i)) out.push(`feature ${f.id}: tarea de implementación inexistente "${i}"`)
    if (f.progress !== undefined && f.status !== 'en_curso') out.push(`feature ${f.id}: progress solo va con status en_curso`)
    if (f.status === 'hecho' && f.tasks.some((t) => !t.done)) out.push(`feature ${f.id}: está hecha pero tiene tareas sin tildar`)
    if (f.doneOn && f.status !== 'hecho') out.push(`feature ${f.id}: tiene doneOn pero no está hecha`)
    for (const t of f.tasks) if (t.doneOn && !t.done) out.push(`feature ${f.id}: la tarea "${t.title}" tiene doneOn pero no está tildada`)
  }
  // Ciclos de dependencias.
  const deps = new Map(doc.features.map((f) => [f.id, f.dependsOn]))
  const state = new Map<string, 1 | 2>()
  const visit = (fid: string, path: string[]): void => {
    if (state.get(fid) === 2) return
    if (state.get(fid) === 1) {
      out.push(`dependencias en círculo: ${[...path, fid].join(' → ')}`)
      return
    }
    state.set(fid, 1)
    for (const d of deps.get(fid) ?? []) if (deps.has(d)) visit(d, [...path, fid])
    state.set(fid, 2)
  }
  for (const f of doc.features) visit(f.id, [])
  return out
}

/**
 * Advertencias (no bloquean la carga): cosas que suelen ser un error de planificación.
 * - una feature que empieza antes de que termine algo de lo que depende;
 * - una feature que se sale de las fechas de su semana;
 * - una tarea fuera del rango de su feature, o en sábado/domingo (salvo que el título diga "sábado" o "domingo").
 */
export function devWarnings(doc: DevDoc): string[] {
  const out: string[] = []
  const byId = new Map(doc.features.map((f) => [f.id, f]))
  const sprints = new Map(doc.sprints.map((s) => [s.id, s]))
  for (const f of doc.features) {
    for (const d of f.dependsOn) {
      const dep = byId.get(d)
      if (dep && f.start < dep.end) out.push(`${f.id} empieza el ${f.start} pero ${dep.id} termina el ${dep.end}`)
    }
    const s = sprints.get(f.sprint)
    if (s && (f.start < s.start || f.start > s.end)) out.push(`${f.id} empieza fuera de su semana (${s.id}: ${s.start} → ${s.end})`)
    for (const t of f.tasks) {
      if (!t.date) continue
      if (t.date < f.start || t.date > f.end) out.push(`${f.id}: la tarea "${t.title}" (${t.date}) cae fuera de la feature`)
      const [y, m, d] = t.date.split('-').map(Number)
      const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
      if (!t.done && (wd === 0 || wd === 6) && !/s[áa]bado|domingo/i.test(t.title)) out.push(`${f.id}: la tarea "${t.title}" cae en fin de semana (${t.date})`)
    }
  }
  return out
}

// ───────────────────────────── Nombres ─────────────────────────────

/** Cuántas semanas abarca un sprint (1 si dura hasta 7 días). */
export function sprintWeeks(s: DevSprint): number {
  return Math.max(1, Math.round((daysBetween(s.start, s.end) + 1) / 7))
}

/** "Semana 3" o, si abarca varias, "Semanas 9–15". */
export function sprintName(s: DevSprint): string {
  const w = sprintWeeks(s)
  return w > 1 ? `Semanas ${s.n}–${s.n + w - 1}` : `Semana ${s.n}`
}

/** "S3" o "S9–15" (para etiquetas cortas). */
export function sprintShort(s: DevSprint): string {
  const w = sprintWeeks(s)
  return w > 1 ? `S${s.n}–${s.n + w - 1}` : `S${s.n}`
}

// ───────────────────────────── Cálculos ─────────────────────────────

/** Avance de una feature, 0–1. */
export function featureDone(f: DevFeature): number {
  if (f.status === 'hecho') return 1
  if (f.status === 'en_curso') {
    if (f.tasks.length) return f.tasks.filter((t) => t.done).length / f.tasks.length
    return (f.progress ?? 50) / 100
  }
  // Pendiente o trabada: cuentan las tareas que ya se hayan tildado.
  return f.tasks.length ? f.tasks.filter((t) => t.done).length / f.tasks.length : 0
}

/** Avance ponderado por estimación, 0–100. */
export function devProgress(features: DevFeature[]): number {
  let total = 0
  let done = 0
  for (const f of features) {
    total += f.estimateDays
    done += f.estimateDays * featureDone(f)
  }
  return total ? Math.round((done / total) * 100) : 0
}

/** Día N del desarrollo (el primer día es 1). */
export function devDayNumber(doc: DevDoc, today: string): number {
  return daysBetween(doc.start, today) + 1
}

/**
 * Burn-up: días de trabajo planificados vs. terminados, acumulados por fecha.
 * Planificado: la estimación de cada feature se suma el día de su `end`.
 * Hecho: la de cada feature terminada, el día de su `doneOn` (o `end` si falta).
 */
export function burnUp(doc: DevDoc): { date: string; planned: number; done: number }[] {
  const dates = new Set<string>()
  for (const f of doc.features) {
    dates.add(f.end)
    if (f.status === 'hecho') dates.add(f.doneOn ?? f.end)
  }
  const sorted = [...dates].sort()
  return sorted.map((date) => {
    let planned = 0
    let done = 0
    for (const f of doc.features) {
      if (f.end <= date) planned += f.estimateDays
      if (f.status === 'hecho' && (f.doneOn ?? f.end) <= date) done += f.estimateDays
    }
    return { date, planned, done }
  })
}
