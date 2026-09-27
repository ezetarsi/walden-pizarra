/**
 * Helpers para leer/escribir el contenido de una pizarra dentro de un Y.Doc.
 *
 * Estructura del documento:
 *   doc.getMap('nodes')  → Y.Map<id, Y.Map>  (un Y.Map por nodo con claves:
 *                           id, type, position, width?, height?, zIndex?, data,
 *                           `vote:<userId>` → true|false, `comment:<id>` → NodeComment|null)
 *   doc.getMap('edges')  → Y.Map<id, Y.Map>  (un Y.Map por arista con claves:
 *                           id, source, target, sourceHandle, targetHandle, data)
 *                           Documentos viejos pueden tener aristas como objeto plano: se leen igual
 *                           y se convierten a Y.Map la primera vez que se modifican.
 *
 * Cada nodo/arista es un Y.Map anidado para que cambios simultáneos a claves distintas no se pisen
 * entre usuarios (mover un nodo mientras otro edita su texto, reconectar una arista mientras otro
 * le cambia la etiqueta). Por eso votos y comentarios NO viven dentro de `data` (un único valor
 * last-writer-wins): cada voto y cada comentario es su propia clave del Y.Map del nodo, y dos
 * personas que votan o comentan a la vez suman, no se pisan. `readNode`/`readContent` los vuelven
 * a juntar en `data.votes` / `data.comments`, así el resto del código no ve la diferencia.
 * `data.votes` / `data.comments` dentro de `data` solo existen en documentos viejos ("legado"):
 * se siguen leyendo, y una clave explícita (`vote:x` = false, `comment:id` = null) los anula.
 *
 * Los valores guardados (position, data, comentarios) son objetos planos INMUTABLES: nunca
 * mutarlos, siempre reemplazarlos con una copia nueva.
 *
 * Todo lo que se lee se valida: el documento lo escribe cualquier cliente conectado, así que un
 * nodo con tipo desconocido o geometría absurda (NaN, 1e9) no puede romper ni el guardado del
 * servidor ni el lienzo de los demás.
 *
 * Todas las escrituras usan `origin` (por defecto LOCAL_ORIGIN) para que el
 * Y.UndoManager del cliente sepa qué cambios deshacer.
 */
import * as Y from 'yjs'
import {
  EDGE_KINDS,
  EDGE_PATHS,
  type BoardContent,
  type EdgeData,
  type NodeComment,
  type NodeKind,
  type PreviewShape,
  type StoredEdge,
  type StoredNode,
  type WNodeData,
  type XY,
} from './types'
import { isAccent, isElementId, isNodeKind, nodeSize, resolveAccent, saneCoord, sanePosition, saneSize, saneZ } from './defaults'

export const LOCAL_ORIGIN = 'walden:local'
export const SERVER_ORIGIN = 'walden:server'

export type YNode = Y.Map<unknown>
export type YEdge = Y.Map<unknown>
/** Valor guardado en el mapa de aristas: Y.Map (actual) u objeto plano (documentos viejos). */
export type EdgeEntry = YEdge | StoredEdge

const VOTE_PREFIX = 'vote:'
const COMMENT_PREFIX = 'comment:'

export function nodesMap(doc: Y.Doc): Y.Map<YNode> {
  return doc.getMap<YNode>('nodes')
}

export function edgesMap(doc: Y.Doc): Y.Map<EdgeEntry> {
  return doc.getMap<EdgeEntry>('edges')
}

/** Quita claves con valor undefined (en un patch, undefined significa "borrar el campo"). */
function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out = {} as Record<string, unknown>
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v
  return out as T
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Y.AbstractType)
}

function isComment(v: unknown): v is NodeComment {
  if (!isPlainObject(v)) return false
  return (
    typeof v.id === 'string' &&
    typeof v.userId === 'string' &&
    typeof v.text === 'string' &&
    typeof v.createdAt === 'number' &&
    Number.isFinite(v.createdAt)
  )
}

function stringList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

function commentList(v: unknown): NodeComment[] {
  return Array.isArray(v) ? v.filter(isComment) : []
}

