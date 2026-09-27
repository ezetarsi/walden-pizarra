/**
 * Borrador local para campos editables del inspector.
 *
 * - Mientras el campo tiene el foco, se muestra el borrador local: si llega un
 *   cambio remoto del mismo campo, NO pisa lo que se está escribiendo (ni mueve el cursor).
 * - Cada cambio se guarda con debounce (~250 ms) y, sí o sí, al perder el foco
 *   o al desmontar el componente (cambiar de selección).
 * - Sin foco, el campo refleja en vivo lo que venga del Y.Doc.
 * - `revert()` (Esc) vuelve al valor que tenía el campo al enfocarlo.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export const COMMIT_DELAY = 250

export type Draft<T> = {
  value: T
  /** Cambia el borrador y agenda el guardado. */
  set: (v: T) => void
  /** Guarda ya lo pendiente. */
  flush: () => void
  /** Descarta la edición y restaura el valor que había al enfocar. */
  revert: () => void
  onFocus: () => void
  onBlur: () => void
}

export function useDraft<T>(external: T, commit: (v: T) => void, delay = COMMIT_DELAY): Draft<T> {
  const [focused, setFocused] = useState(false)
  const [local, setLocal] = useState<T>(external)
  const [seen, setSeen] = useState<T>(external)

  // Sin foco: reflejar cambios externos (patrón "ajustar estado durante el render").
  if (!focused && !Object.is(external, seen)) {
    setSeen(external)
    setLocal(external)
  }

  const commitRef = useRef(commit)
  const externalRef = useRef(external)
  useLayoutEffect(() => {
    commitRef.current = commit
    externalRef.current = external
  })

  const pending = useRef<{ v: T } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const resyncTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const focusedRef = useRef(false)
  const startRef = useRef<T>(external)

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
    const p = pending.current
    if (!p) return
    pending.current = null
    if (!Object.is(p.v, externalRef.current)) commitRef.current(p.v)
  }, [])

  // Al desmontar (cambio de selección, cierre del panel) se guarda lo pendiente.
  useEffect(
    () => () => {
      clearTimeout(resyncTimer.current)
      flush()
    },
    [flush],
  )

  const set = useCallback(
    (v: T) => {
      setLocal(v)
      pending.current = { v }
      clearTimeout(timer.current)
      timer.current = setTimeout(flush, delay)
    },
    [delay, flush],
  )

  const onFocus = useCallback(() => {
    focusedRef.current = true
    startRef.current = externalRef.current
    clearTimeout(resyncTimer.current)
    setFocused(true)
  }, [])

  const onBlur = useCallback(() => {
    flush()
    focusedRef.current = false
    setFocused(false)
    // Lo que llegue a partir de ahora (el eco de nuestro guardado o un cambio remoto) se refleja.
    setSeen(externalRef.current)
    // Red de seguridad: si hubo conflicto con un cambio remoto, re-sincronizar al rato.
    clearTimeout(resyncTimer.current)
    resyncTimer.current = setTimeout(() => {
      if (focusedRef.current) return
      setLocal(externalRef.current)
      setSeen(externalRef.current)
    }, 450)
  }, [flush])

  const revert = useCallback(() => {
    clearTimeout(timer.current)
    const start = startRef.current
    pending.current = { v: start }
    setLocal(start)
    flush()
  }, [flush])

  return { value: local, set, flush, revert, onFocus, onBlur }
}
