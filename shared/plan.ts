/**
 * Plan de implementación: el documento que se muestra en /plan.
 *
 * Fuente de verdad: `plan/plan.json` en el repo. Se valida con `planDoc` y se sube al servidor con
 * `bash scripts/plan-push.sh` (que usa el CLI `plan import`). La web solo lo lee (GET /api/plan).
 *
 * Fechas: siempre 'AAAA-MM-DD' (día calendario de Argentina, sin hora ni zona horaria).
 */
import { z } from 'zod'
import { ACCENTS } from './types'

export const PLAN_STATUSES = ['pendiente', 'en_curso', 'hecho', 'bloqueado'] as const
export type PlanStatus = (typeof PLAN_STATUSES)[number]

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD')
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'id en minúsculas, números y guiones')
const text = (max: number) => z.string().min(1).max(max)
const accent = z.enum(ACCENTS)
const status = z.enum(PLAN_STATUSES)

/** Fila del timeline (frente de trabajo). */
export const planLane = z.object({
  id,
  label: text(60),
  accent,
})

/** Etapa grande del proyecto (Fase 0, Fase 1…). */
export const planPhase = z.object({
  id,
  /** "Fase 1" */
  short: text(24),
  /** "Núcleo operativo" */
  name: text(80),
  start: isoDate,
  end: isoDate,
  accent,
  /** Qué tiene que quedar funcionando al final de la fase. */
  objective: text(600),
})

/** Tarea / entregable: una barra del timeline. */
export const planItem = z.object({
  id,
  title: text(100),
  /** Qué incluye, en lenguaje de la operación. */
  detail: text(900),
  phase: id,
  lane: id,
  start: isoDate,
  end: isoDate,
  status,
  /** 0–100, solo para 'en_curso' (si falta se toma 50). */
  progress: z.number().int().min(0).max(100).optional(),
  /** Quién lo empuja: Sebigus (desarrollo), Walden (operación) o ambos. */
  owner: z.enum(['sebigus', 'walden', 'ambos']),
  /** 'imprescindible' = sin esto no se arranca en la fecha. */
  priority: z.enum(['imprescindible', 'importante', 'deseable']),
  /** La necesidad que resuelve, idealmente con las palabras de Brian o Valentin. */
  why: text(600).optional(),
})

export const planMilestone = z.object({
  id,
  title: text(100),
  date: isoDate,
  /** hito = objetivo nuestro · evento = fecha externa (CyberMonday) · congelamiento = inicio/fin de ventana sin cambios */
  kind: z.enum(['hito', 'arranque', 'evento', 'congelamiento']),
  status,
  detail: text(600).optional(),
})

/** Cosas que necesitamos de Walden para avanzar. */
export const planAsk = z.object({
  id,
  title: text(120),
  detail: text(600),
  who: z.enum(['brian', 'valentin', 'ambos']),
  due: isoDate.optional(),
  status: z.enum(['pendiente', 'hecho']),
  /** ids de tareas que se traban si esto no está. */
  blocks: z.array(id).max(20).default([]),
})

export const planDecision = z.object({
  date: isoDate,
  title: text(140),
  detail: text(700),
  /** Estado de la decisión: tomada por Walden / propuesta nuestra a confirmar. */
  state: z.enum(['tomada', 'propuesta']),
})

export const planRisk = z.object({
  title: text(120),
  level: z.enum(['alto', 'medio', 'bajo']),
  detail: text(500),
  mitigation: text(500),
})

export const planLogEntry = z.object({
  date: isoDate,
  title: text(140),
  body: text(1200).optional(),
  kind: z.enum(['avance', 'hito', 'decision', 'aviso']),
})

/** "Lo que sabemos" de la operación (sale de la pizarra). */
export const planFact = z.object({
  label: text(60),
  value: text(300),
})

/** Dolor actual → qué tareas del plan lo resuelven. */
export const planPain = z.object({
  title: text(120),
  detail: text(600),
  /** Quién lo contó y dónde, ej. "Valentin · Ecosistema Walden". */
  source: text(120).optional(),
  solvedBy: z.array(id).max(20).default([]),
})

