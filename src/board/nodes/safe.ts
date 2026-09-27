/**
 * Lectores defensivos de datos de nodos/aristas. Las plantillas y documentos viejos
 * pueden omitir campos (o traer valores raros): nada de esto debe romper el render.
 */
import type { Accent, WNodeData } from '@shared/types'
import { resolveAccent, KIND_DEFAULT_ACCENT } from '@shared/defaults'
import { ACCENT_HEX } from '../catalog'

/** String o '' si no es string. */
export function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** Array de strings no vacíos (descarta cualquier otra cosa). */
export function strArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []
}

/** Número finito o undefined. */
export function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

/** Devuelve `key` si es una clave propia de `map`; si no, `fallback`. */
export function pickKey<K extends string>(map: Record<K, unknown>, key: unknown, fallback: NoInfer<K>): K {
  return typeof key === 'string' && Object.hasOwn(map, key) ? (key as K) : fallback
}

/** Clave válida de `map` o undefined. */
export function maybeKey<K extends string>(map: Record<K, unknown>, key: unknown): K | undefined {
  return typeof key === 'string' && Object.hasOwn(map, key) ? (key as K) : undefined
}

/**
 * Valor PROPIO de un diccionario indexado por ids que vienen del documento o de otros clientes.
 * `rec[id]` a secas devuelve miembros heredados de Object.prototype para ids como
 * "constructor", "__proto__" o "hasOwnProperty" (funciones/objetos, no lo que esperamos).
 */
export function own<V>(rec: Readonly<Record<string, V>>, key: unknown): V | undefined {
  return typeof key === 'string' && Object.hasOwn(rec, key) ? rec[key] : undefined
}

/** Lista propia de un diccionario id → lista (presencia por nodo). Cualquier otra cosa → undefined. */
export function ownList<T>(rec: Readonly<Record<string, T[]>>, key: unknown): T[] | undefined {
  const v = own(rec, key)
  return Array.isArray(v) ? v : undefined
}

/** Hex del acento efectivo de un nodo (tolerante a acentos/variantes inválidos). */
export function accentHexOf(data: WNodeData): string {
  const direct = maybeKey(ACCENT_HEX, resolveAccent(data))
  if (direct) return ACCENT_HEX[direct]
  // Acento guardado inválido: probamos el default del tipo/variante.
  const fallback = maybeKey(ACCENT_HEX, resolveAccent({ ...data, accent: undefined } as WNodeData))
  if (fallback) return ACCENT_HEX[fallback]
  const kindDefault: Accent | undefined = maybeKey(KIND_DEFAULT_ACCENT, data?.kind) ? KIND_DEFAULT_ACCENT[data.kind] : undefined
  return ACCENT_HEX[kindDefault ?? 'slate']
}

/** true si el nodo tiene un acento elegido explícitamente (y válido). */
export function hasExplicitAccent(data: WNodeData): boolean {
  return maybeKey(ACCENT_HEX, data?.accent) !== undefined
}

/** Iniciales (1–2 letras) a partir de un nombre libre: "Clientes mayoristas" → "CM". */
export function initialsOf(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean)
  if (!words.length) return '?'
  const first = words[0]?.[0] ?? ''
  const second = words.length > 1 ? (words[1]?.[0] ?? '') : ''
  return (first + second).toUpperCase()
}

/**
 * URL segura para abrir en pestaña nueva: solo http(s)/mailto. Sin esquema → https://.
 * Cualquier otro esquema (javascript:, data:…) → null.
 */
export function safeHref(link: string): string | null {
  const s = link.trim()
  if (!s) return null
  if (/^(https?:|mailto:)/i.test(s)) return s
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null
  return `https://${s.replace(/^\/+/, '')}`
}

/** Vive en @/lib/color (lo usa también el kit de UI); se reexporta para el código de la pizarra. */
export { readableOn } from '@/lib/color'

/** "Brian", "Brian y Valentin", "Brian, Valentin y Ezequiel". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}
