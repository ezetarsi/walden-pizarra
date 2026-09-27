/**
 * Tiempo real: protocolo estándar de y-websocket sobre `ws` (noServer), implementado con
 * y-protocols/sync + y-protocols/awareness + lib0.
 *
 *   /ws/:boardId  →  una "sala" por pizarra con su Y.Doc en memoria mientras haya conexiones.
 *
 * Mensajes (primer varUint): 0 = sync, 1 = awareness, 3 = query awareness (2 = auth, no se usa).
 * Persistencia con debounce (1 s, máx. 5 s) en board_docs + resumen en boards + versiones automáticas.
 *
 * Defensas (los clientes están autenticados, pero un cliente modificado o con un bug no puede
 * tumbar el servidor ni hacerse pasar por otro):
 *  - Tamaño máximo por mensaje (maxPayload), por pizarra (maxDocBytes) y ritmo máximo de mensajes.
 *  - Awareness filtrado: cada clientID pertenece a UNA conexión (la primera que lo usa, o una
 *    reconexión del mismo usuario), máx. unos pocos por conexión, estados acotados, y el campo
 *    `user` lo pone el servidor a partir de la sesión.
 *  - Las sesiones se revalidan en cada latido: deshabilitar un usuario o cambiarle la contraseña
 *    desde la CLI (otro proceso) corta sus sockets abiertos.
 *  - Si el guardado falla, la sala NO se descarta: se reintenta con espera creciente. Al apagar,
 *    lo que no se pudo guardar se vuelca a DATA_DIR/rescate/ y se recupera al arrancar.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer, type RawData } from 'ws'
import * as Y from 'yjs'
import * as syncProtocol from 'y-protocols/sync'
import * as awarenessProtocol from 'y-protocols/awareness'
import * as encoding from 'lib0/encoding'
import * as decoding from 'lib0/decoding'
import type { BoardContent, PresenceUser } from '../shared/types'
import { readContent, SERVER_ORIGIN } from '../shared/yboard'
import { tx, type Db } from './db'
import type { Config } from './config'
import type { Logger } from './log'
import type { LiveMeta, RealtimeHub } from './context'
import { originMatchesHost, requestHost } from './context'
import { findSession, parseCookieHeader, SESSION_COOKIE, type ActiveSession } from './auth'
import { BOARD_ID_RE, getBoard, loadBoardState, RESCUE_DIRNAME, saveBoardState, summarizeContent, touchBoardContent } from './boards'
import { AUTO_SNAPSHOT_LABEL, createSnapshot, lastAutoSnapshot, SNAPSHOT_MAX_BYTES } from './snapshots'

export const MESSAGE_SYNC = 0
export const MESSAGE_AWARENESS = 1
export const MESSAGE_AUTH = 2
export const MESSAGE_QUERY_AWARENESS = 3

/** Códigos de cierre (4400–4499 = el cliente y-websocket NO reintenta). */
export const CLOSE_BOARD_DELETED = 4404
export const CLOSE_SESSION_ENDED = 4401
export const CLOSE_GOING_AWAY = 1001
/** Violación de política (ej. demasiados mensajes por segundo). El cliente reintenta. */
export const CLOSE_POLICY = 1008
/** Mensaje o documento demasiado grande. */
export const CLOSE_TOO_BIG = 1009

/** Tamaño máximo por mensaje WS. Un import grande (5000 nodos) entra holgado. */
export const DEFAULT_MAX_PAYLOAD = 4 * 1024 * 1024
/** Tamaño máximo (aprox.) del documento de una pizarra en memoria. */
export const DEFAULT_MAX_DOC_BYTES = 32 * 1024 * 1024
/** Ritmo de mensajes por conexión (token bucket): ráfaga y recarga por segundo. */
export const DEFAULT_MESSAGE_BURST = 600
export const DEFAULT_MESSAGES_PER_SECOND = 200
/** Awareness: entradas por mensaje, clientIDs por conexión y tamaño de cada estado (caracteres JSON). */
export const AWARENESS_MAX_ENTRIES = 16
export const AWARENESS_MAX_CLIENT_IDS = 4
export const AWARENESS_MAX_STATE_CHARS = 64 * 1024
/** Reintentos de guardado: espera máxima entre intentos. */
const PERSIST_RETRY_MAX_MS = 60_000

