/**
 * Rescate de cambios locales cuando la sesión vence con la pizarra abierta.
 *
 * Si el servidor corta el socket por sesión vencida, lo que se editó sin conexión (o lo que
 * todavía no había llegado) solo existe en el Y.Doc de esta pestaña, y para volver a entrar
 * hay que ir al login (que desmonta la pizarra). Antes de irnos guardamos el estado del doc en
 * sessionStorage; al volver a abrir la pizarra y sincronizar, lo mezclamos (Yjs: aplicar un
 * estado que el servidor ya tiene no cambia nada).
 */
import * as Y from 'yjs'

const PREFIX = 'walden:recover:'
/** sessionStorage suele permitir ~5 MB (en UTF-16): dejamos margen. */
const MAX_CHARS = 3_000_000
const MAX_AGE_MS = 24 * 60 * 60 * 1000

type Saved = { at: number; userId: string; update: string }

function toBase64(bytes: Uint8Array): string {
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return btoa(bin)
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Guarda el estado del doc para recuperarlo después de volver a iniciar sesión. */
export function saveRecovery(boardId: string, userId: string, doc: Y.Doc): boolean {
  try {
    const update = toBase64(Y.encodeStateAsUpdate(doc))
    if (update.length > MAX_CHARS) return false
    const saved: Saved = { at: Date.now(), userId, update }
    sessionStorage.setItem(PREFIX + boardId, JSON.stringify(saved))
    return true
  } catch {
    return false
  }
}

/** Devuelve (y borra) el estado guardado para esta pizarra y persona, si hay uno reciente. */
export function takeRecovery(boardId: string, userId: string): Uint8Array | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + boardId)
    if (!raw) return null
    sessionStorage.removeItem(PREFIX + boardId)
    const saved = JSON.parse(raw) as Partial<Saved>
    if (typeof saved.update !== 'string' || typeof saved.at !== 'number' || saved.userId !== userId) return null
    if (Date.now() - saved.at > MAX_AGE_MS) return null
    return fromBase64(saved.update)
  } catch {
    return null
  }
}
