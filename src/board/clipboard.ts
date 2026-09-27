/**
 * Copiar / pegar nodos (con las conexiones entre ellos).
 * Se usa el portapapeles del sistema con un JSON propio y, como respaldo, un
 * portapapeles interno (por si el navegador no deja leer/escribir).
 */
import type { BoardContent, StoredEdge, StoredNode, XY } from '@shared/types'
import { newId, nodeSize } from '@shared/defaults'
import { validateContent, type ValidateOptions } from './sanitize'

export const CLIPBOARD_FORMAT = 'walden-pizarra/clip'

type ClipPayload = { format: typeof CLIPBOARD_FORMAT; version: 1; nodes: StoredNode[]; edges: StoredEdge[] }

let internal: BoardContent | null = null
/** Cuántas veces se pegó lo mismo (cada pegada se corre un poco más). */
let pasteCount = 0

/** Arma el contenido a copiar: nodos seleccionados + aristas cuyos dos extremos están en la selección. */
export function collectForCopy(nodes: StoredNode[], edges: StoredEdge[]): BoardContent {
  const ids = new Set(nodes.map((n) => n.id))
  return { nodes, edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)) }
}

export function serializeClip(content: BoardContent): string {
  const payload: ClipPayload = { format: CLIPBOARD_FORMAT, version: 1, nodes: content.nodes, edges: content.edges }
  return JSON.stringify(payload)
}

/**
 * Intenta interpretar un texto del portapapeles como contenido de Walden. El JSON puede venir
 * de cualquier lado (otra página lo pudo poner en el portapapeles): se valida campo por campo.
 */
export function parseClip(text: string | null | undefined, opts: ValidateOptions = {}): BoardContent | null {
  if (!text || text.length > 5_000_000) return null
  const t = text.trim()
  if (!t.startsWith('{')) return null
  try {
    const raw = JSON.parse(t) as unknown
    if (!raw || typeof raw !== 'object') return null
    const o = raw as Record<string, unknown>
    if (o.format === CLIPBOARD_FORMAT) return validateContent({ nodes: o.nodes, edges: o.edges }, opts)
    // También aceptamos un export JSON completo de una pizarra.
    if (o.content && typeof o.content === 'object') return validateContent(o.content, opts)
    return null
  } catch {
    return null
  }
}

export function setInternalClip(content: BoardContent): void {
  internal = content
  pasteCount = 0
}

export function getInternalClip(): BoardContent | null {
  return internal
}

/** Siguiente desplazamiento para pegar (+40 cada vez). */
export function nextPasteOffset(sameAsInternal: boolean): XY {
  pasteCount = sameAsInternal ? pasteCount + 1 : 1
  return { x: 40 * pasteCount, y: 40 * pasteCount }
}

export async function writeSystemClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export async function readSystemClipboard(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText()
  } catch {
    return null
  }
}

/**
 * Clona contenido con ids nuevos, desplazado. Conserva las aristas entre nodos clonados
 * y reescribe autoría/fechas.
 */
export function cloneWithNewIds(content: BoardContent, offset: XY, userId?: string): BoardContent {
  const now = Date.now()
  const map = new Map<string, string>()
  const nodes: StoredNode[] = content.nodes.map((n) => {
    const id = newId('n')
    map.set(n.id, id)
    const data = {
      ...n.data,
      createdAt: now,
      updatedAt: now,
      ...(userId ? { createdBy: userId, updatedBy: userId } : {}),
    } as StoredNode['data']
    const out: StoredNode = {
      id,
      type: n.type,
      position: { x: Math.round(n.position.x + offset.x), y: Math.round(n.position.y + offset.y) },
      data,
    }
    if (n.width !== undefined) out.width = n.width
    if (n.height !== undefined) out.height = n.height
    if (n.zIndex !== undefined) out.zIndex = n.zIndex
    return out
  })
  const edges: StoredEdge[] = []
  for (const e of content.edges) {
    const source = map.get(e.source)
    const target = map.get(e.target)
    if (!source || !target) continue
    edges.push({
      id: newId('e'),
      source,
      target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
      data: { ...e.data, createdAt: now, updatedAt: now, ...(userId ? { createdBy: userId, updatedBy: userId } : {}) },
    })
  }
  return { nodes, edges }
}

/**
 * Mismo contenido con ids nuevos (nodos y aristas), sin mover nada ni tocar autoría/fechas.
 * Para "Reemplazar todo" al importar: los ids del archivo no se usan tal cual en el documento.
 */
export function remapIds(content: BoardContent): BoardContent {
  const map = new Map<string, string>()
  const nodes = content.nodes.map((n) => {
    const id = newId('n')
    map.set(n.id, id)
    return { ...n, id }
  })
  const edges: StoredEdge[] = []
  for (const e of content.edges) {
    const source = map.get(e.source)
    const target = map.get(e.target)
    if (source && target) edges.push({ ...e, id: newId('e'), source, target })
  }
  return { nodes, edges }
}

/** Bounding box aproximado del contenido (coordenadas de lienzo). */
export function contentBounds(content: BoardContent): { x: number; y: number; w: number; h: number } | null {
  if (!content.nodes.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const n of content.nodes) {
    const { w, h } = nodeSize(n)
    minX = Math.min(minX, n.position.x)
    minY = Math.min(minY, n.position.y)
    maxX = Math.max(maxX, n.position.x + w)
    maxY = Math.max(maxY, n.position.y + h)
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