function byCreatedAt(a: NodeComment, b: NodeComment): number {
  return a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

// ───────────────────────────── Nodos: lectura ─────────────────────────────

function toYNode(node: StoredNode): YNode {
  const y = new Y.Map<unknown>()
  const position = sanePosition(isPlainObject(node.position) ? node.position : { x: 0, y: 0 })
  y.set('id', node.id)
  y.set('type', node.type)
  y.set('position', { x: position.x, y: position.y })
  const width = saneSize(node.width)
  const height = saneSize(node.height)
  const zIndex = saneZ(node.zIndex)
  if (width !== undefined) y.set('width', width)
  if (height !== undefined) y.set('height', height)
  if (zIndex !== undefined) y.set('zIndex', zIndex)
  const { votes, comments, ...rest } = node.data
  y.set('data', stripUndefined({ ...rest, kind: node.type }))
  for (const uid of new Set(stringList(votes))) y.set(VOTE_PREFIX + uid, true)
  for (const c of commentList(comments)) y.set(COMMENT_PREFIX + c.id, { ...c })
  return y
}

/** Posiciones corregidas (memo por objeto guardado, para que la identidad sea estable entre lecturas). */
const fixedPositions = new WeakMap<object, XY>()

function readPosition(raw: unknown): XY | null {
  if (!isPlainObject(raw) || typeof raw.x !== 'number' || typeof raw.y !== 'number') return null
  const p = raw as XY
  if (sanePosition(p) === p) return p
  let fixed = fixedPositions.get(p)
  if (!fixed) {
    fixed = { x: saneCoord(p.x), y: saneCoord(p.y) }
    fixedPositions.set(p, fixed)
  }
  return fixed
}

type Overlay = Array<[key: string, value: unknown]>
type MergedData = { raw: object; type: NodeKind; overlay: Overlay; data: WNodeData }

/** `data` ya combinada con votos/comentarios (memo por nodo: misma entrada → mismo objeto). */
const mergedData = new WeakMap<YNode, MergedData>()

function sameOverlay(a: Overlay, b: Overlay): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false
  return true
}

/** Claves de votos/comentarios del nodo, ordenadas (el orden de iteración de Y.Map no es igual en todos los clientes). */
function readOverlay(y: YNode): Overlay {
  const out: Overlay = []
  y.forEach((v, k) => {
    if (k.startsWith(VOTE_PREFIX) || k.startsWith(COMMENT_PREFIX)) out.push([k, v])
  })
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
}

function combine(raw: Record<string, unknown>, type: NodeKind, overlay: Overlay): WNodeData {
  // Votos: los del legado (salvo los anulados con false) + los de claves en true.
  const voteKeys = new Map<string, boolean>()
  const commentKeys = new Map<string, NodeComment | null>()
  for (const [k, v] of overlay) {
    if (k.startsWith(VOTE_PREFIX)) voteKeys.set(k.slice(VOTE_PREFIX.length), v === true)
    else commentKeys.set(k.slice(COMMENT_PREFIX.length), isComment(v) ? v : null)
  }
  const votes: string[] = []
  for (const uid of stringList(raw.votes)) if (voteKeys.get(uid) !== false && !votes.includes(uid)) votes.push(uid)
  for (const [uid, on] of voteKeys) if (on && !votes.includes(uid)) votes.push(uid)

  const comments: NodeComment[] = []
  const seen = new Set<string>()
  for (const c of commentList(raw.comments)) {
    if (seen.has(c.id) || (commentKeys.has(c.id) && !commentKeys.get(c.id))) continue
    seen.add(c.id)
    comments.push(commentKeys.get(c.id) ?? c)
  }
  for (const [id, c] of commentKeys) {
    if (c && !seen.has(id)) {
      seen.add(id)
      comments.push(c)
    }
  }
  comments.sort(byCreatedAt)

  const { votes: _v, comments: _c, ...rest } = raw
  const out: Record<string, unknown> = { ...rest, kind: type }
  if (votes.length) out.votes = votes
  if (comments.length) out.comments = comments
  return out as WNodeData
}

function readData(y: YNode, raw: Record<string, unknown>, type: NodeKind): WNodeData {
  const overlay = readOverlay(y)
  // Caso común (sin votos/comentarios en claves y `kind` correcto): el objeto guardado tal cual.
  if (!overlay.length && raw.kind === type) return raw as WNodeData
  const memo = mergedData.get(y)
  if (memo && memo.raw === raw && memo.type === type && sameOverlay(memo.overlay, overlay)) return memo.data
  const data = combine(raw, type, overlay)
  mergedData.set(y, { raw, type, overlay, data })
  return data
}

