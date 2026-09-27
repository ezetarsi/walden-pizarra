/**
 * Utilidades chicas del lienzo (sin dependencias de React).
 */
import type { XY } from '@shared/types'

/** Throttle con llamada final garantizada (trailing). Devuelve la función + cancel/flush. */
export function throttle<A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number,
): ((...args: A) => void) & { cancel: () => void; flush: () => void } {
  let last = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: A | null = null
  const run = () => {
    timer = null
    last = performance.now()
    if (pending) {
      const args = pending
      pending = null
      fn(...args)
    }
  }
  const wrapped = (...args: A) => {
    pending = args
    const elapsed = performance.now() - last
    if (elapsed >= ms && !timer) run()
    else if (!timer) timer = setTimeout(run, ms - elapsed)
  }
  wrapped.cancel = () => {
    if (timer) clearTimeout(timer)
    timer = null
    pending = null
  }
  wrapped.flush = () => {
    if (timer) clearTimeout(timer)
    run()
  }
  return wrapped
}

/** ¿El foco/evento está en un campo de texto? (los atajos se ignoran). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type
    return !['button', 'checkbox', 'radio', 'range', 'color', 'submit', 'reset', 'file'].includes(type)
  }
  return false
}

/**
 * Controles que se activan con el teclado (Enter / Espacio / flechas propias). Los atajos del
 * lienzo no deben robarles esas teclas. Los envoltorios de nodos/aristas de React Flow usan
 * role="group", así que no entran acá (Enter/Supr sobre un nodo enfocado siguen funcionando).
 */
const CONTROL_SELECTOR =
  'button, a[href], summary, select, [role="button"], [role="radio"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="tab"], [role="slider"], [role="combobox"], [role="listbox"]'

/** ¿El evento viene de un control interactivo (botón, radio, opción de menú…)? */
export function isControlTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(CONTROL_SELECTOR)
}

/** ¿Hay un diálogo/menú abierto (Radix) o un bloqueo de pantalla completa que debería recibir el teclado? */
export function overlayOpen(): boolean {
  return !!document.querySelector(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], .wz-blocker',
  )
}

/** ¿El evento viene de adentro de un menú o diálogo? */
export function inOverlay(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')
}

/** true si la persona pidió menos movimiento en el sistema operativo. */
export function prefersReducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** Duración de una animación de cámara (0 si se prefiere menos movimiento). */
export function motionMs(ms: number): number {
  return prefersReducedMotion() ? 0 : ms
}

type Px = `${number}px`

/**
 * Margen (en px) para encuadrar contenido sin que lo tapen la barra superior (arriba), el dock
 * (abajo) y, si está abierto, el inspector: columna de 340 px a la derecha en pantallas de más de
 * 640 px, o bottom sheet (alto min(46% de la pantalla, 420 px), a 70 px del borde) en teléfonos.
 */
export function fitPadding(opts: { inspector?: boolean } = {}): { top: Px; bottom: Px; left: Px; right: Px } {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280
  const h = typeof window !== 'undefined' ? window.innerHeight : 800
  const mobile = w <= 640
  const side = mobile ? 20 : 48
  const right = opts.inspector && !mobile ? 380 : side
  const bottom = mobile ? (opts.inspector ? Math.round(Math.min(h * 0.46, 420) + 82) : 80) : 100
  return { top: mobile ? '72px' : '88px', bottom: `${bottom}px`, left: `${side}px`, right: `${right}px` }
}

/**
 * ¿Se puede encuadrar este conjunto de nodos? Evita llamar a fitView/getViewportForBounds con
 * límites no finitos (contenido corrupto o sin medir), que dejarían la cámara en NaN.
 */
export function hasFiniteBounds(bounds: { x: number; y: number; width: number; height: number }): boolean {
  return (
    Number.isFinite(bounds.x) &&
    Number.isFinite(bounds.y) &&
    Number.isFinite(bounds.width) &&
    Number.isFinite(bounds.height)
  )
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

/** Etiqueta de la tecla modificadora principal. */
export const MOD = isMac ? '⌘' : 'Ctrl'

export function roundXY(p: XY): XY {
  return { x: Math.round(p.x), y: Math.round(p.y) }
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** Lee JSON de localStorage sin romper en modo privado. */
export function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function lsSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* modo privado: no pasa nada */
  }
}

/** Descarga un Blob o data URL como archivo. */
export function downloadFile(href: string, filename: string): void {
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

/** Nombre de archivo seguro a partir del nombre de la pizarra. */
export function safeFileName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9-_ ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
  return base || 'pizarra'
}