export type RealtimeOptions = {
  db: Db
  config: Pick<Config, 'trustProxy' | 'dataDir'>
  log: Logger
  /** Espera tras el último cambio antes de guardar (ms). */
  persistDebounceMs?: number
  /** Máximo que puede demorarse un guardado con cambios continuos (ms). */
  persistMaxWaitMs?: number
  /** Intervalo mínimo entre versiones automáticas (ms). */
  autoSnapshotIntervalMs?: number
  /** Ping/pong para detectar conexiones muertas y revalidar sesiones (ms). */
  heartbeatMs?: number
  /** Tamaño máximo de mensaje WS (bytes). */
  maxPayload?: number
  /** Tamaño máximo aproximado del documento de una pizarra (bytes). */
  maxDocBytes?: number
  /** Ráfaga máxima de mensajes por conexión. */
  messageBurst?: number
  /** Mensajes por segundo sostenidos por conexión. */
  messagesPerSecond?: number
}

/** Una conexión WS autenticada. Se usa como `transactionOrigin` de sus updates. */
class Conn {
  /** clientIDs de awareness que controla esta conexión (para limpiarlos al cerrar). */
  readonly clientIds = new Set<number>()
  alive = true
  /** Token bucket de mensajes. */
  tokens: number
  lastRefill = Date.now()
  constructor(
    readonly ws: WebSocket,
    readonly userId: string,
    readonly sessionHash: string,
    /** Identidad de presencia que el servidor impone en el awareness de esta conexión. */
    readonly presence: PresenceUser,
    burst: number,
  ) {
    this.tokens = burst
  }
}

class Room {
  readonly doc = new Y.Doc()
  readonly awareness: awarenessProtocol.Awareness
  readonly conns = new Map<WebSocket, Conn>()
  /** El doc en memoria difiere de lo guardado. */
  dirty = false
  /** Hubo cambios de usuarios desde el último resumen (→ actualizar boards). */
  userDirty = false
  /** Hubo cambios de usuarios desde la última versión automática. */
  changedSinceAutoSnapshot = false
  lastEditor: string | null = null
  lastAutoSnapshotAt = 0
  timer: NodeJS.Timeout | null = null
  firstDirtyAt = 0
  /** Guardados fallidos seguidos (para espaciar los reintentos). */
  saveFailures = 0
  /** Tamaño aproximado del documento: último estado guardado + updates aplicados desde entonces. */
  approxBytes = 0
  closed = false

  constructor(readonly id: string) {
    this.awareness = new awarenessProtocol.Awareness(this.doc)
    // El servidor no publica estado propio de awareness.
    this.awareness.setLocalState(null)
  }
}

type AwarenessChanges = { added: number[]; updated: number[]; removed: number[] }

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  503: 'Service Unavailable',
}

function encodeMessage(type: number, write: (e: encoding.Encoder) => void): Uint8Array {
  const e = encoding.createEncoder()
  encoding.writeVarUint(e, type)
  write(e)
  return encoding.toUint8Array(e)
}