/**
 * Convierte un Y.Map de nodo a StoredNode. Devuelve null si está incompleto o corrupto
 * (id inválido, tipo desconocido, sin posición numérica, sin `data`). Geometría fuera de rango se corrige.
 */
export function yToNode(id: string, y: YNode): StoredNode | null {
  if (!(y instanceof Y.Map) || !isElementId(id)) return null
  const type = y.get('type')
  if (!isNodeKind(type)) return null
  const position = readPosition(y.get('position'))
  const raw = y.get('data')
  if (!position || !isPlainObject(raw)) return null
  const node: StoredNode = { id, type, position, data: readData(y, raw, type) }
  const width = saneSize(y.get('width'))
  const height = saneSize(y.get('height'))
  const zIndex = saneZ(y.get('zIndex'))
  if (width !== undefined) node.width = width
  if (height !== undefined) node.height = height
  if (zIndex !== undefined) node.zIndex = zIndex
  return node
}

export function readNode(doc: Y.Doc, id: string): StoredNode | null {
  const y = nodesMap(doc).get(id)
  return y ? yToNode(id, y) : null
}

export function readNodes(doc: Y.Doc): StoredNode[] {
  const out: StoredNode[] = []
  nodesMap(doc).forEach((y, id) => {
    const n = yToNode(id, y)
    if (n) out.push(n)
  })
  return out
}

// ───────────────────────────── Aristas: lectura ─────────────────────────────

/** `data` de aristas corregida (memo por objeto guardado, identidad estable). */
const fixedEdgeData = new WeakMap<object, EdgeData>()

function readEdgeData(raw: unknown): EdgeData | null {
  if (!isPlainObject(raw)) return null
  const d = raw as Record<string, unknown>
  const kindOk = (EDGE_KINDS as readonly unknown[]).includes(d.kind)
  const pathOk = d.path === undefined || (EDGE_PATHS as readonly unknown[]).includes(d.path)
  const accentOk = d.accent === undefined || isAccent(d.accent)
  const labelOk = d.label === undefined || typeof d.label === 'string'
  const noteOk = d.note === undefined || typeof d.note === 'string'
  if (kindOk && pathOk && accentOk && labelOk && noteOk) return raw as EdgeData
  let fixed = fixedEdgeData.get(raw)
  if (!fixed) {
    fixed = stripUndefined({
      ...d,
      kind: kindOk ? d.kind : 'relacion',
      path: pathOk ? d.path : undefined,
      accent: accentOk ? d.accent : undefined,
      label: labelOk ? d.label : undefined,
      note: noteOk ? d.note : undefined,
    }) as EdgeData
    fixedEdgeData.set(raw, fixed)
  }
  return fixed
}

function handle(v: unknown): string | null {
  return typeof v === 'string' && v.length <= 64 ? v : null
}

function edgeField(e: EdgeEntry, key: keyof StoredEdge): unknown {
  return e instanceof Y.Map ? e.get(key) : isPlainObject(e) ? (e as Record<string, unknown>)[key] : undefined
}

/** Convierte una entrada del mapa de aristas (Y.Map u objeto plano viejo) a StoredEdge. null si está corrupta. */
export function yToEdge(id: string, e: EdgeEntry): StoredEdge | null {
  const source = edgeField(e, 'source')
  const target = edgeField(e, 'target')
  if (!isElementId(id) || !isElementId(source) || !isElementId(target)) return null
  const data = readEdgeData(edgeField(e, 'data'))
  if (!data) return null
  return {
    id,
    source,
    target,
    sourceHandle: handle(edgeField(e, 'sourceHandle')),
    targetHandle: handle(edgeField(e, 'targetHandle')),
    data,
  }
}

export function readEdges(doc: Y.Doc): StoredEdge[] {
  const out: StoredEdge[] = []
  edgesMap(doc).forEach((e, id) => {
    const edge = yToEdge(id, e)
    if (edge) out.push(edge)
  })
  return out
}

/** Lee todo el contenido. Descarta aristas colgadas (cuyo origen o destino no existe). */
export function readContent(doc: Y.Doc): BoardContent {
  const nodes = readNodes(doc)
  const ids = new Set(nodes.map((n) => n.id))
  const edges = readEdges(doc).filter((e) => ids.has(e.source) && ids.has(e.target))
  return { nodes, edges }
}

