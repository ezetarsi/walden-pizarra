/**
 * Colores de acento (hoja sin dependencias pesadas).
 *
 * Vive aparte de `src/board/catalog.ts` a propósito: el catálogo importa ~80 íconos
 * de lucide que solo usa el lienzo. El login y el dashboard (BoardCard, BoardPreview,
 * Badge) importan de acá para que esos íconos queden en el chunk lazy de la pizarra.
 * `catalog.ts` re-exporta estas constantes para el resto del lienzo.
 */
import type { Accent } from '@shared/types'

/**
 * Hex base (≈ Tailwind 500) de cada acento. Para tintes usar CSS:
 *   style={{ '--accent': ACCENT_HEX[a] }}  y en CSS
 *   color-mix(in oklab, var(--accent) 14%, transparent)
 */
export const ACCENT_HEX: Record<Accent, string> = {
  violet: '#8b5cf6',
  indigo: '#6366f1',
  blue: '#3b82f6',
  sky: '#0ea5e9',
  cyan: '#06b6d4',
  teal: '#14b8a6',
  emerald: '#10b981',
  lime: '#84cc16',
  yellow: '#eab308',
  amber: '#f59e0b',
  orange: '#f97316',
  red: '#ef4444',
  rose: '#f43f5e',
  pink: '#ec4899',
  fuchsia: '#d946ef',
  slate: '#64748b',
}

export const ACCENT_LABEL: Record<Accent, string> = {
  violet: 'Violeta', indigo: 'Índigo', blue: 'Azul', sky: 'Celeste', cyan: 'Cian', teal: 'Turquesa',
  emerald: 'Esmeralda', lime: 'Lima', yellow: 'Amarillo', amber: 'Ámbar', orange: 'Naranja', red: 'Rojo',
  rose: 'Rosa', pink: 'Chicle', fuchsia: 'Fucsia', slate: 'Pizarra',
}
