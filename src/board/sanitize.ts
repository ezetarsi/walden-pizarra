/**
 * Validación de contenido que entra "de afuera" al Y.Doc compartido: archivos importados y
 * JSON pegado desde el portapapeles (que puede venir de cualquier página).
 *
 * Nada se copia tal cual: cada tipo de nodo tiene su lista de campos permitidos, con tipos,
 * largos y rangos acotados (los mismos topes que la UI). Lo que no cumple se descarta. Así un
 * archivo editado a mano o un portapapeles raro no puede romper la pizarra de todos.
 */
import {
  ACCENTS,
  EDGE_KINDS,
  EDGE_PATHS,
  HANDLE_IDS,
  ICON_KEYS,
  NODE_KINDS,
  NOTE_VARIANTS,
  PRIORITIES,
  SYSTEM_STATUSES,
  TEXT_SIZES,
  type BoardContent,
  type EdgeData,
  type NodeComment,
  type NodeKind,
  type StoredEdge,
  type StoredNode,
  type WNodeData,
} from '@shared/types'
import { DEFAULT_NODE_SIZE, DEFAULT_TITLES, isElementId } from '@shared/defaults'

export const MAX_NODES = 5000
export const MAX_EDGES = 10000
/** Tope del contenido serializado (debajo del límite de mensaje del WebSocket del servidor). */
export const MAX_CONTENT_BYTES = 10 * 1024 * 1024

const LIMITS = {
  title: 200,
  textTitle: 2000,
  description: 4000,
  role: 120,
  link: 2000,
  tag: 40,
  tags: 30,
  comment: 2000,
  comments: 500,
  votes: 100,
  edgeLabel: 80,
  edgeNote: 2000,
  userId: 64,
} as const

/** Coordenadas y tamaños razonables (evita valores gigantes que rompen el encuadre). */
const MAX_COORD = 1_000_000
const MAX_SIZE = 20_000
const MIN_SIZE = 40

export type ValidateOptions = {
  /**
   * ids de usuarios reales. Si se pasa, `owner`, `userId`, votos y comentarios de usuarios
   * desconocidos se descartan.
   */
  userIds?: ReadonlySet<string>
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function finite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function oneOf<T extends string>(list: readonly T[], v: unknown): T | undefined {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : undefined
}

function text(v: unknown, max: number): string | undefined {
  return typeof v === 'string' ? v.slice(0, max) : undefined
}

function clampInt(v: unknown, min: number, max: number): number | undefined {
  return finite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined
}

/** Ids de nodos, aristas y comentarios: mismo formato que newId (/^[A-Za-z0-9_-]{1,64}$/). */
function safeId(v: unknown): string | undefined {
  return isElementId(v) ? v : undefined
}

function userRef(v: unknown, opts: ValidateOptions): string | undefined {
  if (typeof v !== 'string' || !v || v.length > LIMITS.userId) return undefined
  if (opts.userIds && !opts.userIds.has(v)) return undefined
  return v
}

/** Lista de textos cortos, sin vacíos ni repetidos. */
function stringList(v: unknown, maxItems: number, maxLen: number): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: string[] = []
  const seen = new Set<string>()
  for (const x of v) {
    if (typeof x !== 'string') continue
    const t = x.trim().slice(0, maxLen)
    const k = t.toLowerCase()
    if (!t || seen.has(k)) continue
    seen.add(k)
    out.push(t)
    if (out.length >= maxItems) break
  }
  return out
}

/** Solo http(s) o mailto; sin esquema se toma como web. Cualquier otro esquema se descarta. */
function safeLink(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const s = v.trim()
  if (!s || s.length > LIMITS.link) return undefined
  if (/^(https?:|mailto:)/i.test(s)) return s
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return undefined
  return s
}

function votes(v: unknown, opts: ValidateOptions): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out = Array.from(new Set(v.map((x) => userRef(x, opts)).filter((x): x is string => !!x))).slice(0, LIMITS.votes)
  return out.length ? out : undefined
}

function comments(v: unknown, opts: ValidateOptions): NodeComment[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: NodeComment[] = []
  const ids = new Set<string>()
  for (const c of v) {
    if (!isObj(c)) continue
    const id = safeId(c.id)
    const userId = userRef(c.userId, opts)
    const t = text(c.text, LIMITS.comment)?.trim()
    if (!id || ids.has(id) || !userId || !t || !finite(c.createdAt)) continue
    ids.add(id)
    out.push({ id, userId, text: t, createdAt: c.createdAt })
    if (out.length >= LIMITS.comments) break
  }
  return out.length ? out : undefined
}

/** Quita claves undefined (en Yjs no se guardan). */
function compact<T extends Record<string, unknown>>(o: T): T {
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]
  return o
}

