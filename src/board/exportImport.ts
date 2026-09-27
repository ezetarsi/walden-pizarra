/**
 * Exportar la pizarra (PNG / JSON) e importar JSON con validación.
 */
import { getNodesBounds, getViewportForBounds } from '@xyflow/react'
import { toPng } from 'html-to-image'
import type { BoardContent } from '@shared/types'
import { validateContent, type ValidateOptions } from './sanitize'
import type { WFlowNode } from './flowTypes'
import { downloadFile, hasFiniteBounds, safeFileName } from './utils'

export const EXPORT_FORMAT = 'walden-pizarra'

export type BoardExport = {
  format: typeof EXPORT_FORMAT
  version: 1
  name: string
  exportedAt: string
  content: BoardContent
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

export { validateContent }

/** Interpreta un archivo JSON exportado (o contenido pelado {nodes, edges}). */
export function parseImport(text: string, opts: ValidateOptions = {}): { content: BoardContent; name: string | null } | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObj(raw)) return null
  if (isObj(raw.content)) {
    const content = validateContent(raw.content, opts)
    return content ? { content, name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : null } : null
  }
  const content = validateContent(raw, opts)
  return content ? { content, name: null } : null
}

export function exportJson(name: string, content: BoardContent): void {
  const payload: BoardExport = {
    format: EXPORT_FORMAT,
    version: 1,
    name,
    exportedAt: new Date().toISOString(),
    content,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  downloadFile(url, `${safeFileName(name)}.walden.json`)
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Clases que no deben aparecer en la imagen exportada. */
const EXCLUDED_CLASSES = [
  'react-flow__handle',
  'react-flow__resize-control',
  'react-flow__minimap',
  'react-flow__panel',
  'wz-cursors',
  'wz-no-export',
]

/**
 * Exporta TODO el contenido como PNG (no solo lo visible), con el fondo del tema.
 * Lanza Error si no hay nada para exportar.
 */
export async function exportPng(name: string, nodes: WFlowNode[]): Promise<void> {
  const el = document.querySelector<HTMLElement>('.react-flow__viewport')
  if (!el || !nodes.length) throw new Error('No hay nada para exportar')
  const bounds = getNodesBounds(nodes)
  if (!hasFiniteBounds(bounds)) throw new Error('No se pudo calcular el tamaño de la pizarra')
  const pad = 64
  // Tope de ~2600 px de lado (× pixelRatio 2): nítido para compartir sin archivos gigantes.
  const maxSide = 2600
  const scale = Math.min(1.25, maxSide / (bounds.width + pad * 2), maxSide / (bounds.height + pad * 2))
  const width = Math.max(320, Math.round((bounds.width + pad * 2) * scale))
  const height = Math.max(240, Math.round((bounds.height + pad * 2) * scale))
  const vp = getViewportForBounds(bounds, width, height, 0.05, 4, `${Math.round(pad * scale)}px`)
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#0a0b10'

  const dataUrl = await toPng(el, {
    backgroundColor: bg,
    width,
    height,
    pixelRatio: 2,
    cacheBust: true,
    style: {
      width: `${width}px`,
      height: `${height}px`,
      transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`,
    },
    filter: (node: HTMLElement) => {
      const cl = (node as Element).classList
      if (!cl) return true
      return !EXCLUDED_CLASSES.some((c) => cl.contains(c))
    },
  })
  downloadFile(dataUrl, `${safeFileName(name)}.png`)
}
