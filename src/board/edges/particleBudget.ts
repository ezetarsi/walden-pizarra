/**
 * Presupuesto de partículas animadas.
 *
 * Cada arista "viva" (datos, sync) dibuja 1–3 partículas SMIL por sentido, y cada una repinta
 * en el hilo principal en cada frame. Sin límite, un mapa de 300 conexiones nunca queda quieto
 * (CPU ocupada, ventiladores, arrastres y paneos que compiten con la animación). Reglas:
 *
 * - En pausa (ninguna arista anima) mientras se arrastra un nodo, se panea, se hace una
 *   selección por área o con zoom < MIN_ZOOM (las partículas serían sub-píxel).
 * - Solo animan las aristas cuya caja toca el área visible (con margen).
 * - Como mucho MAX_ANIMATED a la vez: primero las seleccionadas o conectadas a un nodo
 *   seleccionado; después, las más cercanas al centro de la pantalla.
 *
 * El cálculo es uno solo por estado del store (WeakMap por snapshot): cada arista consulta
 * `useStore(s => particlesAllowed(s, id))`, que devuelve un booleano y solo re-renderiza la
 * arista cuando su permiso cambia.
 */
import type { InternalNode, ReactFlowState } from '@xyflow/react'
import { resolveEdgeStyle } from './edgeStyle'

/** Zoom mínimo para animar. */
export const MIN_ZOOM = 0.4
/** Máximo de aristas animadas a la vez. */
export const MAX_ANIMATED = 40
/** Margen (px de pantalla) alrededor del área visible: una curva puede salirse de la caja de sus nodos. */
const MARGIN_PX = 80

const cache = new WeakMap<ReactFlowState, ReadonlySet<string>>()
const NONE: ReadonlySet<string> = new Set()

type Rect = { x: number; y: number; w: number; h: number }

function rectOf(n: InternalNode): Rect {
  const { x, y } = n.internals.positionAbsolute
  return { x, y, w: n.measured?.width ?? n.width ?? 0, h: n.measured?.height ?? n.height ?? 0 }
}

function isInteracting(s: ReactFlowState): boolean {
  if (s.paneDragging || s.userSelectionActive) return true
  for (const n of s.nodes) if (n.dragging) return true
  return false
}

function compute(s: ReactFlowState): ReadonlySet<string> {
  const [tx, ty, zoom] = s.transform
  if (zoom < MIN_ZOOM || !s.width || !s.height || isInteracting(s)) return NONE

  // Área visible en coordenadas del lienzo.
  const m = MARGIN_PX / zoom
  const vx = -tx / zoom - m
  const vy = -ty / zoom - m
  const vw = s.width / zoom + 2 * m
  const vh = s.height / zoom + 2 * m
  const cx = vx + vw / 2
  const cy = vy + vh / 2

  const focused: string[] = []
  const rest: Array<{ id: string; d: number }> = []
  for (const e of s.edges) {
    if (!resolveEdgeStyle(e.data as Parameters<typeof resolveEdgeStyle>[0]).meta.animated) continue
    const a = s.nodeLookup.get(e.source)
    const b = s.nodeLookup.get(e.target)
    if (!a || !b) continue
    const ra = rectOf(a)
    const rb = rectOf(b)
    const x0 = Math.min(ra.x, rb.x)
    const y0 = Math.min(ra.y, rb.y)
    const x1 = Math.max(ra.x + ra.w, rb.x + rb.w)
    const y1 = Math.max(ra.y + ra.h, rb.y + rb.h)
    if (x1 < vx || x0 > vx + vw || y1 < vy || y0 > vy + vh) continue
    if (e.selected || a.selected || b.selected) focused.push(e.id)
    else rest.push({ id: e.id, d: Math.hypot((x0 + x1) / 2 - cx, (y0 + y1) / 2 - cy) })
  }

  if (focused.length + rest.length <= MAX_ANIMATED) return new Set([...focused, ...rest.map((r) => r.id)])
  const out = new Set(focused.slice(0, MAX_ANIMATED))
  if (out.size < MAX_ANIMATED) {
    rest.sort((p, q) => p.d - q.d)
    for (const r of rest) {
      if (out.size >= MAX_ANIMATED) break
      out.add(r.id)
    }
  }
  return out
}

/** ¿Puede la arista `id` mostrar partículas en este estado del store? */
export function particlesAllowed(s: ReactFlowState, id: string): boolean {
  let set = cache.get(s)
  if (!set) {
    set = compute(s)
    cache.set(s, set)
  }
  return set.has(id)
}
