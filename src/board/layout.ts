/**
 * Auto-ordenar con dagre (izquierda → derecha).
 * Si hay ≥ 2 nodos seleccionados se ordenan solo esos; zonas y textos quedan afuera.
 * El resultado mantiene la esquina superior izquierda del grupo original para que
 * no "salte" a otro lado del lienzo.
 */
import dagre, { type EdgeLabel, type GraphLabel, type NodeLabel } from '@dagrejs/dagre'
import type { XY } from '@shared/types'
import type { WFlowEdge, WFlowNode } from './flowTypes'
import { nodeRect } from './useFlowBinding'

export type LayoutResult = { positions: Array<{ id: string; position: XY }>; ids: string[] }

export function computeAutoLayout(nodes: WFlowNode[], edges: WFlowEdge[]): LayoutResult | null {
  const eligible = (n: WFlowNode) => n.type !== 'zone' && n.type !== 'text'
  const selected = nodes.filter((n) => n.selected && eligible(n))
  const targets = selected.length >= 2 ? selected : nodes.filter(eligible)
  if (targets.length < 2) return null

  const ids = new Set(targets.map((n) => n.id))
  const g = new dagre.graphlib.Graph<GraphLabel, NodeLabel, EdgeLabel>()
  g.setGraph({ rankdir: 'LR', nodesep: 56, ranksep: 120, edgesep: 24, marginx: 0, marginy: 0 })
  g.setDefaultEdgeLabel(() => ({}))

  let minX = Infinity
  let minY = Infinity
  for (const n of targets) {
    const r = nodeRect(n)
    minX = Math.min(minX, r.x)
    minY = Math.min(minY, r.y)
    g.setNode(n.id, { width: r.w, height: r.h })
  }
  for (const e of edges) {
    if (ids.has(e.source) && ids.has(e.target) && e.source !== e.target) g.setEdge(e.source, e.target)
  }

  dagre.layout(g)

  const raw: Array<{ id: string; x: number; y: number }> = []
  let lMinX = Infinity
  let lMinY = Infinity
  for (const n of targets) {
    const ln = g.node(n.id)
    if (!ln || typeof ln.x !== 'number' || typeof ln.y !== 'number') continue
    const x = ln.x - ln.width / 2
    const y = ln.y - ln.height / 2
    lMinX = Math.min(lMinX, x)
    lMinY = Math.min(lMinY, y)
    raw.push({ id: n.id, x, y })
  }
  if (!raw.length) return null
  const positions = raw.map((p) => ({
    id: p.id,
    position: { x: Math.round(p.x - lMinX + minX), y: Math.round(p.y - lMinY + minY) },
  }))
  return { positions, ids: Array.from(ids) }
}
