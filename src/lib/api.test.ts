/**
 * Mensajes de error HTTP sin cuerpo JSON: siempre en castellano, nunca el statusText.
 */
import { describe, expect, it } from 'vitest'
import { httpErrorMessage } from './api'

describe('httpErrorMessage', () => {
  it('traduce los errores típicos de proxy/gateway', () => {
    expect(httpErrorMessage(502)).toBe('El servidor no responde. Probá de nuevo en unos segundos.')
    expect(httpErrorMessage(503)).toMatch(/no está disponible/)
    expect(httpErrorMessage(504)).toMatch(/tardó demasiado/)
    expect(httpErrorMessage(500)).toMatch(/servidor/)
    expect(httpErrorMessage(429)).toMatch(/Demasiados intentos/)
  })

  it('usa un genérico en castellano para el resto', () => {
    expect(httpErrorMessage(418)).toBe('Error del servidor (418).')
    expect(httpErrorMessage(599)).toBe('Error del servidor (599).')
  })

  it('no devuelve textos en inglés', () => {
    for (const status of [400, 401, 403, 404, 408, 413, 429, 500, 502, 503, 504, 520]) {
      expect(httpErrorMessage(status)).not.toMatch(/Bad|Gateway|Internal|Service|Unavailable|Not Found|Timeout/)
    }
  })
})
