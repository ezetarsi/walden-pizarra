/**
 * `prefers-reduced-motion: reduce` reactivo. Se usa para no montar las partículas animadas
 * (además, edges.css las oculta por CSS por si acaso).
 */
import { useSyncExternalStore } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'
let mql: MediaQueryList | null | undefined

function getMql(): MediaQueryList | null {
  if (mql === undefined) {
    mql = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null
  }
  return mql
}

function subscribe(cb: () => void): () => void {
  const m = getMql()
  if (!m) return () => {}
  m.addEventListener('change', cb)
  return () => m.removeEventListener('change', cb)
}

function getSnapshot(): boolean {
  return getMql()?.matches ?? false
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}
