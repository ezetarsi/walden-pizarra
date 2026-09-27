/**
 * Pizarras: metadatos (tabla boards) + estado Yjs (tabla board_docs).
 */
import fs from 'node:fs'
import path from 'node:path'
import * as Y from 'yjs'
import type { BoardContent, BoardSummary, PreviewShape } from '../shared/types'
import { computePreview, readContent, replaceContent, SERVER_ORIGIN } from '../shared/yboard'
import { isAccent, isNodeKind, newId } from '../shared/defaults'
import { asBytes, asNullableNumber, asNullableString, asNumber, asString, tx, type Db, type Row } from './db'
import type { Logger } from './log'

export const DEFAULT_EMOJI = '🗺️'
export const BOARD_NAME_MAX = 80
export const BOARD_EMOJI_MAX = 16
export const BOARD_DESCRIPTION_MAX = 280
/** Formato aceptado para ids de pizarra en rutas (newId() genera [0-9a-z]{12}). */
export const BOARD_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

export type BoardRow = {
  id: string
  name: string
  emoji: string
  description: string
  createdBy: string | null
  createdAt: number
  updatedBy: string | null
  updatedAt: number
  nodeCount: number
  edgeCount: number
  previewJson: string
  deletedAt: number | null
}

function rowToBoard(r: Row): BoardRow {
  return {
    id: asString(r.id),
    name: asString(r.name),
    emoji: asString(r.emoji) || DEFAULT_EMOJI,
    description: asString(r.description),
    createdBy: asNullableString(r.created_by),
    createdAt: asNumber(r.created_at),
    updatedBy: asNullableString(r.updated_by),
    updatedAt: asNumber(r.updated_at),
    nodeCount: asNumber(r.node_count),
    edgeCount: asNumber(r.edge_count),
    previewJson: asString(r.preview_json) || '[]',
    deletedAt: asNullableNumber(r.deleted_at),
  }
}

function isPreviewShape(s: unknown): s is PreviewShape {
  if (!s || typeof s !== 'object') return false
  const o = s as Record<string, unknown>
  return (
    isNodeKind(o.kind) &&
    isAccent(o.accent) &&
    [o.x, o.y, o.w, o.h].every((n) => typeof n === 'number' && Number.isFinite(n))
  )
}

/** Miniatura guardada. Se filtra por si quedó algo escrito antes de sanear computePreview. */
export function parsePreview(json: string): PreviewShape[] {
  try {
    const v: unknown = JSON.parse(json)
    return Array.isArray(v) ? v.filter(isPreviewShape) : []
  } catch {
    return []
  }
}

export function toSummary(b: BoardRow, activeUsers: string[] = []): BoardSummary {
  return {
    id: b.id,
    name: b.name,
    emoji: b.emoji,
    description: b.description,
    createdBy: b.createdBy,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
    updatedBy: b.updatedBy,
    nodeCount: b.nodeCount,
    edgeCount: b.edgeCount,
    preview: parsePreview(b.previewJson),
    activeUsers,
  }
}

/** Pizarras no borradas, más recientes primero. */
export function listBoards(db: Db): BoardRow[] {
  return db
    .prepare('SELECT * FROM boards WHERE deleted_at IS NULL ORDER BY updated_at DESC, created_at DESC')
    .all()
    .map(rowToBoard)
}

/** Pizarra por id (por defecto solo si no está borrada). */
export function getBoard(db: Db, id: string, opts: { includeDeleted?: boolean } = {}): BoardRow | null {
  const r = db.prepare('SELECT * FROM boards WHERE id = ?').get(id)
  if (!r) return null
  const b = rowToBoard(r)
  if (b.deletedAt !== null && !opts.includeDeleted) return null
  return b
}

// ───────────────────────────── Estado Yjs ─────────────────────────────

export function loadBoardState(db: Db, boardId: string): Uint8Array | null {
  const r = db.prepare('SELECT state FROM board_docs WHERE board_id = ?').get(boardId)
  return r ? asBytes(r.state) : null
}