export const planDoc = z.object({
  version: z.literal(1),
  /** ISO 8601 con hora (se muestra "actualizado hace…"). */
  updatedAt: z.string().datetime({ offset: true }),
  title: text(100),
  subtitle: text(400),
  /** Meta principal (fecha del arranque). */
  goal: z.object({ label: text(120), date: isoDate, detail: text(500) }),
  /** Rango que muestra el timeline por defecto ("hasta noviembre"). */
  focus: z.object({ start: isoDate, end: isoDate }),
  phases: z.array(planPhase).min(1).max(20),
  lanes: z.array(planLane).min(1).max(20),
  items: z.array(planItem).max(200),
  milestones: z.array(planMilestone).max(40),
  asks: z.array(planAsk).max(60),
  decisions: z.array(planDecision).max(60),
  risks: z.array(planRisk).max(40),
  facts: z.array(planFact).max(40),
  pains: z.array(planPain).max(40),
  log: z.array(planLogEntry).max(400),
})

export type PlanDoc = z.infer<typeof planDoc>
export type PlanPhase = z.infer<typeof planPhase>
export type PlanLane = z.infer<typeof planLane>
export type PlanItem = z.infer<typeof planItem>
export type PlanMilestone = z.infer<typeof planMilestone>
export type PlanAsk = z.infer<typeof planAsk>
export type PlanDecision = z.infer<typeof planDecision>
export type PlanRisk = z.infer<typeof planRisk>
export type PlanLogEntry = z.infer<typeof planLogEntry>
export type PlanFact = z.infer<typeof planFact>
export type PlanPain = z.infer<typeof planPain>

/** Respuesta de GET /api/plan. `plan` es null si todavía no se cargó ninguno. */
export type PlanResponse = { plan: PlanDoc | null; updatedAt: number | null; updatedBy: string | null }

// ───────────────────────────── Validación cruzada ─────────────────────────────

/** Errores que el schema no ve: referencias rotas, ids repetidos, fechas al revés. Vacío = OK. */
export function planProblems(plan: PlanDoc): string[] {
  const out: string[] = []
  const dup = (kind: string, ids: string[]) => {
    const seen = new Set<string>()
    for (const x of ids) {
      if (seen.has(x)) out.push(`id repetido en ${kind}: ${x}`)
      seen.add(x)
    }
    return seen
  }
  const phases = dup('fases', plan.phases.map((p) => p.id))
  const lanes = dup('filas', plan.lanes.map((l) => l.id))
  const items = dup('tareas', plan.items.map((i) => i.id))
  dup('hitos', plan.milestones.map((m) => m.id))
  dup('pedidos', plan.asks.map((a) => a.id))
  const range = (what: string, start: string, end: string) => {
    if (start > end) out.push(`${what}: empieza (${start}) después de terminar (${end})`)
  }
  range('foco', plan.focus.start, plan.focus.end)
  for (const p of plan.phases) range(`fase ${p.id}`, p.start, p.end)
  for (const i of plan.items) {
    range(`tarea ${i.id}`, i.start, i.end)
    if (!phases.has(i.phase)) out.push(`tarea ${i.id}: fase inexistente "${i.phase}"`)
    if (!lanes.has(i.lane)) out.push(`tarea ${i.id}: fila inexistente "${i.lane}"`)
    if (i.progress !== undefined && i.status !== 'en_curso') out.push(`tarea ${i.id}: progress solo va con status en_curso`)
  }
  for (const a of plan.asks) for (const b of a.blocks) if (!items.has(b)) out.push(`pedido ${a.id}: bloquea una tarea inexistente "${b}"`)
  for (const p of plan.pains) for (const s of p.solvedBy) if (!items.has(s)) out.push(`dolor "${p.title}": tarea inexistente "${s}"`)
  return out
}

// ───────────────────────────── Cálculos ─────────────────────────────

/** Días entre dos fechas AAAA-MM-DD (b - a). */
export function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number)
  const [yb, mb, db] = b.split('-').map(Number)
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000)
}

/** Fecha de hoy en Argentina como AAAA-MM-DD. */
export function todayAR(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(now)
}

/** Cuánto vale una tarea hecha (0–1). */
export function itemDone(i: PlanItem): number {
  if (i.status === 'hecho') return 1
  if (i.status === 'en_curso') return (i.progress ?? 50) / 100
  return 0
}

/** Avance ponderado por duración (días) de un conjunto de tareas, 0–100. */
export function progressOf(items: PlanItem[]): number {
  let total = 0
  let done = 0
  for (const i of items) {
    const w = Math.max(1, daysBetween(i.start, i.end) + 1)
    total += w
    done += w * itemDone(i)
  }
  return total ? Math.round((done / total) * 100) : 0
}
