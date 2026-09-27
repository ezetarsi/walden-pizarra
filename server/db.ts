/**
 * Base de datos SQLite (módulo nativo node:sqlite) en DATA_DIR/walden.db.
 * WAL + foreign_keys + busy_timeout. Migraciones versionadas e idempotentes en meta.schema_version.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import type * as Sqlite from 'node:sqlite'

export type Db = Sqlite.DatabaseSync
export type Row = Record<string, Sqlite.SQLOutputValue>
export type SqlValue = Sqlite.SQLInputValue

export const DB_FILENAME = 'walden.db'

let sqliteModule: typeof Sqlite | null = null

/**
 * Carga node:sqlite de forma perezosa. En algunas versiones de Node (22.x) emite un
 * ExperimentalWarning al cargarse: lo silenciamos SOLO a ese, el resto de warnings pasa igual.
 */
function sqlite(): typeof Sqlite {
  if (sqliteModule) return sqliteModule
  const original = process.emitWarning
  const filtered = function (this: NodeJS.Process, warning: string | Error, ...args: unknown[]): void {
    const msg = typeof warning === 'string' ? warning : warning.message
    const type = typeof args[0] === 'string' ? args[0] : typeof warning === 'string' ? '' : warning.name
    if (/sqlite/i.test(msg) && (type === 'ExperimentalWarning' || /experimental/i.test(msg))) return
    // emitWarning tiene varias sobrecargas; reenviamos los argumentos tal cual.
    ;(original as (...a: unknown[]) => void).call(process, warning, ...args)
  }
  process.emitWarning = filtered as typeof process.emitWarning
  try {
    const require = createRequire(import.meta.url)
    sqliteModule = require('node:sqlite') as typeof Sqlite
  } finally {
    process.emitWarning = original
  }
  return sqliteModule
}

/** Abre (o crea) la base en `dataDir`. Usar ':memory:' como dataDir solo en tests. */
export function openDb(dataDir: string): Db {
  const { DatabaseSync } = sqlite()
  let file = ':memory:'
  if (dataDir !== ':memory:') {
    fs.mkdirSync(dataDir, { recursive: true })
    file = path.join(dataDir, DB_FILENAME)
  }
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: true, timeout: 5000 })
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec('PRAGMA synchronous = NORMAL')
  return db
}

/**
 * Ejecuta `fn` dentro de una transacción (BEGIN IMMEDIATE … COMMIT, ROLLBACK si falla).
 * Si ya hay una transacción abierta, simplemente corre `fn` dentro de ella.
 */
export function tx<T>(db: Db, fn: () => T): T {
  if (db.isTransaction) return fn()
  db.exec('BEGIN IMMEDIATE')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
}

// ───────────────────────────── Meta ─────────────────────────────

export function getMeta(db: Db, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key)
  return row && typeof row.value === 'string' ? row.value : null
}

export function setMeta(db: Db, key: string, value: string): void {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value,
  )
}

// ───────────────────────────── Migraciones ─────────────────────────────

type Migration = { version: number; description: string; sql: string }

/** Agregar migraciones nuevas AL FINAL, con versión creciente. Nunca editar una ya publicada. */
const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: 'Esquema inicial',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER,
        expires_at INTEGER,
        last_seen_at INTEGER,
        user_agent TEXT,
        ip TEXT
      );
      CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);
      CREATE TABLE IF NOT EXISTS boards (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        emoji TEXT NOT NULL DEFAULT '🗺️',
        description TEXT NOT NULL DEFAULT '',
        created_by TEXT,
        created_at INTEGER NOT NULL,
        updated_by TEXT,
        updated_at INTEGER NOT NULL,
        node_count INTEGER NOT NULL DEFAULT 0,
        edge_count INTEGER NOT NULL DEFAULT 0,
        preview_json TEXT NOT NULL DEFAULT '[]',
        deleted_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS boards_list_idx ON boards(deleted_at, updated_at);
      CREATE TABLE IF NOT EXISTS board_docs (
        board_id TEXT PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
        state BLOB NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS snapshots (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        auto INTEGER NOT NULL DEFAULT 0,
        created_by TEXT,
        created_at INTEGER NOT NULL,
        content_json TEXT NOT NULL,
        node_count INTEGER NOT NULL,
        edge_count INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS snapshots_board_idx ON snapshots(board_id, created_at);
    `,
  },
  {
    version: 2,
    description: 'Miniatura de cada versión (así la lista no descarga el contenido entero)',
    sql: `ALTER TABLE snapshots ADD COLUMN preview_json TEXT;`,
  },
  {
    version: 3,
    description: 'Plan de implementación (/plan): el vigente y sus últimas versiones',
    sql: `
      CREATE TABLE IF NOT EXISTS plan (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        updated_by TEXT
      );
      CREATE TABLE IF NOT EXISTS plan_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        updated_by TEXT
      );
    `,
  },
  {
    version: 4,
    description: 'Timeline de desarrollo (/plan, pestaña Desarrollo): el vigente y sus últimas versiones',
    sql: `
      CREATE TABLE IF NOT EXISTS dev_plan (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        updated_by TEXT
      );
      CREATE TABLE IF NOT EXISTS dev_plan_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        updated_by TEXT
      );
    `,
  },
]

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version

/** Aplica las migraciones pendientes. Devuelve la versión final del esquema. */
export function migrate(db: Db): number {
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  const current = Number(getMeta(db, 'schema_version') ?? '0')
  if (current > SCHEMA_VERSION) {
    throw new Error(
      `La base de datos tiene el esquema v${current}, más nuevo que el que entiende este servidor (v${SCHEMA_VERSION}). ` +
        'Actualizá la aplicación.',
    )
  }
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue
    tx(db, () => {
      db.exec(m.sql)
      setMeta(db, 'schema_version', String(m.version))
    })
  }
  return SCHEMA_VERSION
}

// ───────────────────────────── Helpers de lectura ─────────────────────────────

export function asString(v: Sqlite.SQLOutputValue | undefined): string {
  return typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v)
}

export function asNullableString(v: Sqlite.SQLOutputValue | undefined): string | null {
  return typeof v === 'string' ? v : null
}

export function asNumber(v: Sqlite.SQLOutputValue | undefined): number {
  if (typeof v === 'number') return v
  if (typeof v === 'bigint') return Number(v)
  if (typeof v === 'string') return Number(v) || 0
  return 0
}

export function asNullableNumber(v: Sqlite.SQLOutputValue | undefined): number | null {
  return v === null || v === undefined ? null : asNumber(v)
}

export function asBytes(v: Sqlite.SQLOutputValue | undefined): Uint8Array | null {
  return v instanceof Uint8Array ? v : null
}
