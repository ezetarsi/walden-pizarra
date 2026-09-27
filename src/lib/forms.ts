import type { KeyboardEvent } from 'react'

const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color', 'range', 'image'])

/**
 * `onKeyDown` para formularios: Enter en un campo de texto envía el formulario de forma
 * explícita (requestSubmit). Evita depender del "envío implícito" del navegador, que
 * algunos teclados virtuales/automatizaciones no disparan. No actúa en textareas, con
 * modificadores, durante composición (IME) ni si otro handler ya hizo preventDefault
 * (ej. un campo dentro de un popover).
 */
export function submitOnEnter(e: KeyboardEvent<HTMLFormElement>): void {
  if (e.key !== 'Enter' || e.defaultPrevented || e.nativeEvent.isComposing) return
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return
  const t = e.target
  if (!(t instanceof HTMLInputElement) || NON_TEXT_INPUTS.has(t.type)) return
  // Solo campos que pertenecen a este formulario (no inputs de portales, ej. popovers).
  if (t.form !== e.currentTarget) return
  e.preventDefault()
  e.currentTarget.requestSubmit()
}