// ───────────────────────────── Escrituras: nodos ─────────────────────────────

export function addNodes(doc: Y.Doc, nodes: StoredNode[], origin: unknown = LOCAL_ORIGIN): void {
  if (!nodes.length) return
  const map = nodesMap(doc)
  doc.transact(() => {
    for (const n of nodes) map.set(n.id, toYNode(n))
  }, origin)
}

/** Patch de geometría. `null` borra el campo (ej. width: null vuelve al ancho automático). */
export type NodeGeometryPatch = {
  position?: XY
  width?: number | null
  height?: number | null
  zIndex?: number | null
}

function applyGeometry(y: YNode, patch: NodeGeometryPatch): void {
  const p = patch.position
  // Una posición no finita (viewport roto) se ignora: nunca se escribe NaN/Infinity al documento.
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
    const safe = sanePosition(p)
    y.set('position', { x: safe.x, y: safe.y })
  }
  for (const key of ['width', 'height', 'zIndex'] as const) {
    const v = patch[key]
    if (v === null) y.delete(key)
    else if (v !== undefined) {
      const safe = key === 'zIndex' ? saneZ(v) : saneSize(v)
      if (safe !== undefined) y.set(key, safe)
    }
  }
}

export function patchNode(doc: Y.Doc, id: string, patch: NodeGeometryPatch, origin: unknown = LOCAL_ORIGIN): void {
  const y = nodesMap(doc).get(id)
  if (!y) return
  doc.transact(() => applyGeometry(y, patch), origin)
}

/** Varios patches de geometría en una sola transacción (= un solo paso de deshacer). */
export function patchNodes(
  doc: Y.Doc,
  patches: Array<{ id: string; patch: NodeGeometryPatch }>,
  origin: unknown = LOCAL_ORIGIN,
): void {
  if (!patches.length) return
  const map = nodesMap(doc)
  doc.transact(() => {
    for (const { id, patch } of patches) {
      const y = map.get(id)
      if (y) applyGeometry(y, patch)
    }
  }, origin)
}

export type WriteOptions = { userId?: string; origin?: unknown; now?: number }

/** Legado: votos/comentarios guardados dentro de `data` (documentos anteriores a las claves por voto). */
function legacy(y: YNode): { votes: string[]; comments: NodeComment[] } {
  const raw = y.get('data')
  return isPlainObject(raw) ? { votes: stringList(raw.votes), comments: commentList(raw.comments) } : { votes: [], comments: [] }
}

/** Marca/desmarca el voto de `userId` (sin transacción propia). Solo toca SU clave. */
function writeVote(y: YNode, userId: string, on: boolean): void {
  const key = VOTE_PREFIX + userId
  if (on) {
    if (y.get(key) !== true) y.set(key, true)
  } else if (legacy(y).votes.includes(userId)) {
    // Hay un voto viejo dentro de `data`: se anula con una clave explícita (sin reescribir `data`).
    if (y.get(key) !== false) y.set(key, false)
  } else if (y.has(key)) {
    y.delete(key)
  }
}

function writeComment(y: YNode, comment: NodeComment): void {
  y.set(COMMENT_PREFIX + comment.id, { ...comment })
}

function deleteComment(y: YNode, commentId: string): void {
  const key = COMMENT_PREFIX + commentId
  if (legacy(y).comments.some((c) => c.id === commentId)) {
    if (y.get(key) !== null) y.set(key, null)
  } else if (y.has(key)) {
    y.delete(key)
  }
}

/**
 * Mezcla superficial de `patch` sobre `data`. Claves con undefined se eliminan.
 * No permite cambiar `kind`. Actualiza updatedBy/updatedAt.
 *
 * `votes` y `comments` NO se escriben dentro de `data`: si vienen en el patch se traducen a
 * altas/bajas de sus claves (diferencia contra lo que se ve ahora), así un voto o un comentario
 * nunca pisa una edición simultánea de otra persona. Si el patch solo trae eso, `data` no se toca.
 */
