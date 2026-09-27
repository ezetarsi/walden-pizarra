/**
 * Valores por defecto y fábricas de nodos/aristas. Lo usan el cliente (crear nodos),
 * el servidor (miniaturas) y las plantillas.
 */
import {
  ACCENTS,
  NODE_KINDS,
  NOTE_VARIANTS,
  type Accent,
  type EdgeData,
  type NodeDataOf,
  type NodeKind,
  type NoteVariant,
  type StoredEdge,
  type StoredNode,
  type WNodeData,
  type XY,
} from './types'

// ───────────────────────────── Validación defensiva ─────────────────────────────
// El contenido de un Y.Doc lo escribe cualquier cliente conectado (o un script desde devtools):
// quien lo lea (servidor, miniaturas, lienzo) no puede asumir que respeta los tipos.

export function isNodeKind(v: unknown): v is NodeKind {
  return typeof v === 'string' && (NODE_KINDS as readonly string[]).includes(v)
}

export function isAccent(v: unknown): v is Accent {
  return typeof v === 'string' && (ACCENTS as readonly string[]).includes(v)
}

/** Máximo |x| / |y| de un nodo en coordenadas de lienzo. */
export const COORD_LIMIT = 1_000_000
/** Rango válido de ancho/alto fijo de un nodo. */
export const NODE_SIZE_MIN = 20
export const NODE_SIZE_MAX = 20_000
/** Máximo |zIndex|. */
export const Z_LIMIT = 1_000_000

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

/** Coordenada saneada: no finita → 0; fuera de rango → al borde. */
export function saneCoord(v: number): number {
  return Number.isFinite(v) ? clamp(v, -COORD_LIMIT, COORD_LIMIT) : 0
}

/** Posición saneada. Devuelve el MISMO objeto si ya era válida (la identidad importa en el lienzo). */
export function sanePosition(p: XY): XY {
  const x = saneCoord(p.x)
  const y = saneCoord(p.y)
  return x === p.x && y === p.y ? p : { x, y }
}

/** Ancho/alto fijo saneado (undefined si no es un número finito). */
export function saneSize(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, NODE_SIZE_MIN, NODE_SIZE_MAX) : undefined
}

/** zIndex saneado (undefined si no es un número finito). */
export function saneZ(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, -Z_LIMIT, Z_LIMIT) : undefined
}

/**
 * Formato válido de id de nodo/arista (lo que genera `newId`, con margen). Todo id que llega del
 * documento, de un import o de la presencia de otro cliente se valida con esto: ids enormes, con
 * caracteres raros o '__proto__' se descartan. (Ids como 'constructor' pasan: los índices por id
 * usan objetos sin prototipo o `Object.hasOwn`.)
 */
export const ELEMENT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

export function isElementId(v: unknown): v is string {
  return typeof v === 'string' && ELEMENT_ID_RE.test(v) && v !== '__proto__'
}

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'

/** Id corto aleatorio (usa WebCrypto, disponible en navegador y Node ≥ 19). */
export function newId(prefix = ''): string {
  const bytes = new Uint8Array(12)
  globalThis.crypto.getRandomValues(bytes)
  let out = ''
  for (const b of bytes) out += ID_ALPHABET[b % ID_ALPHABET.length]
  return prefix ? `${prefix}_${out}` : out
}

/** Tamaño aproximado por tipo. Se usa para miniaturas y para ubicar nodos nuevos. */
export const DEFAULT_NODE_SIZE: Record<NodeKind, { w: number; h: number }> = {
  system: { w: 260, h: 150 },
  note: { w: 220, h: 140 },
  module: { w: 220, h: 72 },
  actor: { w: 150, h: 130 },
  zone: { w: 760, h: 520 },
  text: { w: 360, h: 60 },
}

/** Acento por defecto de cada variante de nota. */
export const NOTE_VARIANT_ACCENT: Record<NoteVariant, Accent> = {
  idea: 'yellow',
  pregunta: 'sky',
  problema: 'rose',
  decision: 'emerald',
  dato: 'slate',
}

/** Acento por defecto de cada tipo (cuando no aplica una regla más específica). */
export const KIND_DEFAULT_ACCENT: Record<NodeKind, Accent> = {
  system: 'violet',
  note: 'yellow',
  module: 'indigo',
  actor: 'teal',
  zone: 'slate',
  text: 'slate',
}

