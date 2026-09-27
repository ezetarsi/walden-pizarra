/**
 * Timeline de DESARROLLO (/plan, pestaña Desarrollo): lo que construimos nosotros, día a día.
 *
 * Igual que el plan de implementación: se guarda entero como JSON en `dev_plan` (una sola fila, id = 1)
 * y cada carga deja una copia en `dev_plan_history` (quedan las últimas DEV_HISTORY_MAX). Lo carga el
 * CLI (`plan dev import`, que usa scripts/plan-push.sh); la web solo lo lee con GET /api/plan/desarrollo.
 *
 * Al guardar se valida contra el plan de implementación vigente: cada `impl` de una feature tiene que
 * ser una tarea que exista en el plan cargado (si no hay plan cargado, esas referencias no se revisan).
 */
import { devDoc, devProblems, type DevDoc, type DevResponse } from '../shared/dev'
import type { PlanDoc } from '../shared/plan'
import type { Db } from './db'
import { DocStore, issueLines, parseStoredJson, type DocHistoryEntry, type StoredDoc, type WriteResult } from './docstore'
import { consoleLogger, type Logger } from './log'
import { currentPlan } from './plan'

/** Versiones que se guardan en dev_plan_history (las más viejas se borran). */
export const DEV_HISTORY_MAX = 100

export type StoredDev = StoredDoc

export type DevHistoryEntry = DocHistoryEntry

export class DevInvalidError extends Error {
  constructor(readonly problems: string[]) {
    super(`El timeline de desarrollo tiene errores:\n${problems.map((p) => `  • ${p}`).join('\n')}`)
  }
}

const store = new DocStore('dev_plan', DEV_HISTORY_MAX)

const EMPTY: DevResponse = { dev: null, updatedAt: null, updatedBy: null }

/** Última versión inválida que ya avisamos en el log (para no repetir el aviso en cada visita). */
const warnedInvalid = new WeakMap<Db, string>()

/** El timeline vigente tal cual está guardado (sin validar), o null si todavía no se cargó ninguno. */
export function readStoredDev(db: Db): StoredDev | null {
  return store.read(db)
}

/** Lee y valida un JSON guardado. Devuelve el timeline o el motivo por el que no sirve. */
export function parseStoredDev(json: string): { ok: true; dev: DevDoc } | { ok: false; reason: string } {
  const parsed = parseStoredJson(json, devDoc)
  return parsed.ok ? { ok: true, dev: parsed.value } : parsed
}

/** El timeline vigente si hay uno cargado y cumple el formato; si no, null (sin avisar en el log). */
export function currentDev(db: Db): DevDoc | null {
  const stored = store.read(db)
  if (!stored) return null
  const parsed = parseStoredDev(stored.json)
  return parsed.ok ? parsed.dev : null
}

/**
 * Respuesta de GET /api/plan/desarrollo. Si lo guardado no pasa `devDoc` se registra en el log (una vez
 * por versión) y se responde como si no hubiera timeline.
 */
export function getDev(db: Db, log: Logger = consoleLogger): DevResponse {
  const stored = store.read(db)
  if (!stored) return EMPTY
  const parsed = parseStoredDev(stored.json)
  if (!parsed.ok) {
    const key = `${stored.updatedAt}:${stored.json.length}`
    if (warnedInvalid.get(db) !== key) {
      warnedInvalid.set(db, key)
      log.error(`El timeline de desarrollo guardado ${parsed.reason}. La pestaña Desarrollo lo muestra vacío hasta que se cargue uno válido.`)
    }
    return EMPTY
  }
  return { dev: parsed.dev, updatedAt: stored.updatedAt, updatedBy: stored.updatedBy }
}

export type SaveDevResult = WriteResult & {
  /** true si las referencias `impl` se revisaron contra un plan de implementación cargado. */
  implChecked: boolean
}

/**
 * Guarda el timeline como vigente y agrega una copia al historial (conserva las últimas DEV_HISTORY_MAX),
 * todo en una transacción. Lanza DevInvalidError si no pasa `devDoc` o `devProblems` (contra el plan de
 * implementación vigente, si hay uno): la base nunca queda con un timeline roto.
 */
export function saveDev(db: Db, dev: DevDoc, userId: string | null, now: number = Date.now()): SaveDevResult {
  const parsed = devDoc.safeParse(dev)
  if (!parsed.success) throw new DevInvalidError(issueLines(parsed.error))
  const plan = currentPlan(db)
  const problems = devProblems(parsed.data, plan)
  if (problems.length) throw new DevInvalidError(problems)
  return { ...store.write(db, JSON.stringify(parsed.data), userId, now), implChecked: plan !== null }
}

/** Referencias `impl` del timeline que no existen en el plan (para avisar al cargar un plan nuevo). */
export function brokenImplRefs(dev: DevDoc, plan: PlanDoc): { feature: string; impl: string }[] {
  const ids = new Set(plan.items.map((i) => i.id))
  return dev.features.flatMap((f) => f.impl.filter((i) => !ids.has(i)).map((impl) => ({ feature: f.id, impl })))
}

/** Versiones guardadas, de la más nueva a la más vieja. */
export function listDevHistory(db: Db, limit = DEV_HISTORY_MAX): DevHistoryEntry[] {
  return store.listHistory(db, limit)
}

export function countDevHistory(db: Db): number {
  return store.countHistory(db)
}

export function getDevHistoryEntry(db: Db, id: number): DevHistoryEntry | null {
  return store.historyEntry(db, id)
}