export function patchNodeData(
  doc: Y.Doc,
  id: string,
  patch: Partial<Record<keyof WNodeData | string, unknown>>,
  opts: WriteOptions = {},
): void {
  const y = nodesMap(doc).get(id)
  if (!y) return
  const current = y.get('data')
  if (!isPlainObject(current)) return
  const { kind: _ignored, votes, comments, ...rest } = patch as Record<string, unknown>
  const before = yToNode(id, y)?.data
  const hasFields = Object.keys(rest).length > 0
  doc.transact(() => {
    if (votes !== undefined || 'votes' in patch) {
      const now = new Set(stringList(before?.votes))
      const next = new Set(stringList(votes))
      for (const uid of next) if (!now.has(uid)) writeVote(y, uid, true)
      for (const uid of now) if (!next.has(uid)) writeVote(y, uid, false)
    }
    if (comments !== undefined || 'comments' in patch) {
      const now = new Map(commentList(before?.comments).map((c) => [c.id, c]))
      const next = new Map(commentList(comments).map((c) => [c.id, c]))
      for (const [cid, c] of next) if (now.get(cid) !== c) writeComment(y, c)
      for (const cid of now.keys()) if (!next.has(cid)) deleteComment(y, cid)
    }
    if (hasFields) {
      const next = stripUndefined({
        ...current,
        ...rest,
        kind: current.kind,
        updatedAt: opts.now ?? Date.now(),
        ...(opts.userId ? { updatedBy: opts.userId } : {}),
      } as Record<string, unknown>)
      y.set('data', next)
    }
  }, opts.origin ?? LOCAL_ORIGIN)
}

/** Alterna el voto (+1) de `userId` en el nodo. Concurrente-seguro: solo toca la clave de ese usuario. */
export function toggleNodeVote(doc: Y.Doc, id: string, userId: string, origin: unknown = LOCAL_ORIGIN): void {
  const y = nodesMap(doc).get(id)
  if (!y) return
  const voted = stringList(yToNode(id, y)?.data.votes).includes(userId)
  doc.transact(() => writeVote(y, userId, !voted), origin)
}

/** Agrega un comentario al nodo (una clave nueva: nunca pisa otros comentarios ni ediciones). */
export function addNodeComment(doc: Y.Doc, id: string, comment: NodeComment, origin: unknown = LOCAL_ORIGIN): void {
  const y = nodesMap(doc).get(id)
  if (!y || !isComment(comment)) return
  doc.transact(() => writeComment(y, comment), origin)
}

export function removeNodeComment(doc: Y.Doc, id: string, commentId: string, origin: unknown = LOCAL_ORIGIN): void {
  const y = nodesMap(doc).get(id)
  if (!y) return
  doc.transact(() => deleteComment(y, commentId), origin)
}

/** Borra nodos y todas las aristas conectadas a ellos. */
export function removeNodes(doc: Y.Doc, ids: string[], origin: unknown = LOCAL_ORIGIN): void {
  if (!ids.length) return
  const set = new Set(ids)
  const nodes = nodesMap(doc)
  const edges = edgesMap(doc)
  doc.transact(() => {
    for (const id of set) nodes.delete(id)
    edges.forEach((e, eid) => {
      const source = edgeField(e, 'source')
      const target = edgeField(e, 'target')
      if (set.has(source as string) || set.has(target as string)) edges.delete(eid)
    })
  }, origin)
}

// ───────────────────────────── Escrituras: aristas ─────────────────────────────

function toYEdge(e: StoredEdge): YEdge {
  const y = new Y.Map<unknown>()
  y.set('id', e.id)
  y.set('source', e.source)
  y.set('target', e.target)
  y.set('sourceHandle', e.sourceHandle ?? null)
  y.set('targetHandle', e.targetHandle ?? null)
  y.set('data', stripUndefined({ ...e.data }))
  return y
}

export function addEdges(doc: Y.Doc, list: StoredEdge[], origin: unknown = LOCAL_ORIGIN): void {
  if (!list.length) return
  const map = edgesMap(doc)
  doc.transact(() => {
    for (const e of list) map.set(e.id, toYEdge(e))
  }, origin)
}

/** Cambia extremos de una arista (reconexión). Solo toca esas claves: no pisa ediciones de `data`. */
export function patchEdge(
  doc: Y.Doc,
  id: string,
  patch: Partial<Pick<StoredEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>>,
  origin: unknown = LOCAL_ORIGIN,
): void {
  const map = edgesMap(doc)
  const cur = map.get(id)
  if (!cur) return
  const clean = stripUndefined(patch)
  doc.transact(() => {
    if (cur instanceof Y.Map) {
      for (const [k, v] of Object.entries(clean)) if (cur.get(k) !== v) cur.set(k, v)
      return
    }
    // Arista vieja (objeto plano): se convierte a Y.Map con el cambio aplicado.
    const edge = yToEdge(id, cur)
    if (edge) map.set(id, toYEdge({ ...edge, ...clean, id }))
  }, origin)
}