/** Acento efectivo. Tolera datos corruptos (acento, variante o tipo desconocidos → uno por defecto). */
export function resolveAccent(data: WNodeData): Accent {
  const d = (data && typeof data === 'object' ? data : {}) as Partial<Record<'accent' | 'kind' | 'variant', unknown>>
  if (isAccent(d.accent)) return d.accent
  if (d.kind === 'note' && (NOTE_VARIANTS as readonly unknown[]).includes(d.variant)) {
    return NOTE_VARIANT_ACCENT[d.variant as NoteVariant]
  }
  return isNodeKind(d.kind) ? KIND_DEFAULT_ACCENT[d.kind] : KIND_DEFAULT_ACCENT.note
}

/** Título por defecto al crear un nodo nuevo. */
export const DEFAULT_TITLES: Record<NodeKind, string> = {
  system: 'Nuevo sistema',
  note: 'Nueva idea',
  module: 'Nuevo módulo',
  actor: 'Persona o rol',
  zone: 'Nueva zona',
  text: 'Título',
}

export function defaultData<K extends NodeKind>(kind: K): NodeDataOf<K> {
  const title = DEFAULT_TITLES[kind]
  let data: WNodeData
  switch (kind) {
    case 'system':
      data = { kind: 'system', title, status: 'nuevo', icon: 'Boxes', capabilities: [] }
      break
    case 'note':
      data = { kind: 'note', title, variant: 'idea' }
      break
    case 'module':
      data = { kind: 'module', title, icon: 'Puzzle' }
      break
    case 'actor':
      data = { kind: 'actor', title }
      break
    case 'zone':
      data = { kind: 'zone', title }
      break
    case 'text':
      data = { kind: 'text', title, size: 'lg' }
      break
    default:
      throw new Error(`Tipo de nodo desconocido: ${String(kind)}`)
  }
  return data as NodeDataOf<K>
}

export type MakeNodeOptions<K extends NodeKind> = {
  id?: string
  data?: Partial<NodeDataOf<K>>
  width?: number
  height?: number
  zIndex?: number
  /** Usuario que lo crea (se guarda en createdBy/updatedBy). */
  userId?: string
  /** Timestamp (ms). Por defecto Date.now(). */
  now?: number
}

/** Crea un StoredNode válido con los defaults del tipo. */
export function makeNode<K extends NodeKind>(kind: K, position: XY, opts: MakeNodeOptions<K> = {}): StoredNode {
  const now = opts.now ?? Date.now()
  const data = {
    ...defaultData(kind),
    ...(opts.data ?? {}),
    kind,
    createdAt: now,
    updatedAt: now,
    ...(opts.userId ? { createdBy: opts.userId, updatedBy: opts.userId } : {}),
  } as WNodeData
  const node: StoredNode = {
    id: opts.id ?? newId('n'),
    type: kind,
    // Un viewport roto (NaN) no puede propagar coordenadas inválidas al documento compartido.
    position: { x: Math.round(saneCoord(position.x)), y: Math.round(saneCoord(position.y)) },
    data,
  }
  const width = saneSize(opts.width)
  const height = saneSize(opts.height)
  const zIndex = saneZ(opts.zIndex)
  if (kind === 'zone') {
    node.width = width ?? DEFAULT_NODE_SIZE.zone.w
    node.height = height ?? DEFAULT_NODE_SIZE.zone.h
  } else {
    if (width !== undefined) node.width = width
    if (height !== undefined) node.height = height
  }
  if (zIndex !== undefined) node.zIndex = zIndex
  return node
}

export type MakeEdgeOptions = {
  id?: string
  sourceHandle?: string | null
  targetHandle?: string | null
  data?: Partial<EdgeData>
  userId?: string
  now?: number
}

export function makeEdge(source: string, target: string, opts: MakeEdgeOptions = {}): StoredEdge {
  const now = opts.now ?? Date.now()
  return {
    id: opts.id ?? newId('e'),
    source,
    target,
    sourceHandle: opts.sourceHandle ?? null,
    targetHandle: opts.targetHandle ?? null,
    data: {
      kind: 'relacion',
      ...(opts.data ?? {}),
      createdAt: now,
      updatedAt: now,
      ...(opts.userId ? { createdBy: opts.userId, updatedBy: opts.userId } : {}),
    },
  }
}

/** Tamaño efectivo de un nodo guardado (usa el fijo si existe, si no el aproximado). */
export function nodeSize(node: StoredNode): { w: number; h: number } {
  // Tipo desconocido (documento corrupto, otra versión del cliente) → tamaño de una nota.
  const d = (isNodeKind(node.type) ? DEFAULT_NODE_SIZE[node.type] : undefined) ?? DEFAULT_NODE_SIZE.note
  return { w: saneSize(node.width) ?? d.w, h: saneSize(node.height) ?? d.h }
}
