/**
 * Orden de las zonas en el modo presentación: primero por `data.order` (ascendente),
 * las que no tienen orden van después, ordenadas por posición (arriba→abajo, izquierda→derecha).
 */
import type { WFlowNode } from './flowTypes'

export function sortZonesForPresentation(nodes: WFlowNode[]): WFlowNode[] {
  const zones = nodes.filter((n) => n.type === 'zone')
  return zones.sort((a, b) => {
    const oa = a.data.kind === 'zone' && Number.isFinite(a.data.order) ? (a.data.order as number) : Number.POSITIVE_INFINITY
    const ob = b.data.kind === 'zone' && Number.isFinite(b.data.order) ? (b.data.order as number) : Number.POSITIVE_INFINITY
    if (oa !== ob) return oa - ob
    // Tolerancia: zonas "en la misma fila" (±40px) se ordenan de izquierda a derecha.
    if (Math.abs(a.position.y - b.position.y) > 40) return a.position.y - b.position.y
    return a.position.x - b.position.x
  })
}