function toBytes(data: RawData): Uint8Array {
  if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data))
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export class Realtime implements RealtimeHub {
  private readonly rooms = new Map<string, Room>()
  private readonly wss: WebSocketServer
  private readonly heartbeat: NodeJS.Timeout
  private readonly db: Db
  private readonly log: Logger
  private readonly trustProxy: boolean
  private readonly dataDir: string
  private readonly persistDebounceMs: number
  private readonly persistMaxWaitMs: number
  private readonly autoSnapshotIntervalMs: number
  private readonly maxDocBytes: number
  private readonly messageBurst: number
  private readonly messagesPerSecond: number
  private closing = false

  constructor(opts: RealtimeOptions) {
    this.db = opts.db
    this.log = opts.log
    this.trustProxy = opts.config.trustProxy
    this.dataDir = opts.config.dataDir
    this.persistDebounceMs = opts.persistDebounceMs ?? 1000
    this.persistMaxWaitMs = opts.persistMaxWaitMs ?? 5000
    this.autoSnapshotIntervalMs = opts.autoSnapshotIntervalMs ?? 20 * 60 * 1000
    this.maxDocBytes = opts.maxDocBytes ?? DEFAULT_MAX_DOC_BYTES
    this.messageBurst = opts.messageBurst ?? DEFAULT_MESSAGE_BURST
    this.messagesPerSecond = opts.messagesPerSecond ?? DEFAULT_MESSAGES_PER_SECOND
    this.wss = new WebSocketServer({ noServer: true, maxPayload: opts.maxPayload ?? DEFAULT_MAX_PAYLOAD })
    this.heartbeat = setInterval(() => this.checkHeartbeats(), opts.heartbeatMs ?? 30_000)
    this.heartbeat.unref()
  }

  // ───────────────────────────── Upgrade HTTP → WS ─────────────────────────────

  /** Handler del evento 'upgrade' del http.Server. */
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    // Sin listener, un ECONNRESET durante el handshake tiraría el proceso.
    socket.on('error', () => {})

    let pathname = ''
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname
    } catch {
      return this.reject(socket, 400, 'URL inválida')
    }
    const m = /^\/ws\/([^/]+)\/?$/.exec(pathname)
    let boardId = ''
    try {
      boardId = m ? decodeURIComponent(m[1]) : ''
    } catch {
      boardId = ''
    }
    if (!boardId || !BOARD_ID_RE.test(boardId)) return this.reject(socket, 404, 'No encontramos esta pizarra')
    if (this.closing) return this.reject(socket, 503, 'El servidor se está reiniciando')

    const host = requestHost(
      { host: req.headers.host, forwardedHost: headerString(req.headers['x-forwarded-host']) },
      this.trustProxy,
    )
    if (!originMatchesHost(headerString(req.headers.origin), host)) return this.reject(socket, 403, 'Origen no permitido')

    let session: ActiveSession | null = null
    try {
      session = findSession(this.db, parseCookieHeader(req.headers.cookie)[SESSION_COOKIE])
    } catch (err) {
      this.log.error('Error validando la sesión del WebSocket', err)
    }
    if (!session) return this.reject(socket, 401, 'Necesitás iniciar sesión')

    if (!getBoard(this.db, boardId)) return this.reject(socket, 404, 'No encontramos esta pizarra')

    const s = session
    this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, boardId, s))
  }

  private reject(socket: Duplex, status: number, message: string): void {
    const body = JSON.stringify({ error: message })
    const response =
      `HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? 'Error'}\r\n` +
      'Connection: close\r\n' +
      'Content-Type: application/json; charset=utf-8\r\n' +
      `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n` +
      body
    if (socket.writable) {
      socket.once('finish', () => socket.destroy())
      socket.end(response)
    } else {
      socket.destroy()
    }
  }

  // ───────────────────────────── Conexiones ─────────────────────────────

  private onConnection(ws: WebSocket, boardId: string, session: ActiveSession): void {
    let room: Room
    try {
      room = this.getRoom(boardId)
    } catch (err) {
      this.log.error(`No se pudo abrir la pizarra ${boardId}`, err)
      ws.close(1011, 'Error interno')
      return
    }
    const u = session.user
    const presence: PresenceUser = { id: u.id, name: u.displayName, color: u.color, initials: u.initials }
    const conn = new Conn(ws, u.id, session.tokenHash, presence, this.messageBurst)
    room.conns.set(ws, conn)

    ws.on('message', (data, isBinary) => {
      if (isBinary) this.onMessage(room, conn, toBytes(data))
    })
    ws.on('close', () => this.onClose(room, conn))
    ws.on('error', (err) => this.log.warn(`Error en WebSocket (${conn.userId} @ ${boardId}): ${err.message}`))
    ws.on('pong', () => {
      conn.alive = true
    })

    // Sync step 1: pedimos al cliente lo que tenga y nosotros no.
    this.send(conn, encodeMessage(MESSAGE_SYNC, (e) => syncProtocol.writeSyncStep1(e, room.doc)))
    // Estado de presencia actual de los demás.
    const states = room.awareness.getStates()
    if (states.size > 0) {
      const update = awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(states.keys()))
      this.send(conn, encodeMessage(MESSAGE_AWARENESS, (e) => encoding.writeVarUint8Array(e, update)))
    }
  }

  /** Token bucket por conexión. false = superó el ritmo permitido. */
  private takeToken(conn: Conn): boolean {
    const now = Date.now()
    const elapsed = now - conn.lastRefill
    if (elapsed > 0) {
      conn.tokens = Math.min(this.messageBurst, conn.tokens + (elapsed / 1000) * this.messagesPerSecond)
      conn.lastRefill = now
    }
    if (conn.tokens < 1) return false
    conn.tokens -= 1
    return true
  }

  private onMessage(room: Room, conn: Conn, data: Uint8Array): void {
    if (room.closed || !room.conns.has(conn.ws)) return
    if (!this.takeToken(conn)) {
      this.log.warn(`Demasiados mensajes de ${conn.userId} en ${room.id}: se corta la conexión`)
      conn.ws.close(CLOSE_POLICY, 'Demasiados mensajes')
      return
    }
    try {
      const decoder = decoding.createDecoder(data)
      const type = decoding.readVarUint(decoder)
      switch (type) {
        case MESSAGE_SYNC: {
          // Updates que agregan contenido (step 2 / update): cuidamos el tamaño total de la pizarra.
          const peek = decoding.createDecoder(data)
          decoding.readVarUint(peek)
          const syncType = decoding.readVarUint(peek)
          const addsContent = syncType === syncProtocol.messageYjsSyncStep2 || syncType === syncProtocol.messageYjsUpdate
          if (addsContent && room.approxBytes + data.length > this.maxDocBytes) {
            this.log.warn(
              `La pizarra ${room.id} superaría el tamaño máximo (${Math.round(this.maxDocBytes / 1024 / 1024)} MB): ` +
                `se rechaza un cambio de ${conn.userId}`,
            )
            conn.ws.close(CLOSE_TOO_BIG, 'La pizarra superó el tamaño máximo')
            return
          }
          const encoder = encoding.createEncoder()
          encoding.writeVarUint(encoder, MESSAGE_SYNC)
          // La conexión es el transactionOrigin: así sabemos quién editó y no le reenviamos su propio update.
          syncProtocol.readSyncMessage(decoder, encoder, room.doc, conn, (err) => {
            this.log.warn(`Update Yjs inválido de ${conn.userId} en ${room.id}: ${err.message}`)
          })
          if (addsContent) room.approxBytes += data.length
          if (encoding.length(encoder) > 1) this.send(conn, encoding.toUint8Array(encoder))
          break
        }
        case MESSAGE_AWARENESS:
          this.onAwarenessMessage(room, conn, decoding.readVarUint8Array(decoder))
          break
        case MESSAGE_QUERY_AWARENESS: {
          const ids = Array.from(room.awareness.getStates().keys())
          const update = awarenessProtocol.encodeAwarenessUpdate(room.awareness, ids)
          this.send(conn, encodeMessage(MESSAGE_AWARENESS, (e) => encoding.writeVarUint8Array(e, update)))
          break
        }
        default:
          // Tipos desconocidos (o auth): se ignoran.
          break
      }
    } catch (err) {
      this.log.warn(`Mensaje WS inválido de ${conn.userId} en ${room.id}: ${errorMessage(err)}`)
    }
  }

  /**
   * ¿Puede `conn` publicar awareness con este clientID? Lo reclama si está libre. Si lo tiene otra
   * conexión del MISMO usuario (reconexión: y-websocket reusa doc.clientID y el socket viejo puede
   * seguir medio abierto), se lo pasa a la nueva. De otro usuario: nunca.
   */
  private claimClientId(room: Room, conn: Conn, clientId: number): boolean {
    if (conn.clientIds.has(clientId)) return true
    if (clientId === room.awareness.clientID) return false
    for (const other of room.conns.values()) {
      if (other === conn || !other.clientIds.has(clientId)) continue
      if (other.userId !== conn.userId) return false
      other.clientIds.delete(clientId)
    }
    if (conn.clientIds.size >= AWARENESS_MAX_CLIENT_IDS) return false
    conn.clientIds.add(clientId)
    return true
  }

  /**
   * Awareness entrante: se decodifica, se filtra (clientIDs propios, estados acotados, `user` impuesto
   * por el servidor) y recién ahí se aplica y se reenvía a la sala.
   */
  private onAwarenessMessage(room: Room, conn: Conn, update: Uint8Array): void {
    const decoder = decoding.createDecoder(update)
    const count = decoding.readVarUint(decoder)
    if (count > AWARENESS_MAX_ENTRIES) {
      this.log.warn(`Awareness con ${count} entradas de ${conn.userId} en ${room.id}: se ignora`)
      return
    }
    const accepted: Array<{ clientId: number; clock: number; json: string }> = []
    for (let i = 0; i < count; i++) {
      const clientId = decoding.readVarUint(decoder)
      const clock = decoding.readVarUint(decoder)
      const raw = decoding.readVarString(decoder)
      if (raw.length > AWARENESS_MAX_STATE_CHARS) continue
      let state: unknown
      try {
        state = JSON.parse(raw)
      } catch {
        continue
      }
      if (state !== null && (typeof state !== 'object' || Array.isArray(state))) continue
      if (!this.claimClientId(room, conn, clientId)) continue
      const json = state === null ? 'null' : JSON.stringify({ ...(state as Record<string, unknown>), user: conn.presence })
      accepted.push({ clientId, clock, json })
    }
    if (!accepted.length) return
    const filtered = encoding.createEncoder()
    encoding.writeVarUint(filtered, accepted.length)
    for (const a of accepted) {
      encoding.writeVarUint(filtered, a.clientId)
      encoding.writeVarUint(filtered, a.clock)
      encoding.writeVarString(filtered, a.json)
    }
    awarenessProtocol.applyAwarenessUpdate(room.awareness, encoding.toUint8Array(filtered), conn)
  }

  private onClose(room: Room, conn: Conn): void {
    if (!room.conns.delete(conn.ws)) return
    if (room.closed) return
    // Solo los clientIDs que esta conexión todavía controla (una reconexión pudo habérselos llevado).
    const ids = Array.from(conn.clientIds)
    conn.clientIds.clear()
    if (ids.length) {
      awarenessProtocol.removeAwarenessStates(room.awareness, ids, null)
      // removeAwarenessStates conserva `meta`: sin esto el mapa crece con cada cliente que pasa.
      for (const id of ids) room.awareness.meta.delete(id)
    }
    if (room.conns.size === 0) this.unloadRoom(room)
  }

  private send(conn: Conn, message: Uint8Array): void {
    const ws = conn.ws
    if (ws.readyState !== WebSocket.OPEN) return
    try {
      ws.send(message, { binary: true }, (err) => {
        if (err) ws.terminate()
      })
    } catch {
      ws.terminate()
    }
  }

  private checkHeartbeats(): void {
    this.revalidateSessions()
    for (const room of this.rooms.values()) {
      for (const conn of room.conns.values()) {
        if (!conn.alive) {
          conn.ws.terminate()
          continue
        }
        conn.alive = false
        try {
          conn.ws.ping()
        } catch {
          conn.ws.terminate()
        }
      }
    }
  }

  /**
   * Cierra (4401) los sockets cuya sesión ya no vale: vencida, borrada (logout, cambio de contraseña
   * desde la CLI) o de un usuario deshabilitado. Corre en cada latido. Devuelve cuántos cerró.
   */
  revalidateSessions(now = Date.now()): number {
    const conns: Conn[] = []
    for (const room of this.rooms.values()) for (const conn of room.conns.values()) conns.push(conn)
    if (!conns.length) return 0
    const valid = new Map<string, boolean>()
    try {
      const stmt = this.db.prepare(
        `SELECT 1 AS ok FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`,
      )
      for (const conn of conns) {
        if (!valid.has(conn.sessionHash)) valid.set(conn.sessionHash, stmt.get(conn.sessionHash, now) !== undefined)
      }
    } catch (err) {
      // Ante un error de la base no cortamos a nadie: se reintenta en el próximo latido.
      this.log.warn(`No se pudieron revalidar las sesiones de tiempo real: ${errorMessage(err)}`)
      return 0
    }
    let closed = 0
    for (const conn of conns) {
      if (valid.get(conn.sessionHash)) continue
      conn.ws.close(CLOSE_SESSION_ENDED, 'La sesión terminó')
      closed++
    }
    return closed
  }

  // ───────────────────────────── Salas ─────────────────────────────

  private getRoom(boardId: string): Room {
    const existing = this.rooms.get(boardId)
    if (existing) return existing

    const room = new Room(boardId)
    const state = loadBoardState(this.db, boardId)
    if (state && state.length) Y.applyUpdate(room.doc, state, SERVER_ORIGIN)
    room.approxBytes = state?.length ?? 0

    room.doc.on('update', (update: Uint8Array, origin: unknown) => this.onDocUpdate(room, update, origin))
    room.awareness.on('update', (changes: AwarenessChanges, origin: unknown) => this.onAwarenessUpdate(room, changes, origin))

    const board = getBoard(this.db, boardId, { includeDeleted: true })
    room.lastAutoSnapshotAt = lastAutoSnapshot(this.db, boardId)?.createdAt ?? board?.createdAt ?? Date.now()
    // Nombre/emoji "en vivo" (meta) siguen a los de la base (renombres desde el dashboard, duplicados…).
    if (board) this.applyLiveMeta(room, { name: board.name, emoji: board.emoji })

    this.rooms.set(boardId, room)
    return room
  }

  private onDocUpdate(room: Room, update: Uint8Array, origin: unknown): void {
    const message = encodeMessage(MESSAGE_SYNC, (e) => syncProtocol.writeUpdate(e, update))
    for (const conn of room.conns.values()) {
      if (conn !== origin) this.send(conn, message)
    }
    room.dirty = true
    if (origin instanceof Conn) {
      room.userDirty = true
      room.changedSinceAutoSnapshot = true
      room.lastEditor = origin.userId
    }
    this.schedulePersist(room)
  }

  private onAwarenessUpdate(room: Room, { added, updated, removed }: AwarenessChanges, _origin: unknown): void {
    const changed = added.concat(updated, removed)
    if (!changed.length) return
    if (room.conns.size > 0) {
      const update = awarenessProtocol.encodeAwarenessUpdate(room.awareness, changed)
      const message = encodeMessage(MESSAGE_AWARENESS, (e) => encoding.writeVarUint8Array(e, update))
      // Se reenvía a TODOS (incluido el emisor), como el servidor de referencia de y-websocket:
      // el eco de su propio awareness mantiene vivo el watchdog de 30 s del cliente.
      for (const conn of room.conns.values()) this.send(conn, message)
    }
    // Estados que se fueron (null o vencidos) y que ya nadie controla: fuera también su `meta`.
    for (const id of removed) {
      if (!this.ownedByAnyConn(room, id)) room.awareness.meta.delete(id)
    }
  }

  private ownedByAnyConn(room: Room, clientId: number): boolean {
    for (const conn of room.conns.values()) if (conn.clientIds.has(clientId)) return true
    return false
  }

  private schedulePersist(room: Room): void {
    if (room.closed) return
    // Hay un reintento de guardado en espera: respetamos su backoff.
    if (room.saveFailures > 0 && room.timer) return
    const now = Date.now()
    if (room.timer) clearTimeout(room.timer)
    else room.firstDirtyAt = now
    const delay = Math.max(0, Math.min(this.persistDebounceMs, room.firstDirtyAt + this.persistMaxWaitMs - now))
    room.timer = setTimeout(() => this.onPersistTimer(room), delay)
  }

  private onPersistTimer(room: Room): void {
    const ok = this.flush(room)
    // Sala que quedó en memoria esperando poder guardarse (se fueron todos): ya se puede liberar.
    if (ok && room.conns.size === 0 && !room.dirty && !this.closing) this.destroyRoom(room)
  }

  /**
   * Guarda el estado de la sala si cambió. Síncrono (node:sqlite).
   * Devuelve true si el documento quedó persistido (o no había nada que guardar).
   *
   * El estado Yjs se guarda SOLO, antes que nada: el resumen (contadores, miniatura, versión
   * automática) va aparte y si falla no puede impedir que se guarde el documento.
   */
  private flush(room: Room): boolean {
    if (room.timer) {
      clearTimeout(room.timer)
      room.timer = null
    }
    if (!room.dirty && !room.userDirty) return true
    const now = Date.now()
    if (room.dirty) {
      room.dirty = false
      try {
        const state = Y.encodeStateAsUpdate(room.doc)
        saveBoardState(this.db, room.id, state, now)
        room.approxBytes = state.length
        room.saveFailures = 0
      } catch (err) {
        room.dirty = true
        room.saveFailures++
        this.log.error(`No se pudo guardar la pizarra ${room.id} (intento ${room.saveFailures})`, err)
        this.scheduleRetry(room)
        return false
      }
    }
    if (room.userDirty) this.updateSummary(room, now)
    return true
  }

  /** Reintento de guardado con espera creciente (5 s, 10 s, 20 s… hasta 1 min). */
  private scheduleRetry(room: Room): void {
    if (room.closed || this.closing) return
    const delay = Math.min(PERSIST_RETRY_MAX_MS, this.persistMaxWaitMs * 2 ** Math.min(room.saveFailures - 1, 10))
    room.timer = setTimeout(() => this.onPersistTimer(room), delay)
    room.timer.unref()
  }

  /** Contadores + miniatura + versión automática. Un error acá se loguea y NO bloquea el guardado. */
  private updateSummary(room: Room, now: number): void {
    room.userDirty = false
    const prevChanged = room.changedSinceAutoSnapshot
    const prevAutoAt = room.lastAutoSnapshotAt
    try {
      const content = readContent(room.doc)
      const summary = summarizeContent(content)
      tx(this.db, () => {
        touchBoardContent(this.db, room.id, summary, room.lastEditor, now)
        this.maybeAutoSnapshot(room, content, now)
      })
    } catch (err) {
      // Se vuelve a intentar con el próximo cambio (sin reintentos propios: si el error es del
      // contenido, reintentar en bucle no sirve; el documento ya quedó guardado).
      room.userDirty = true
      room.changedSinceAutoSnapshot = prevChanged
      room.lastAutoSnapshotAt = prevAutoAt
      this.log.error(`No se pudo actualizar el resumen de la pizarra ${room.id}`, err)
    }
  }

  private maybeAutoSnapshot(room: Room, content: BoardContent, now: number): void {
    if (!room.changedSinceAutoSnapshot) return
    if (now - room.lastAutoSnapshotAt < this.autoSnapshotIntervalMs) return
    room.changedSinceAutoSnapshot = false
    room.lastAutoSnapshotAt = now
    const json = JSON.stringify(content)
    if (Buffer.byteLength(json) > SNAPSHOT_MAX_BYTES) {
      this.log.warn(`La pizarra ${room.id} es demasiado grande para guardar una versión automática`)
      return
    }
    const last = lastAutoSnapshot(this.db, room.id)
    if (last && last.contentJson === json) return
    createSnapshot(this.db, {
      boardId: room.id,
      label: AUTO_SNAPSHOT_LABEL,
      auto: true,
      createdBy: room.lastEditor,
      content,
      now,
    })
  }

  /** Se fue el último: guardar y liberar. Si no se pudo guardar, la sala queda en memoria reintentando. */
  private unloadRoom(room: Room): void {
    if (this.flush(room)) {
      this.destroyRoom(room)
      return
    }
    this.log.warn(`La pizarra ${room.id} queda en memoria hasta que se pueda guardar`)
  }

  private destroyRoom(room: Room): void {
    if (room.closed) return
    room.closed = true
    if (room.timer) clearTimeout(room.timer)
    room.timer = null
    room.awareness.destroy()
    room.doc.destroy()
    if (this.rooms.get(room.id) === room) this.rooms.delete(room.id)
  }

  /**
   * Último recurso al apagar con un guardado fallido: vuelca el estado a DATA_DIR/rescate/.
   * Al arrancar, `recoverRescuedStates` (boards.ts) lo mezcla con lo guardado en la base.
   */
  private writeRescue(room: Room): void {
    if (this.dataDir === ':memory:') {
      this.log.error(`Se perdieron cambios sin guardar de la pizarra ${room.id} (base en memoria)`)
      return
    }
    try {
      const dir = path.join(this.dataDir, RESCUE_DIRNAME)
      fs.mkdirSync(dir, { recursive: true })
      const file = path.join(dir, `${room.id}-${Date.now()}.yjs`)
      fs.writeFileSync(file, Y.encodeStateAsUpdate(room.doc), { mode: 0o600 })
      this.log.error(`⚠ No se pudo guardar la pizarra ${room.id} en la base: sus cambios quedaron en ${file} y se recuperan al reiniciar`)
    } catch (err) {
      this.log.error(`Se perdieron cambios sin guardar de la pizarra ${room.id}`, err)
    }
  }

  private applyLiveMeta(room: Room, patch: LiveMeta): void {
    const meta = room.doc.getMap<unknown>('meta')
    const changes = (Object.entries(patch) as Array<[keyof LiveMeta, string | undefined]>).filter(
      ([k, v]) => v !== undefined && meta.get(k) !== v,
    )
    if (!changes.length) return
    room.doc.transact(() => {
      for (const [k, v] of changes) meta.set(k, v)
    }, SERVER_ORIGIN)
  }

  // ───────────────────────────── RealtimeHub (lo usa la API) ─────────────────────────────

  activeUsers(boardId: string): string[] {
    const room = this.rooms.get(boardId)
    if (!room) return []
    const ids: string[] = []
    for (const conn of room.conns.values()) if (!ids.includes(conn.userId)) ids.push(conn.userId)
    return ids
  }

  currentState(boardId: string): Uint8Array | null {
    const room = this.rooms.get(boardId)
    return room && !room.closed ? Y.encodeStateAsUpdate(room.doc) : null
  }

  currentContent(boardId: string): BoardContent | null {
    const room = this.rooms.get(boardId)
    return room && !room.closed ? readContent(room.doc) : null
  }

  closeBoard(boardId: string, code: number, reason: string): void {
    const room = this.rooms.get(boardId)
    if (!room) return
    for (const conn of room.conns.values()) conn.ws.close(code, reason)
  }

  closeSessions(tokenHashes: string[], code: number, reason: string): void {
    if (!tokenHashes.length) return
    const set = new Set(tokenHashes)
    for (const room of this.rooms.values()) {
      for (const conn of room.conns.values()) if (set.has(conn.sessionHash)) conn.ws.close(code, reason)
    }
  }

  setLiveMeta(boardId: string, meta: LiveMeta): void {
    const room = this.rooms.get(boardId)
    if (room && !room.closed) this.applyLiveMeta(room, meta)
  }

  /** Guarda ya todas las salas con cambios pendientes (y libera las que esperaban para guardarse). */
  flushAll(): void {
    for (const room of Array.from(this.rooms.values())) this.onPersistTimer(room)
  }

  stats(): { rooms: number; connections: number } {
    let connections = 0
    for (const room of this.rooms.values()) connections += room.conns.size
    return { rooms: this.rooms.size, connections }
  }

  /** Apagado prolijo: guarda todo, cierra conexiones (1001, el cliente reintenta) y libera memoria. */
  close(): void {
    if (this.closing) return
    this.closing = true
    clearInterval(this.heartbeat)
    for (const room of Array.from(this.rooms.values())) {
      if (!this.flush(room)) this.writeRescue(room)
      for (const conn of room.conns.values()) {
        try {
          conn.ws.close(CLOSE_GOING_AWAY, 'El servidor se está reiniciando')
        } catch {
          conn.ws.terminate()
        }
      }
      this.destroyRoom(room)
    }
    // Las que no respondan el cierre en 2 s se cortan.
    const clients = Array.from(this.wss.clients)
    if (clients.length) {
      const t = setTimeout(() => clients.forEach((ws) => ws.terminate()), 2000)
      t.unref()
    }
    this.wss.close()
  }
}

function headerString(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}
