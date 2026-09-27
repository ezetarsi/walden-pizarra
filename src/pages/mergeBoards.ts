/**
 * Combinación de refrescos del listado de pizarras (lógica pura, sin React).
 */
import type { BoardSummary, PreviewShape } from '@shared/types'

function samePreview(a: PreviewShape[], b: PreviewShape[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const p = a[i]
    const q = b[i]
    if (p.x !== q.x || p.y !== q.y || p.w !== q.w || p.h !== q.h || p.kind !== q.kind || p.accent !== q.accent) return false
  }
  return true
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

/** Misma pizarra con la preview ya reutilizada (se compara todo menos `preview`). */
function sameSummary(a: BoardSummary, b: BoardSummary): boolean {
  return (
    a.name === b.name &&
    a.emoji === b.emoji &&
    a.description === b.description &&
    a.createdBy === b.createdBy &&
    a.createdAt === b.createdAt &&
    a.updatedAt === b.updatedAt &&
    a.updatedBy === b.updatedBy &&
    a.nodeCount === b.nodeCount &&
    a.edgeCount === b.edgeCount &&
    a.preview === b.preview &&
    sameIds(a.activeUsers, b.activeUsers)
  )
}

/**
 * Combina un refresco con la lista anterior conservando la identidad de lo que no cambió:
 * BoardCard (memo por `board`) y BoardPreview (memo por `shapes`) no se vuelven a renderizar
 * cada 30 s. Si nada cambió devuelve `prev` tal cual (React corta el render).
 */
export function mergeBoards(prev: BoardSummary[], next: BoardSummary[]): BoardSummary[] {
  const byId = new Map(prev.map((b) => [b.id, b]))
  let changed = prev.length !== next.length
  const merged = next.map((b, i) => {
    const old = byId.get(b.id)
    if (!old) {
      changed = true
      return b
    }
    // La miniatura se reutiliza aunque cambie otra cosa (ej. alguien entró a la pizarra).
    const withPreview = samePreview(old.preview, b.preview) ? { ...b, preview: old.preview } : b
    const kept = sameSummary(old, withPreview) ? old : withPreview
    if (kept !== prev[i]) changed = true
    return kept
  })
  return changed ? merged : prev
}
