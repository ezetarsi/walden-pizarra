/**
 * Helpers de navegación del shell.
 */

/**
 * Valida el parámetro `next` del login para evitar redirecciones abiertas:
 * solo rutas internas absolutas ("/b/abc"), nunca "//otro-sitio" ni "/login".
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/')) return '/'
  // El parser de URL ignora tabs/saltos de línea y trata "\" como "/": "/\t/evil" o
  // "/\\evil" terminan siendo "//evil" (otro origen). Se rechazan antes de resolver.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return '/'
  let url: URL
  try {
    url = new URL(raw, window.location.origin)
  } catch {
    return '/'
  }
  if (url.origin !== window.location.origin) return '/'
  if (url.pathname === '/login' || url.pathname.startsWith('/login/')) return '/'
  return `${url.pathname}${url.search}${url.hash}`
}

/** Lee `?next=` de la URL actual (sin depender del router, que des-escapa el search). */
export function readNextParam(): string {
  try {
    return safeNextPath(new URLSearchParams(window.location.search).get('next'))
  } catch {
    return '/'
  }
}

/** URL de login que vuelve a la ruta actual después de iniciar sesión. */
export function loginUrlForCurrentLocation(): string {
  const here = `${window.location.pathname}${window.location.search}`
  const next = safeNextPath(here)
  return next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`
}

/** Link absoluto a una pizarra (para copiar/compartir). */
export function boardUrl(boardId: string): string {
  return `${window.location.origin}/b/${encodeURIComponent(boardId)}`
}

/** true si el foco está en un campo de texto (para no disparar atajos mientras se escribe). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}
