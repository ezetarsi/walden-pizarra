/**
 * Normalización de `data` de nodos y aristas tal como llega del documento.
 *
 * El Y.Doc lo escriben otros clientes, archivos importados, snapshots viejos y plantillas:
 * cualquier campo puede faltar o traer un tipo raro (título numérico, ícono que ya no está
 * en el catálogo, tags como string, comentarios sin fecha…). Los consumidores que usan los
 * valores "tal cual" (inspector, presentación) leen a través de estas funciones y reciben
 * datos bien tipados: nada de lo que haya en el documento puede romper el render.
 *
 * Reglas: los campos obligatorios toman un valor por defecto válido; los opcionales inválidos
 * se descartan (undefined). Los campos desconocidos no se copian.
 */
import type {
  EdgeData,
  NodeComment,
  NodeDataBase,
  NodeKind,
  WNodeData,
} from '@shared/types'
import {
  ACCENT_HEX,
  EDGE_KIND_META,
  EDGE_PATH_META,
  ICONS,
  KIND_META,
  PRIORITY_META,
  STATUS_META,
  TEXT_SIZE_META,
  VARIANT_META,
} from '../catalog'
import { maybeKey, num, pickKey, str, strArr } from './safe'

/** Mayor |timestamp| que acepta Date (±100 millones de días). Fuera de eso, Intl/toISOString tiran RangeError. */
const MAX_TIME = 8.64e15

/** Timestamp (ms) usable con Date/Intl, o undefined. */
export function validTime(v: unknown): number | undefined {
  const n = num(v)
  return n !== undefined && Math.abs(n) <= MAX_TIME ? n : undefined
}

function optStr(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined
}

function optStrArr(v: unknown): string[] | undefined {
  return Array.isArray(v) ? strArr(v) : undefined
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * Comentarios con id/autor/texto string. Un `createdAt` inválido queda en 0
 * (quien muestre la fecha debe omitirla si no es > 0) para no perder el texto.
 */
function normalizeComments(v: unknown): NodeComment[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: NodeComment[] = []
  for (const c of v) {
    if (!isRecord(c)) continue
    if (typeof c.id !== 'string' || !c.id || typeof c.userId !== 'string' || typeof c.text !== 'string') continue
    out.push({ id: c.id, userId: c.userId, text: c.text, createdAt: validTime(c.createdAt) ?? 0 })
  }
  return out
}

/**
 * `data` de un nodo, bien tipada. `kindHint` (el `type` del nodo) se usa si `data.kind` es inválido.
 * Devuelve null solo si `raw` no es un objeto.
 */
export function normalizeNodeData(raw: unknown, kindHint?: unknown): WNodeData | null {
  if (!isRecord(raw)) return null
  const kind: NodeKind = maybeKey(KIND_META, raw.kind) ?? pickKey(KIND_META, kindHint, 'note')
  const base: NodeDataBase = {
    title: str(raw.title),
    description: optStr(raw.description),
    accent: maybeKey(ACCENT_HEX, raw.accent),
    tags: optStrArr(raw.tags),
    priority: maybeKey(PRIORITY_META, raw.priority),
    owner: optStr(raw.owner),
    votes: optStrArr(raw.votes),
    comments: normalizeComments(raw.comments),
    link: optStr(raw.link),
    createdBy: optStr(raw.createdBy),
    createdAt: validTime(raw.createdAt),
    updatedBy: optStr(raw.updatedBy),
    updatedAt: validTime(raw.updatedAt),
  }
  switch (kind) {
    case 'system':
      return {
        ...base,
        kind,
        status: pickKey(STATUS_META, raw.status, 'actual'),
        icon: maybeKey(ICONS, raw.icon),
        capabilities: optStrArr(raw.capabilities),
      }
    case 'note':
      return { ...base, kind, variant: pickKey(VARIANT_META, raw.variant, 'idea') }
    case 'module': {
      const progress = num(raw.progress)
      return {
        ...base,
        kind,
        icon: maybeKey(ICONS, raw.icon),
        progress: progress === undefined ? undefined : Math.max(0, Math.min(100, progress)),
      }
    }
    case 'actor':
      return { ...base, kind, role: optStr(raw.role), userId: optStr(raw.userId) }
    case 'zone':
      return { ...base, kind, order: num(raw.order) }
    case 'text':
      return { ...base, kind, size: pickKey(TEXT_SIZE_META, raw.size, 'md') }
  }
}

/** `data` de una arista, bien tipada (mismo tipo por defecto que el lienzo: «relación»). */
export function normalizeEdgeData(raw: unknown): EdgeData {
  const d = isRecord(raw) ? raw : {}
  return {
    kind: pickKey(EDGE_KIND_META, d.kind, 'relacion'),
    label: optStr(d.label),
    accent: maybeKey(ACCENT_HEX, d.accent),
    path: maybeKey(EDGE_PATH_META, d.path),
    note: optStr(d.note),
    createdBy: optStr(d.createdBy),
    createdAt: validTime(d.createdAt),
    updatedBy: optStr(d.updatedBy),
    updatedAt: validTime(d.updatedAt),
  }
}
