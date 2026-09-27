/**
 * Alinear y distribuir nodos (funciones puras). Trabajan con cajas en
 * coordenadas de lienzo y devuelven solo las posiciones que cambian.
 */

export type Box = { id: string; x: number; y: number; w: number; h: number }
export type PositionPatch = { id: string; x: number; y: number }

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
export type DistributeAxis = 'h' | 'v'

function changed(boxes: Box[], next: Map<string, { x: number; y: number }>): PositionPatch[] {
  const out: PositionPatch[] = []
  for (const b of boxes) {
    const p = next.get(b.id)
    if (!p) continue
    const x = Math.round(p.x)
    const y = Math.round(p.y)
    if (x !== Math.round(b.x) || y !== Math.round(b.y)) out.push({ id: b.id, x, y })
  }
  return out
}

/** Alinea todas las cajas contra el borde/centro del rectángulo que las contiene. */
export function alignBoxes(boxes: Box[], mode: AlignMode): PositionPatch[] {
  if (boxes.length < 2) return []
  const minX = Math.min(...boxes.map((b) => b.x))
  const maxX = Math.max(...boxes.map((b) => b.x + b.w))
  const minY = Math.min(...boxes.map((b) => b.y))
  const maxY = Math.max(...boxes.map((b) => b.y + b.h))
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const next = new Map<string, { x: number; y: number }>()
  for (const b of boxes) {
    let { x, y } = b
    switch (mode) {
      case 'left':
        x = minX
        break
      case 'center':
        x = cx - b.w / 2
        break
      case 'right':
        x = maxX - b.w
        break
      case 'top':
        y = minY
        break
      case 'middle':
        y = cy - b.h / 2
        break
      case 'bottom':
        y = maxY - b.h
        break
    }
    next.set(b.id, { x, y })
  }
  return changed(boxes, next)
}

/**
 * Distribuye con el mismo espacio entre cajas (los extremos quedan fijos).
 * Si no entran sin encimarse, reparte por centros a intervalos iguales.
 */
export function distributeBoxes(boxes: Box[], axis: DistributeAxis): PositionPatch[] {
  if (boxes.length < 3) return []
  const pos = (b: Box) => (axis === 'h' ? b.x : b.y)
  const size = (b: Box) => (axis === 'h' ? b.w : b.h)
  const sorted = [...boxes].sort((a, b) => pos(a) + size(a) / 2 - (pos(b) + size(b) / 2) || a.id.localeCompare(b.id))
  const first = sorted[0]!
  const last = sorted[sorted.length - 1]!
  const start = pos(first)
  const end = pos(last) + size(last)
  const total = sorted.reduce((acc, b) => acc + size(b), 0)
  const gap = (end - start - total) / (sorted.length - 1)
  const next = new Map<string, { x: number; y: number }>()
  const place = (b: Box, p: number) => next.set(b.id, axis === 'h' ? { x: p, y: b.y } : { x: b.x, y: p })

  if (gap >= 0) {
    let cursor = start
    for (const b of sorted) {
      place(b, cursor)
      cursor += size(b) + gap
    }
  } else {
    const c0 = pos(first) + size(first) / 2
    const c1 = pos(last) + size(last) / 2
    const step = (c1 - c0) / (sorted.length - 1)
    sorted.forEach((b, i) => place(b, c0 + step * i - size(b) / 2))
  }
  return changed(boxes, next)
}

/** Rectángulo que contiene a todas las cajas. */
export function boundsOf(boxes: Box[]): { x: number; y: number; w: number; h: number } | null {
  if (!boxes.length) return null
  const minX = Math.min(...boxes.map((b) => b.x))
  const minY = Math.min(...boxes.map((b) => b.y))
  const maxX = Math.max(...boxes.map((b) => b.x + b.w))
  const maxY = Math.max(...boxes.map((b) => b.y + b.h))
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