/** `data` de un nodo: solo los campos conocidos del tipo, con valores válidos. */
export function sanitizeNodeData(kind: NodeKind, raw: unknown, opts: ValidateOptions = {}): WNodeData {
  const d = isObj(raw) ? raw : {}
  const title = text(d.title, kind === 'text' ? LIMITS.textTitle : LIMITS.title) ?? DEFAULT_TITLES[kind]
  const base: Record<string, unknown> = {
    kind,
    title,
    description: text(d.description, LIMITS.description),
    accent: oneOf(ACCENTS, d.accent),
    tags: stringList(d.tags, LIMITS.tags, LIMITS.tag),
    priority: oneOf(PRIORITIES, d.priority),
    owner: userRef(d.owner, opts),
    votes: votes(d.votes, opts),
    comments: comments(d.comments, opts),
    link: safeLink(d.link),
    createdBy: userRef(d.createdBy, opts),
    createdAt: finite(d.createdAt) ? d.createdAt : undefined,
    updatedBy: userRef(d.updatedBy, opts),
    updatedAt: finite(d.updatedAt) ? d.updatedAt : undefined,
  }
  if (Array.isArray(base.tags) && !base.tags.length) base.tags = undefined
  switch (kind) {
    case 'system':
      base.status = oneOf(SYSTEM_STATUSES, d.status) ?? 'nuevo'
      base.icon = oneOf(ICON_KEYS, d.icon)
      base.capabilities = stringList(d.capabilities, LIMITS.tags, LIMITS.tag)
      break
    case 'note':
      base.variant = oneOf(NOTE_VARIANTS, d.variant) ?? 'idea'
      break
    case 'module':
      base.icon = oneOf(ICON_KEYS, d.icon)
      base.progress = clampInt(d.progress, 0, 100)
      break
    case 'actor':
      base.role = text(d.role, LIMITS.role)
      base.userId = userRef(d.userId, opts)
      break
    case 'zone':
      base.order = clampInt(d.order, 0, 999)
      break
    case 'text':
      base.size = oneOf(TEXT_SIZES, d.size) ?? 'lg'
      break
    default:
      break
  }
  return compact(base) as WNodeData
}

export function sanitizeNode(raw: unknown, opts: ValidateOptions = {}): StoredNode | null {
  if (!isObj(raw)) return null
  const id = safeId(raw.id)
  const kind = oneOf(NODE_KINDS, raw.type)
  if (!id || !kind) return null
  const pos = raw.position
  if (!isObj(pos) || !finite(pos.x) || !finite(pos.y)) return null
  const node: StoredNode = {
    id,
    type: kind,
    position: { x: clampInt(pos.x, -MAX_COORD, MAX_COORD)!, y: clampInt(pos.y, -MAX_COORD, MAX_COORD)! },
    data: sanitizeNodeData(kind, raw.data, opts),
  }
  if (finite(raw.width) && raw.width > 0) node.width = clampInt(raw.width, MIN_SIZE, MAX_SIZE)
  if (kind === 'zone') {
    node.width = node.width ?? DEFAULT_NODE_SIZE.zone.w
    node.height = finite(raw.height) && raw.height > 0 ? clampInt(raw.height, MIN_SIZE, MAX_SIZE) : DEFAULT_NODE_SIZE.zone.h
  }
  if (finite(raw.zIndex)) node.zIndex = clampInt(raw.zIndex, -100_000, 100_000)
  return node
}

export function sanitizeEdge(raw: unknown, opts: ValidateOptions = {}): StoredEdge | null {
  if (!isObj(raw)) return null
  const id = safeId(raw.id)
  const source = safeId(raw.source)
  const target = safeId(raw.target)
  if (!id || !source || !target || source === target) return null
  const d = isObj(raw.data) ? raw.data : {}
  const data = compact({
    kind: oneOf(EDGE_KINDS, d.kind) ?? 'relacion',
    label: text(d.label, LIMITS.edgeLabel),
    accent: oneOf(ACCENTS, d.accent),
    path: oneOf(EDGE_PATHS, d.path),
    note: text(d.note, LIMITS.edgeNote),
    createdBy: userRef(d.createdBy, opts),
    createdAt: finite(d.createdAt) ? d.createdAt : undefined,
    updatedBy: userRef(d.updatedBy, opts),
    updatedAt: finite(d.updatedAt) ? d.updatedAt : undefined,
  }) as EdgeData
  const handle = (h: unknown) => oneOf(HANDLE_IDS, h) ?? null
  return { id, source, target, sourceHandle: handle(raw.sourceHandle), targetHandle: handle(raw.targetHandle), data }
}

/** Valida y normaliza contenido arbitrario. Devuelve null si no es utilizable. */
export function validateContent(raw: unknown, opts: ValidateOptions = {}): BoardContent | null {
  if (!isObj(raw) || !Array.isArray(raw.nodes)) return null
  const nodes: StoredNode[] = []
  const ids = new Set<string>()
  for (const r of raw.nodes.slice(0, MAX_NODES)) {
    const n = sanitizeNode(r, opts)
    if (n && !ids.has(n.id)) {
      ids.add(n.id)
      nodes.push(n)
    }
  }
  const edges: StoredEdge[] = []
  const eids = new Set<string>()
  const rawEdges = Array.isArray(raw.edges) ? raw.edges.slice(0, MAX_EDGES) : []
  for (const r of rawEdges) {
    const e = sanitizeEdge(r, opts)
    if (e && !eids.has(e.id) && ids.has(e.source) && ids.has(e.target)) {
      eids.add(e.id)
      edges.push(e)
    }
  }
  if (!nodes.length && raw.nodes.length) return null
  return { nodes, edges }
}

/** Tamaño aproximado (bytes UTF-8) del contenido serializado. */
export function contentByteSize(content: BoardContent): number {
  return new TextEncoder().encode(JSON.stringify(content)).length
}
