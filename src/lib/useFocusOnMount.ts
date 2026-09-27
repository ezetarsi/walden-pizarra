import { useEffect, type RefObject } from 'react'

/**
 * Enfoca un campo al montar, en el tick siguiente. Se usa en lugar de `autoFocus` dentro
 * de diálogos que se abren desde un menú desplegable: el menú devuelve el foco a su botón
 * al cerrarse y eso le "roba" el foco al autoFocus. Enfocando después, el FocusScope del
 * diálogo recuerda este campo como el último enfocado y lo restaura si hace falta.
 */
export function useFocusOnMount<T extends HTMLElement>(ref: RefObject<T | null>, opts: { select?: boolean } = {}): void {
  const { select = false } = opts
  useEffect(() => {
    const t = window.setTimeout(() => {
      const el = ref.current
      if (!el) return
      el.focus({ preventScroll: true })
      if (select && el instanceof HTMLInputElement) el.select()
    }, 0)
    return () => window.clearTimeout(t)
  }, [ref, select])
}
