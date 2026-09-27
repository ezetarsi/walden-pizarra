/**
 * safeNextPath: el `next` del login solo puede volver a rutas internas del mismo origen.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { safeNextPath } from './nav'

const ORIGIN = 'https://pizarra.walden.test'

beforeAll(() => {
  vi.stubGlobal('window', { location: { origin: ORIGIN } })
})
afterAll(() => {
  vi.unstubAllGlobals()
})

describe('safeNextPath', () => {
  it('acepta rutas internas y conserva query y hash', () => {
    expect(safeNextPath('/')).toBe('/')
    expect(safeNextPath('/b/abc123')).toBe('/b/abc123')
    expect(safeNextPath('/b/abc?x=1#nodo')).toBe('/b/abc?x=1#nodo')
  })

  it('vuelve al inicio si no hay valor o no es una ruta absoluta', () => {
    expect(safeNextPath(null)).toBe('/')
    expect(safeNextPath(undefined)).toBe('/')
    expect(safeNextPath('')).toBe('/')
    expect(safeNextPath('b/abc')).toBe('/')
    expect(safeNextPath('https://evil.example/')).toBe('/')
    expect(safeNextPath('javascript:alert(1)')).toBe('/')
  })

  it('rechaza URLs protocol-relative y variantes con barra invertida', () => {
    expect(safeNextPath('//evil.example')).toBe('/')
    expect(safeNextPath('/\\evil.example')).toBe('/')
    expect(safeNextPath('/b/\\x')).toBe('/')
  })

  it('rechaza caracteres de control que el parser de URL descarta (/\\t/evil → //evil)', () => {
    expect(safeNextPath('/\t/evil.example')).toBe('/')
    expect(safeNextPath('/\n/evil.example')).toBe('/')
    expect(safeNextPath('/\r/evil.example')).toBe('/')
    expect(safeNextPath('/\t\\evil.example')).toBe('/')
    expect(safeNextPath('/b/abc\u0000')).toBe('/')
    expect(safeNextPath('/b/abc\u007f')).toBe('/')
  })

  it('no vuelve al login (evita el bucle)', () => {
    expect(safeNextPath('/login')).toBe('/')
    expect(safeNextPath('/login?next=/b/x')).toBe('/')
    expect(safeNextPath('/login/')).toBe('/')
    expect(safeNextPath('/login#x')).toBe('/')
    expect(safeNextPath('/./login')).toBe('/')
    expect(safeNextPath('/b/../login')).toBe('/')
  })
})