/** Y.Doc armado a partir del estado guardado (vacío si no hay). */
export function loadBoardDoc(db: Db, boardId: string): Y.Doc {
  const doc = new Y.Doc()
  const state = loadBoardState(db, boardId)
  if (state && state.length) Y.applyUpdate(doc, state, SERVER_ORIGIN)
  return doc
}

export function loadBoardContent(db: Db, boardId: string): BoardContent {
  const doc = loadBoardDoc(db, boardId)
  try {
    return readContent(doc)
  } finally {
    doc.destroy()
  }
}

export type ContentSummary = { nodeCount: number; edgeCount: number; previewJson: string }

export function summarizeContent(content: BoardContent): ContentSummary {
  return {
    nodeCount: content.nodes.length,
    edgeCount: content.edges.length,
    previewJson: JSON.stringify(computePreview(content)),
  }
}

export function saveBoardState(db: Db, boardId: string, state: Uint8Array, now = Date.now()): void {
  db.prepare(
    `INSERT INTO board_docs (board_id, state, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(board_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`,
  ).run(boardId, state, now)
}

/** Actualiza contadores + miniatura y marca la pizarra como editada por `userId`. */
export function touchBoardContent(db: Db, boardId: string, summary: ContentSummary, userId: string | null, now = Date.now()): void {
  db.prepare(
    `UPDATE boards SET updated_at = ?, updated_by = COALESCE(?, updated_by), node_count = ?, edge_count = ?, preview_json = ?
     WHERE id = ?`,
  ).run(now, userId, summary.nodeCount, summary.edgeCount, summary.previewJson, boardId)
}

// ───────────────────────────── Alta / baja / modificación ─────────────────────────────

export type CreateBoardInput = {
  name: string
  emoji?: string
  description?: string
  createdBy: string | null
  /** Contenido inicial (plantilla). Se ignora si viene `state`. */
  content?: BoardContent
  /** Estado Yjs inicial (duplicar). */
  state?: Uint8Array
  id?: string
  now?: number
}

