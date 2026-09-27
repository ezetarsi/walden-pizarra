/**
 * Plan de implementación (/plan).
 *
 * Se guarda entero como JSON en la tabla `plan` (una sola fila, id = 1) y cada carga deja una copia en
 * `plan_history` (quedan las últimas PLAN_HISTORY_MAX). Lo carga el CLI (`plan import`, que usa
 * scripts/plan-push.sh); la web solo lo lee con GET /api/plan. No hay endpoint de escritura.
 * El guardado con historial es el mismo que el del timeline de desarrollo (server/docstore.ts).
 */
import { planDoc, planProblems, type PlanDoc, type PlanResponse } from '../shared/plan'
import type { Db } from './db'
import { DocStore, issueLines, parseStoredJson, type DocHistoryEntry, type StoredDoc, type WriteResult } from './docstore'
import { consoleLogger, type Logger } from './log'

/** Versiones que se guardan en plan_history (las más viejas se borran). */
export const PLAN_HISTORY_MAX = 100

export type StoredPlan = StoredDoc

export type PlanHistoryEntry = DocHistoryEntry

export class PlanInvalidError extends Error {
  constructor(readonly problems: string[]) {
    super(`El plan tiene errores:\n${problems.map((p) => `  • ${p}`).join('\n')}`)
  }
}

const store = new DocStore('plan', PLAN_HISTORY_MAX)

const EMPTY: PlanResponse = { plan: null, updatedAt: null, updatedBy: null }

/** Última versión inválida que ya avisamos en el log (para no repetir el aviso en cada visita). */
const warnedInvalid = new WeakMap<Db, string>()

/** El plan vigente tal cual está guardado (sin validar), o null si todavía no se cargó ninguno. */
export function readStoredPlan(db: Db): StoredPlan | null {
  return store.read(db)
}

/** Lee y valida un JSON guardado. Devuelve el plan o el motivo por el que no sirve. */
export function parseStoredPlan(json: string): { ok: true; plan: PlanDoc } | { ok: false; reason: string } {
  const parsed = parseStoredJson(json, planDoc)
  return parsed.ok ? { ok: true, plan: parsed.value } : parsed
}

/** El plan vigente si hay uno cargado y cumple el formato; si no, null (sin avisar en el log). */
export function currentPlan(db: Db): PlanDoc | null {
  const stored = store.read(db)
  if (!stored) return null
  const parsed = parseStoredPlan(stored.json)
  return parsed.ok ? parsed.plan : null
}

/**
 * Respuesta de GET /api/plan. Si lo guardado no pasa `planDoc` (por ejemplo, quedó de una versión
 * vieja del formato) se registra en el log y se responde como si no hubiera plan.
 */
export function getPlan(db: Db, log: Logger = consoleLogger): PlanResponse {
  const stored = store.read(db)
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

export type SavePlanResult = WriteResult

/**
 * Guarda el plan como vigente y agrega una copia al historial (conserva las últimas PLAN_HISTORY_MAX),
 * todo en una transacción. Lanza PlanInvalidError si el plan no pasa `planDoc` o `planProblems`: así la
 * base nunca queda con un plan roto aunque se llame sin pasar por el CLI.
 *
 * No se niega si deja referencias rotas en el timeline de desarrollo (sus `impl`): el orden normal es
 * cargar primero el plan y después el timeline (scripts/plan-push.sh), y el CLI avisa si quedó algo roto.
 */
export function savePlan(db: Db, plan: PlanDoc, userId: string | null, now: number = Date.now()): SavePlanResult {
  const parsed = planDoc.safeParse(plan)
  if (!parsed.success) throw new PlanInvalidError(issueLines(parsed.error))
  const problems = planProblems(parsed.data)
  if (problems.length) throw new PlanInvalidError(problems)
  return store.write(db, JSON.stringify(parsed.data), userId, now)
}

/** Versiones guardadas, de la más nueva a la más vieja. */
export function listPlanHistory(db: Db, limit = PLAN_HISTORY_MAX): PlanHistoryEntry[] {
  return store.listHistory(db, limit)
}

export function countPlanHistory(db: Db): number {
  return store.countHistory(db)
}

export function getPlanHistoryEntry(db: Db, id: number): PlanHistoryEntry | null {
  return store.historyEntry(db, id)
}
