/**
 * Versiones (snapshots) de una pizarra: copia del contenido en JSON, manuales o automáticas.
 */
import type { BoardContent, SnapshotMeta } from '../shared/types'
import { newId } from '../shared/defaults'
import { computePreview } from '../shared/yboard'
import { parsePreview } from './boards'
import { asNullableString, asNumber, asString, tx, type Db, type Row } from './db'

export const SNAPSHOT_LABEL_MAX = 80
export const DEFAULT_SNAPSHOT_LABEL = 'Versión guardada'
export const AUTO_SNAPSHOT_LABEL = 'Guardado automático'
/** Cuántas versiones automáticas se conservan por pizarra. */
export const AUTO_SNAPSHOTS_KEEP = 60
export const SNAPSHOTS_LIST_MAX = 100
/** Tope de versiones manuales por pizarra (las automáticas se podan solas). */
export const MANUAL_SNAPSHOTS_MAX = 500
/** Tamaño máximo del contenido de una versión (JSON). */
export const SNAPSHOT_MAX_BYTES = 5 * 1024 * 1024
/** Tope de formas de la miniatura de cada versión. */
export const SNAPSHOT_PREVIEW_MAX = 200

/** El contenido supera SNAPSHOT_MAX_BYTES: no se guarda la versión. */
export class SnapshotTooLargeError extends Error {
  constructor(readonly bytes: number) {
    super(`La versión ocupa ${bytes} bytes (máximo ${SNAPSHOT_MAX_BYTES})`)
  }
}

function rowToMeta(r: Row): SnapshotMeta {
  const meta: SnapshotMeta = {
    id: asString(r.id),
    boardId: asString(r.board_id),
    label: asString(r.label),
    auto: asNumber(r.auto) !== 0,
    createdBy: asNullableString(r.created_by),
    createdAt: asNumber(r.created_at),
    nodeCount: asNumber(r.node_count),
    edgeCount: asNumber(r.edge_count),
  }
  // Versiones viejas no tienen miniatura guardada: el cliente la calcula bajando el contenido.
  if (typeof r.preview_json === 'string') meta.preview = parsePreview(r.preview_json)
  return meta
}

const META_COLUMNS = 'id, board_id, label, auto, created_by, created_at, node_count, edge_count, preview_json'

export type CreateSnapshotInput = {
  boardId: string
  label: string
  auto: boolean
  createdBy: string | null
  content: BoardContent
  now?: number
}

export function createSnapshot(db: Db, input: CreateSnapshotInput): SnapshotMeta {
  const id = newId('s')
  const now = input.now ?? Date.now()
  const label = Array.from(input.label.trim() || DEFAULT_SNAPSHOT_LABEL).slice(0, SNAPSHOT_LABEL_MAX).join('')
  const contentJson = JSON.stringify(input.content)
  const bytes = Buffer.byteLength(contentJson)
  if (bytes > SNAPSHOT_MAX_BYTES) throw new SnapshotTooLargeError(bytes)
  const preview = computePreview(input.content, SNAPSHOT_PREVIEW_MAX)
  tx(db, () => {
    db.prepare(
      `INSERT INTO snapshots (id, board_id, label, auto, created_by, created_at, content_json, node_count, edge_count, preview_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.boardId,
      label,
      input.auto ? 1 : 0,
      input.createdBy,
      now,
      contentJson,
      input.content.nodes.length,
      input.content.edges.length,
      JSON.stringify(preview),
    )
    if (input.auto) pruneAutoSnapshots(db, input.boardId)
  })
  return {
    id,
    boardId: input.boardId,
    label,
    auto: input.auto,
    createdBy: input.createdBy,
    createdAt: now,
    nodeCount: input.content.nodes.length,
    edgeCount: input.content.edges.length,
    preview,
  }
}

/** Versiones de la pizarra, más nuevas primero (máx. 100). */
export function listSnapshots(db: Db, boardId: string, limit = SNAPSHOTS_LIST_MAX): SnapshotMeta[] {
  return db
    .prepare(`SELECT ${META_COLUMNS} FROM snapshots WHERE board_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`)
    .all(boardId, limit)
    .map(rowToMeta)
}

export function getSnapshot(db: Db, boardId: string, snapshotId: string): { snapshot: SnapshotMeta; content: BoardContent } | null {
  const r = db.prepare(`SELECT ${META_COLUMNS}, content_json FROM snapshots WHERE board_id = ? AND id = ?`).get(boardId, snapshotId)
  if (!r) return null
  let content: BoardContent = { nodes: [], edges: [] }
  try {
    const parsed = JSON.parse(asString(r.content_json)) as Partial<BoardContent>
    content = {
      nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
    }
  } catch {
    /* snapshot corrupto: devolvemos vacío */
  }
  return { snapshot: rowToMeta(r), content }
}

export function countManualSnapshots(db: Db, boardId: string): number {
  const r = db.prepare('SELECT COUNT(*) AS n FROM snapshots WHERE board_id = ? AND auto = 0').get(boardId)
  return r ? asNumber(r.n) : 0
}

/** Último snapshot automático (fecha + contenido serializado), para decidir si hace falta otro. */
export function lastAutoSnapshot(db: Db, boardId: string): { createdAt: number; contentJson: string } | null {
  const r = db
    .prepare('SELECT created_at, content_json FROM snapshots WHERE board_id = ? AND auto = 1 ORDER BY created_at DESC, rowid DESC LIMIT 1')
    .get(boardId)
  return r ? { createdAt: asNumber(r.created_at), contentJson: asString(r.content_json) } : null
}

/** Conserva solo los últimos `keep` snapshots automáticos de la pizarra. */
export function pruneAutoSnapshots(db: Db, boardId: string, keep = AUTO_SNAPSHOTS_KEEP): number {
  const r = db
    .prepare(
      `DELETE FROM snapshots WHERE board_id = ? AND auto = 1 AND id NOT IN (
         SELECT id FROM snapshots WHERE board_id = ? AND auto = 1 ORDER BY created_at DESC, rowid DESC LIMIT ?
       )`,
    )
    .run(boardId, boardId, keep)
  return Number(r.changes)
}