/** Crea la pizarra + su documento Yjs en una transacción. */
export function createBoard(db: Db, input: CreateBoardInput): BoardRow {
  const id = input.id ?? newId()
  const now = input.now ?? Date.now()

  let state: Uint8Array
  let content: BoardContent
  const doc = new Y.Doc()
  try {
    if (input.state && input.state.length) {
      Y.applyUpdate(doc, input.state, SERVER_ORIGIN)
    } else if (input.content) {
      replaceContent(doc, input.content, SERVER_ORIGIN)
    }
    // Nombre/emoji "en vivo" que muestra la barra superior del lienzo.
    doc.transact(() => {
      const meta = doc.getMap<unknown>('meta')
      meta.set('name', clip(input.name, BOARD_NAME_MAX))
      meta.set('emoji', clip(input.emoji || DEFAULT_EMOJI, BOARD_EMOJI_MAX))
    }, SERVER_ORIGIN)
    state = Y.encodeStateAsUpdate(doc)
    content = readContent(doc)
  } finally {
    doc.destroy()
  }
  const summary = summarizeContent(content)

  tx(db, () => {
    db.prepare(
      `INSERT INTO boards (id, name, emoji, description, created_by, created_at, updated_by, updated_at,
                           node_count, edge_count, preview_json, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    ).run(
      id,
      clip(input.name, BOARD_NAME_MAX),
      clip(input.emoji || DEFAULT_EMOJI, BOARD_EMOJI_MAX),
      clip(input.description ?? '', BOARD_DESCRIPTION_MAX),
      input.createdBy,
      now,
      input.createdBy,
      now,
      summary.nodeCount,
      summary.edgeCount,
      summary.previewJson,
    )
    saveBoardState(db, id, state, now)
  })
  const created = getBoard(db, id)
  if (!created) throw new Error('No se pudo crear la pizarra')
  return created
}

export type BoardMetaPatch = { name?: string; emoji?: string; description?: string }

export function updateBoardMeta(db: Db, id: string, patch: BoardMetaPatch, userId: string, now = Date.now()): BoardRow | null {
  const current = getBoard(db, id)
  if (!current) return null
  const next = {
    name: patch.name !== undefined ? clip(patch.name, BOARD_NAME_MAX) : current.name,
    emoji: patch.emoji !== undefined ? clip(patch.emoji || DEFAULT_EMOJI, BOARD_EMOJI_MAX) : current.emoji,
    description: patch.description !== undefined ? clip(patch.description, BOARD_DESCRIPTION_MAX) : current.description,
  }
  const changed = next.name !== current.name || next.emoji !== current.emoji || next.description !== current.description
  if (!changed) return current
  db.prepare('UPDATE boards SET name = ?, emoji = ?, description = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(
    next.name,
    next.emoji,
    next.description,
    now,
    userId,
    id,
  )
  return getBoard(db, id)
}

/** Borrado lógico. Devuelve false si no existía (o ya estaba borrada). */
export function softDeleteBoard(db: Db, id: string, now = Date.now()): boolean {
  const r = db.prepare('UPDATE boards SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, id)
  return Number(r.changes) > 0
}

/** "Nombre (copia)" sin pasarse de 80 caracteres. */
export function copyName(name: string): string {
  const suffix = ' (copia)'
  const chars = Array.from(name)
  const room = BOARD_NAME_MAX - suffix.length
  const base = chars.length > room ? chars.slice(0, room).join('').trimEnd() : name
  return base + suffix
}

// ───────────────────────────── Rescate ─────────────────────────────

/** Subcarpeta de DATA_DIR donde el servidor vuelca documentos que no pudo guardar al apagarse. */
export const RESCUE_DIRNAME = 'rescate'
const RESCUE_FILE_RE = /^([A-Za-z0-9_-]{1,64})-\d+\.yjs$/

/**
 * Mezcla en la base los documentos rescatados (DATA_DIR/rescate/<boardId>-<ts>.yjs) que dejó un
 * apagado con la base caída. Mezclar updates de Yjs es seguro (CRDT): no se pisa nada guardado.
 * Los archivos aplicados se borran; los que fallan quedan para revisarlos a mano.
 */
export function recoverRescuedStates(db: Db, dataDir: string, log: Logger): number {
  if (dataDir === ':memory:') return 0
  const dir = path.join(dataDir, RESCUE_DIRNAME)
  let files: string[]
  try {
    files = fs.readdirSync(dir).filter((f) => RESCUE_FILE_RE.test(f)).sort()
  } catch {
    return 0
  }
  let recovered = 0
  for (const file of files) {
    const full = path.join(dir, file)
    const boardId = RESCUE_FILE_RE.exec(file)![1]
    try {
      if (!getBoard(db, boardId, { includeDeleted: true })) {
        log.warn(`Rescate ${full}: la pizarra ${boardId} ya no existe; se deja el archivo sin aplicar`)
        continue
      }
      const rescued = new Uint8Array(fs.readFileSync(full))
      const saved = loadBoardState(db, boardId)
      const merged = saved && saved.length ? Y.mergeUpdates([saved, rescued]) : rescued
      const doc = new Y.Doc()
      let content: BoardContent
      try {
        Y.applyUpdate(doc, merged, SERVER_ORIGIN)
        content = readContent(doc)
      } finally {
        doc.destroy()
      }
      const now = Date.now()
      tx(db, () => {
        saveBoardState(db, boardId, merged, now)
        touchBoardContent(db, boardId, summarizeContent(content), null, now)
      })
      fs.rmSync(full, { force: true })
      recovered++
      log.info(`🛟 Se recuperaron cambios sin guardar de la pizarra ${boardId} (${file})`)
    } catch (err) {
      log.error(`No se pudo aplicar el rescate ${full}`, err)
    }
  }
  return recovered
}

/** Recorta por caracteres (no por unidades UTF-16) para no partir emojis. */
export function clip(s: string, max: number): string {
  const chars = Array.from(s)
  return chars.length > max ? chars.slice(0, max).join('') : s
}