export function patchEdgeData(doc: Y.Doc, id: string, patch: Partial<EdgeData>, opts: WriteOptions = {}): void {
  const map = edgesMap(doc)
  const cur = map.get(id)
  if (!cur) return
  const edge = yToEdge(id, cur)
  if (!edge) return
  const data = stripUndefined({
    ...edge.data,
    ...patch,
    kind: patch.kind ?? edge.data.kind,
    updatedAt: opts.now ?? Date.now(),
    ...(opts.userId ? { updatedBy: opts.userId } : {}),
  }) as EdgeData
  doc.transact(() => {
    if (cur instanceof Y.Map) cur.set('data', data)
    else map.set(id, toYEdge({ ...edge, data }))
  }, opts.origin ?? LOCAL_ORIGIN)
}

export function removeEdges(doc: Y.Doc, ids: string[], origin: unknown = LOCAL_ORIGIN): void {
  if (!ids.length) return
  const map = edgesMap(doc)
  doc.transact(() => {
    for (const id of ids) map.delete(id)
  }, origin)
}

// ───────────────────────────── Contenido completo ─────────────────────────────

/** Reemplaza TODO el contenido (plantillas, restaurar versión, importar JSON). Una sola transacción. */
export function replaceContent(doc: Y.Doc, content: BoardContent, origin: unknown = LOCAL_ORIGIN): void {
  const nodes = nodesMap(doc)
  const edges = edgesMap(doc)
  doc.transact(() => {
    for (const k of Array.from(nodes.keys())) nodes.delete(k)
    for (const k of Array.from(edges.keys())) edges.delete(k)
    for (const n of content.nodes) nodes.set(n.id, toYNode(n))
    const ids = new Set(content.nodes.map((n) => n.id))
    for (const e of content.edges) {
      if (!ids.has(e.source) || !ids.has(e.target)) continue
      edges.set(e.id, toYEdge(e))
    }
  }, origin)
}

/**
 * Observa cualquier cambio en nodos o aristas. El callback recibe la transacción
 * (útil para saber si fue local: `tr.origin === LOCAL_ORIGIN` o `tr.local`).
 * Devuelve la función para dejar de observar.
 */
export function observeContent(doc: Y.Doc, cb: (tr: Y.Transaction) => void): () => void {
  const nodes = nodesMap(doc)
  const edges = edgesMap(doc)
  const onChange = (_e: Array<Y.YEvent<any>>, tr: Y.Transaction) => cb(tr)
  nodes.observeDeep(onChange)
  edges.observeDeep(onChange)
  return () => {
    nodes.unobserveDeep(onChange)
    edges.unobserveDeep(onChange)
  }
}

// ───────────────────────────── Derivados (servidor / dashboard) ─────────────────────────────

export function contentStats(content: BoardContent): { nodeCount: number; edgeCount: number } {
  return { nodeCount: content.nodes.length, edgeCount: content.edges.length }
}

/**
 * Formas simplificadas para la miniatura del dashboard. Zonas primero (quedan de fondo).
 * Defensiva: también se usa con contenido de versiones viejas (JSON) que nunca pasó por yToNode.
 */
export function computePreview(content: BoardContent, max = 400): PreviewShape[] {
  const shapes: PreviewShape[] = []
  for (const n of Array.isArray(content?.nodes) ? content.nodes : []) {
    if (!n || typeof n !== 'object' || !isNodeKind(n.type) || !isPlainObject(n.position)) continue
    const { x, y } = n.position
    if (typeof x !== 'number' || typeof y !== 'number') continue
    const { w, h } = nodeSize(n)
    shapes.push({
      x: Math.round(saneCoord(x)),
      y: Math.round(saneCoord(y)),
      w: Math.round(w),
      h: Math.round(h),
      kind: n.type,
      accent: resolveAccent(n.data),
    })
  }
  shapes.sort((a, b) => (a.kind === 'zone' ? 0 : 1) - (b.kind === 'zone' ? 0 : 1))
  return shapes.slice(0, max)
}
