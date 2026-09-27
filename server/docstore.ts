/**
 * Documentos JSON "de a uno" con historial, cargados por consola y leídos por la web:
 *   - plan      → plan de implementación (shared/plan.ts)
 *   - dev_plan  → timeline de desarrollo (shared/dev.ts)
 *
 * Cada uno tiene una tabla con la fila vigente (id = 1) y otra `<tabla>_history` con las últimas cargas.
 * Los nombres de tabla no pueden ir como parámetros de SQL: por eso solo se aceptan los de DOC_TABLES
 * (el tipo lo garantiza al compilar y el constructor lo revisa en tiempo de ejecución).
 */
import type { z } from 'zod'
import { asNullableString, asNumber, asString, tx, type Db, type Row } from './db'

export const DOC_TABLES = ['plan', 'dev_plan'] as const
export type DocTable = (typeof DOC_TABLES)[number]

export type StoredDoc = {
  json: string
  updatedAt: number
  updatedBy: string | null
}

export type DocHistoryEntry = StoredDoc & { id: number }

export type WriteResult = {
  /** false si el contenido era idéntico al vigente (no se escribe nada ni se agrega al historial). */
  changed: boolean
  updatedAt: number
}

function rowToStored(r: Row): StoredDoc {
  return { json: asString(r.json), updatedAt: asNumber(r.updated_at), updatedBy: asNullableString(r.updated_by) }
}

export class DocStore {
  private readonly history: string

  constructor(
    readonly table: DocTable,
    readonly historyMax: number,
  ) {
    if (!DOC_TABLES.includes(table)) throw new Error(`Tabla de documentos desconocida: ${String(table)}`)
    this.history = `${table}_history`
  }

  /** El documento vigente tal cual está guardado (sin validar), o null si todavía no se cargó ninguno. */
  read(db: Db): StoredDoc | null {
    const r = db.prepare(`SELECT json, updated_at, updated_by FROM ${this.table} WHERE id = 1`).get()
    return r ? rowToStored(r) : null
  }

  /**
   * Guarda `json` como vigente y agrega una copia al historial (conserva las últimas `historyMax`), todo
   * en una transacción. Si es idéntico al vigente no toca nada. Validar ANTES de llamar.
   */
  write(db: Db, json: string, userId: string | null, now: number): WriteResult {
    return tx(db, () => {
      const current = this.read(db)
      if (current && current.json === json) return { changed: false, updatedAt: current.updatedAt }
      db.prepare(
        `INSERT INTO ${this.table} (id, json, updated_at, updated_by) VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
      ).run(json, now, userId)
      db.prepare(`INSERT INTO ${this.history} (json, updated_at, updated_by) VALUES (?, ?, ?)`).run(json, now, userId)
      db.prepare(
        `DELETE FROM ${this.history} WHERE id <= (SELECT id FROM ${this.history} ORDER BY id DESC LIMIT 1 OFFSET ?)`,
      ).run(this.historyMax)
      return { changed: true, updatedAt: now }
    })
  }

  /** Versiones guardadas, de la más nueva a la más vieja. */
  listHistory(db: Db, limit = this.historyMax): DocHistoryEntry[] {
    return db
      .prepare(`SELECT id, json, updated_at, updated_by FROM ${this.history} ORDER BY id DESC LIMIT ?`)
      .all(Math.max(1, Math.min(limit, this.historyMax)))
      .map((r) => ({ id: asNumber(r.id), ...rowToStored(r) }))
  }

  countHistory(db: Db): number {
    return asNumber(db.prepare(`SELECT COUNT(*) AS n FROM ${this.history}`).get()?.n)
  }

  historyEntry(db: Db, id: number): DocHistoryEntry | null {
    const r = db.prepare(`SELECT id, json, updated_at, updated_by FROM ${this.history} WHERE id = ?`).get(id)
    return r ? { id: asNumber(r.id), ...rowToStored(r) } : null
  }
}

/** Lee y valida un JSON guardado contra `schema`. Devuelve el documento o el motivo por el que no sirve. */
export function parseStoredJson<S extends z.ZodType>(
  json: string,
  schema: S,
): { ok: true; value: z.output<S> } | { ok: false; reason: string } {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch (err) {
    return { ok: false, reason: `no es un JSON válido (${err instanceof Error ? err.message : String(err)})` }
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    const where = first?.path.length ? `${first.path.join('.')}: ` : ''
    return { ok: false, reason: `no cumple el formato esperado (${where}${first?.message ?? 'inválido'})` }
  }
  return { ok: true, value: parsed.data }
}

/** Errores de zod como líneas "ruta: mensaje". */
export function issueLines(error: z.ZodError): string[] {
  return error.issues.map((i) => `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`)
}
