/**
 * Utilidades de color sin dependencias (las usan el kit de UI, el shell y la pizarra).
 */

/** Color de texto legible (#fff o casi negro) sobre un fondo hex (#rgb / #rrggbb). */
export function readableOn(hex: string): string {
  const m = typeof hex === 'string' ? /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim()) : null
  if (!m?.[1]) return '#fff'
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1]
  const lin = (i: number) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const lum = 0.2126 * lin(0) + 0.7152 * lin(2) + 0.0722 * lin(4)
  // Contraste contra blanco vs. contra #0b0c10 (≈ negro): gana el mayor.
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.055 ? '#fff' : '#0b0c10'
}
