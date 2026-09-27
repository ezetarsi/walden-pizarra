/**
 * Plan de implementación (/plan).
 *
 * Se guarda entero como JSON en la tabla `plan` (una sola fila, id = 1) y cada carga deja una copia en
 * `plan_history` (quedan las últimas PLAN_HISTORY_MAX). Lo carga el CLI (`plan import`, que usa
 * scripts/plan-push.sh); la web solo lo lee con GET /api/plan. No hay endpoint de escritura.
 */
import { planDoc, planProblems, type PlanDoc, type PlanResponse } from '../shared/plan'
import { asNullableString, asNumber, asString, tx, type Db, type Row } from './db'
import { consoleLogger, type Logger } from './log'

/** Versiones que se guardan en plan_history (las más viejas se borran). */
export const PLAN_HISTORY_MAX = 100

export type StoredPlan = {
  json: string
  updatedAt: number
  updatedBy: string | null
}

export type PlanHistoryEntry = StoredPlan & { id: number }

export class PlanInvalidError extends Error {
  constructor(readonly problems: string[]) {
    super(`El plan tiene errores:\n${problems.map((p) => `  • ${p}`).join('\n')}`)
  }
}

const EMPTY: PlanResponse = { plan: null, updatedAt: null, updatedBy: null }

/** Última versión inválida que ya avisamos en el log (para no repetir el aviso en cada visita). */
const warnedInvalid = new WeakMap<Db, string>()

function rowToStored(r: Row): StoredPlan {
  return { json: asString(r.json), updatedAt: asNumber(r.updated_at), updatedBy: asNullableString(r.updated_by) }
}

/** El plan vigente tal cual está guardado (sin validar), o null si todavía no se cargó ninguno. */
export function readStoredPlan(db: Db): StoredPlan | null {
  const r = db.prepare('SELECT json, updated_at, updated_by FROM plan WHERE id = 1').get()
  return r ? rowToStored(r) : null
}

/** Lee y valida un JSON guardado. Devuelve el plan o el motivo por el que no sirve. */
export function parseStoredPlan(json: string): { ok: true; plan: PlanDoc } | { ok: false; reason: string } {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch (err) {
    return { ok: false, reason: `no es un JSON válido (${err instanceof Error ? err.message : String(err)})` }
  }
  const parsed = planDoc.safeParse(raw)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    const where = first?.path.length ? `${first.path.join('.')}: ` : ''
    return { ok: false, reason: `no cumple el formato esperado (${where}${first?.message ?? 'inválido'})` }
  }
  return { ok: true, plan: parsed.data }
}

/**
 * Respuesta de GET /api/plan. Si lo guardado no pasa `planDoc` (por ejemplo, quedó de una versión
 * vieja del formato) se registra en el log y se responde como si no hubiera plan.
 */
export function getPlan(db: Db, log: Logger = consoleLogger): PlanResponse {
  const stored = readStoredPlan(db)
  if (!stored) return EMPTY
  const parsed = parseStoredPlan(stored.json)
  if (!parsed.ok) {
    const key = `${stored.updatedAt}:${stored.json.length}`
    if (warnedInvalid.get(db) !== key) {
      warnedInvalid.set(db, key)
      log.error(`El plan de implementación guardado ${parsed.reason}. La página /plan lo muestra vacío hasta que se cargue uno válido.`)
    }
    return EMPTY
  }
  return { plan: parsed.plan, updatedAt: stored.updatedAt, updatedBy: stored.updatedBy }
}

export type SavePlanResult = {
  /** false si el contenido era idéntico al vigente (no se escribe nada ni se agrega al historial). */
  changed: boolean
  updatedAt: number
}

/**
 * Guarda el plan como vigente y agrega una copia al historial (conserva las últimas PLAN_HISTORY_MAX),
 * todo en una transacción. Lanza PlanInvalidError si el plan no pasa `planDoc` o `planProblems`: así la
 * base nunca queda con un plan roto aunque se llame sin pasar por el CLI.
 */
export function savePlan(db: Db, plan: PlanDoc, userId: string | null, now: number = Date.now()): SavePlanResult {
  const parsed = planDoc.safeParse(plan)
  if (!parsed.success) {
    throw new PlanInvalidError(parsed.error.issues.map((i) => `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`))
  }
  const problems = planProblems(parsed.data)
  if (problems.length) throw new PlanInvalidError(problems)
  const json = JSON.stringify(parsed.data)
  return tx(db, () => {
    const current = readStoredPlan(db)
    if (current && current.json === json) return { changed: false, updatedAt: current.updatedAt }
    db.prepare(
      `INSERT INTO plan (id, json, updated_at, updated_by) VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    ).run(json, now, userId)
    db.prepare('INSERT INTO plan_history (json, updated_at, updated_by) VALUES (?, ?, ?)').run(json, now, userId)
    db.prepare(
      'DELETE FROM plan_history WHERE id <= (SELECT id FROM plan_history ORDER BY id DESC LIMIT 1 OFFSET ?)',
    ).run(PLAN_HISTORY_MAX)
    return { changed: true, updatedAt: now }
  })
}

/** Versiones guardadas, de la más nueva a la más vieja. */
export function listPlanHistory(db: Db, limit = PLAN_HISTORY_MAX): PlanHistoryEntry[] {
  return db
    .prepare('SELECT id, json, updated_at, updated_by FROM plan_history ORDER BY id DESC LIMIT ?')
    .all(Math.max(1, Math.min(limit, PLAN_HISTORY_MAX)))
    .map((r) => ({ id: asNumber(r.id), ...rowToStored(r) }))
}

export function countPlanHistory(db: Db): number {
  return asNumber(db.prepare('SELECT COUNT(*) AS n FROM plan_history').get()?.n)
}

export function getPlanHistoryEntry(db: Db, id: number): PlanHistoryEntry | null {
  const r = db.prepare('SELECT id, json, updated_at, updated_by FROM plan_history WHERE id = ?').get(id)
  return r ? { id: asNumber(r.id), ...rowToStored(r) } : null
}
