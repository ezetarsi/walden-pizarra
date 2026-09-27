import * as Y from 'yjs'
import { WebSocket } from 'ws'
import { WebsocketProvider } from 'y-websocket'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BoardResponse, SnapshotsResponse } from '../shared/types'
import { makeNode } from '../shared/defaults'
import * as encoding from 'lib0/encoding'
import { addNodes, nodesMap, patchNodeData, readNode, LOCAL_ORIGIN } from '../shared/yboard'
import { loadBoardContent } from './boards'
import { openDb } from './db'
import { silentLogger } from './log'
import { MESSAGE_AWARENESS } from './realtime'
import { startServer, type RunningServer } from './server'
import { makeTempDir, removeDir, sessionCookieFrom, sleep, TEST_PASSWORDS, testConfig, waitFor } from './testing'
import { setUserDisabled } from './users'

/** WebSocket de `ws` que manda la cookie de sesión (y opcionalmente un Origin) en el handshake. */
function wsWithCookie(cookie: string, origin?: string) {
  return class CookieWebSocket extends WebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols, { headers: { Cookie: cookie, ...(origin ? { Origin: origin } : {}) } })
    }
  }
}

/** Mensaje de awareness de y-websocket con las entradas dadas (clientID, clock, estado). */
function awarenessMessage(entries: Array<{ clientId: number; clock: number; state: unknown }>): Uint8Array {
  const update = encoding.createEncoder()
  encoding.writeVarUint(update, entries.length)
  for (const e of entries) {
    encoding.writeVarUint(update, e.clientId)
    encoding.writeVarUint(update, e.clock)
    encoding.writeVarString(update, JSON.stringify(e.state))
  }
  const msg = encoding.createEncoder()
  encoding.writeVarUint(msg, MESSAGE_AWARENESS)
  encoding.writeVarUint8Array(msg, encoding.toUint8Array(update))
  return encoding.toUint8Array(msg)
}

/** Intenta abrir un WS "a mano" y devuelve el status HTTP del rechazo (o 101 si se abrió). */
function tryConnect(url: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers })
    ws.on('open', () => {
      ws.close()
      resolve(101)
    })
    ws.on('unexpected-response', (req, res) => {
      resolve(res.statusCode ?? 0)
      req.destroy()
    })
    ws.on('error', () => {})
  })
}

describe('tiempo real (y-websocket)', () => {
  let srv: RunningServer
  let dir: string
  let base: string
  let wsBase: string
  const cookies: Record<string, string> = {}
  const providers: WebsocketProvider[] = []

  async function api<T>(method: string, path: string, who: string, body?: unknown): Promise<{ status: number; data: T }> {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { Cookie: cookies[who], ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    return { status: res.status, data: (text ? JSON.parse(text) : undefined) as T }
  }

  function connect(who: string, boardId: string, doc = new Y.Doc()): WebsocketProvider {
    const provider = new WebsocketProvider(wsBase, boardId, doc, {
      // El tipo espera el WebSocket global (DOM/undici); la clase de `ws` es compatible en runtime.
      WebSocketPolyfill: wsWithCookie(cookies[who]) as unknown as typeof globalThis.WebSocket,
      // Sin BroadcastChannel: si no, dos providers del mismo proceso se sincronizarían sin pasar por el servidor.
      disableBc: true,
      maxBackoffTime: 200,
    })
    providers.push(provider)
    return provider
  }

  /** WebSocket "a mano" (sin y-websocket) ya abierto, para mandar mensajes que un cliente normal no mandaría. */
  function rawSocket(who: string, boardId: string): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsBase}/${boardId}`, { headers: { Cookie: cookies[who] } })
      ws.on('open', () => resolve(ws))
      ws.on('error', reject)
    })
  }

  beforeAll(async () => {
    dir = makeTempDir()
    srv = await startServer({
      config: testConfig(dir),
      log: silentLogger,
      realtime: { persistDebounceMs: 30, persistMaxWaitMs: 150, autoSnapshotIntervalMs: 0 },
    })
    base = srv.url
    wsBase = base.replace(/^http/, 'ws') + '/ws'
    for (const who of ['ezequiel', 'brian'] as const) {
      const res = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: who, password: TEST_PASSWORDS[who] }),
      })
      expect(res.status).toBe(200)
      cookies[who] = sessionCookieFrom(res)!
    }
  })

  afterAll(async () => {
    for (const p of providers) p.destroy()
    await srv?.close()
    removeDir(dir)
  })

  it('rechaza el upgrade sin sesión (401), con Origin ajeno (403) o pizarra inexistente (404)', async () => {
    const { data } = await api<BoardResponse>('POST', '/api/boards', 'ezequiel', { name: 'Rechazos' })
    const url = `${wsBase}/${data.board.id}`
    expect(await tryConnect(url, {})).toBe(401)
    expect(await tryConnect(url, { Cookie: 'walden_sid=inventado' })).toBe(401)
    expect(await tryConnect(url, { Cookie: cookies.ezequiel, Origin: 'https://malicioso.example' })).toBe(403)
    expect(await tryConnect(`${wsBase}/noexiste123`, { Cookie: cookies.ezequiel })).toBe(404)
    expect(await tryConnect(url, { Cookie: cookies.ezequiel, Origin: base })).toBe(101)
  })

  it('dos usuarios editan en vivo, se ven (awareness) y todo queda guardado al desconectarse', async () => {
    const { data } = await api<BoardResponse>('POST', '/api/boards', 'ezequiel', { name: 'En vivo' })
    const boardId = data.board.id

    const docA = new Y.Doc()
    const docB = new Y.Doc()
    const a = connect('ezequiel', boardId, docA)
    const b = connect('brian', boardId, docB)
    await waitFor(() => a.synced && b.synced, 'sync inicial')
    expect(docA.getMap('meta').get('name')).toBe('En vivo')

    // Presencia
    a.awareness.setLocalState({ user: { id: 'ezequiel', name: 'Ezequiel', color: '#8b5cf6', initials: 'E' } })
    await waitFor(
      () => Array.from(b.awareness.getStates().values()).some((s) => (s as { user?: { id?: string } }).user?.id === 'ezequiel'),
      'awareness de A en B',
    )

    // activeUsers en la API
    const live = await api<BoardResponse>('GET', `/api/boards/${boardId}`, 'brian')
    expect([...live.data.board.activeUsers].sort()).toEqual(['brian', 'ezequiel'])

    // A crea un nodo → llega a B
    const node = makeNode('system', { x: 100, y: 50 }, { data: { title: 'ECOMAP', status: 'reemplazar' }, userId: 'ezequiel' })
    addNodes(docA, [node], LOCAL_ORIGIN)
    await waitFor(() => readNode(docB, node.id) !== null, 'nodo de A en B')
    expect(readNode(docB, node.id)?.data.title).toBe('ECOMAP')

    // Renombrar desde la API se propaga al doc en vivo (nombre y emoji)
    expect(docB.getMap('meta').get('emoji')).toBe('🗺️')
    await api('PATCH', `/api/boards/${boardId}`, 'ezequiel', { name: 'En vivo (renombrada)', emoji: '🚀' })
    await waitFor(() => docB.getMap('meta').get('name') === 'En vivo (renombrada)', 'nombre en vivo')
    await waitFor(() => docA.getMap('meta').get('emoji') === '🚀', 'emoji en vivo')

    // B edita el nodo → llega a A (B queda como último editor)
    patchNodeData(docB, node.id, { title: 'ECOMAP (a reemplazar)' }, { userId: 'brian' })
    await waitFor(() => readNode(docA, node.id)?.data.title === 'ECOMAP (a reemplazar)', 'edición de B en A')

    // Versión manual con la sala abierta: sale del estado en memoria
    const snap = await api<{ snapshot: { nodeCount: number } }>('POST', `/api/boards/${boardId}/snapshots`, 'brian', { label: 'En caliente' })
    expect(snap.status).toBe(201)
    expect(snap.data.snapshot.nodeCount).toBe(1)

    // Al irse A, B deja de ver su presencia
    a.destroy()
    await waitFor(() => b.awareness.getStates().size <= 1, 'limpieza de awareness de A')
    b.destroy()
    await waitFor(() => srv.realtime.stats().rooms === 0, 'sala liberada')

    // Persistido en board_docs + resumen actualizado
    const saved = loadBoardContent(srv.db, boardId)
    expect(saved.nodes.map((n) => n.data.title)).toEqual(['ECOMAP (a reemplazar)'])
    const after = await api<BoardResponse>('GET', `/api/boards/${boardId}`, 'ezequiel')
    expect(after.data.board).toMatchObject({ nodeCount: 1, edgeCount: 0, updatedBy: 'brian', activeUsers: [] })
    expect(after.data.board.preview).toHaveLength(1)

    // Versión automática (intervalo 0 en este test)
    const snaps = await api<SnapshotsResponse>('GET', `/api/boards/${boardId}/snapshots`, 'ezequiel')
    expect(snaps.data.snapshots.some((s) => s.auto && s.label === 'Guardado automático' && s.nodeCount === 1)).toBe(true)

    // Reabrir: se carga desde la base
    const docC = new Y.Doc()
    const c = connect('ezequiel', boardId, docC)
    await waitFor(() => c.synced, 'sync de C')
    expect(readNode(docC, node.id)?.data.title).toBe('ECOMAP (a reemplazar)')
    expect(docC.getMap('meta').get('name')).toBe('En vivo (renombrada)')
    c.destroy()
    await waitFor(() => srv.realtime.stats().rooms === 0, 'sala liberada otra vez')
  })

  it('al eliminar la pizarra se cierran los sockets con 4404 y el cliente no reintenta', async () => {
    const { data } = await api<BoardResponse>('POST', '/api/boards', 'ezequiel', { name: 'A borrar' })
    const boardId = data.board.id
    const p = connect('brian', boardId)
    await waitFor(() => p.synced, 'sync')
    let closedCode = 0
    p.on('closed', (e: { code: number }) => {
      closedCode = e.code
    })
    const del = await api('DELETE', `/api/boards/${boardId}`, 'ezequiel')
    expect(del.status).toBe(204)
    await waitFor(() => closedCode === 4404, 'cierre 4404')
    expect(p.shouldConnect).toBe(false)
    await waitFor(() => srv.realtime.stats().rooms === 0, 'sala liberada')
    p.destroy()
  })

  it('un nodo corrupto (tipo desconocido) no frena el guardado ni el duplicado', async () => {
    const { data } = await api<BoardResponse>('POST', '/api/boards', 'ezequiel', { name: 'Nodo raro' })
    const boardId = data.board.id
    const doc = new Y.Doc()
    const p = connect('ezequiel', boardId, doc)
    await waitFor(() => p.synced, 'sync')
    // Un cliente modificado escribe un nodo con un tipo que no existe…
    doc.transact(() => {
      const y = new Y.Map<unknown>()
      y.set('id', 'raro')
      y.set('type', 'foo')
      y.set('position', { x: NaN, y: 0 })
      y.set('data', { kind: 'foo', title: 'raro', accent: 'x'.repeat(1000) })
      nodesMap(doc).set('raro', y)
    }, LOCAL_ORIGIN)
    // …y después alguien agrega un nodo normal.
    const node = makeNode('note', { x: 0, y: 0 }, { data: { title: 'Sigue guardando' } })
    addNodes(doc, [node], LOCAL_ORIGIN)
    await waitFor(() => loadBoardContent(srv.db, boardId).nodes.some((n) => n.id === node.id), 'guardado del nodo válido')
    const board = await api<BoardResponse>('GET', `/api/boards/${boardId}`, 'ezequiel')
    expect(board.data.board.nodeCount).toBe(1)
    const dup = await api<BoardResponse>('POST', `/api/boards/${boardId}/duplicate`, 'ezequiel')
    expect(dup.status).toBe(201)
    p.destroy()
    await waitFor(() => srv.realtime.stats().rooms === 0, 'sala liberada')
  })

  it('si el guardado falla al irse el último, la sala queda en memoria y se guarda al recuperarse la base', async () => {
    const { data } = await api<BoardResponse>('POST', '/api/boards', 'ezequiel', { name: 'Disco lleno' })
    const boardId = data.board.id
    const doc = new Y.Doc()
    const p = connect('ezequiel', boardId, doc)
    await waitFor(() => p.synced, 'sync')
    const failSql = (op: string) =>
      `CREATE TRIGGER falla_${op.toLowerCase()} BEFORE ${op} ON board_docs WHEN NEW.board_id = '${boardId}'
       BEGIN SELECT RAISE(ABORT, 'disco lleno'); END`
    srv.db.exec(failSql('INSERT'))
    srv.db.exec(failSql('UPDATE'))
    try {
      const node = makeNode('note', { x: 0, y: 0 }, { data: { title: 'No me pierdas' } })
      addNodes(doc, [node], LOCAL_ORIGIN)
      await waitFor(() => srv.realtime.stats().connections === 1 && srv.realtime.currentContent(boardId)?.nodes.length === 1, 'nodo en el servidor')
      p.destroy()
      await waitFor(() => srv.realtime.stats().connections === 0, 'desconexión')
      await sleep(300)
      // No se pudo guardar: la sala sigue viva con el cambio.
      expect(srv.realtime.currentContent(boardId)?.nodes.map((n) => n.id)).toEqual([node.id])
      expect(loadBoardContent(srv.db, boardId).nodes).toEqual([])
    } finally {
      srv.db.exec('DROP TRIGGER IF EXISTS falla_insert')
      srv.db.exec('DROP TRIGGER IF EXISTS falla_update')
    }
    await waitFor(() => loadBoardContent(srv.db, boardId).nodes.length === 1, 'guardado al reintentar', 8000)
    await waitFor(() => srv.realtime.currentContent(boardId) === null, 'sala liberada después de guardar', 8000)
  })

  it('deshabilitar un usuario desde la CLI (otro proceso) corta sus sockets en el próximo latido (4401)', async () => {
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'valentin', password: TEST_PASSWORDS.valentin }),
    })
    cookies.valentin = sessionCookieFrom(login)!
    const { data } = await api<BoardResponse>('POST', '/api/boards', 'ezequiel', { name: 'CLI' })
    const p = connect('valentin', data.board.id)
    await waitFor(() => p.synced, 'sync')
    let closedCode = 0
    p.on('closed', (e: { code: number }) => {
      closedCode = e.code
    })
    expect(srv.realtime.revalidateSessions()).toBe(0)
    // La CLI abre su propia conexión a la base: el servidor no se entera por ningún otro lado.
    const cli = openDb(dir)
    try {
      setUserDisabled(cli, 'valentin', true)
      expect(srv.realtime.revalidateSessions()).toBe(1)
      await waitFor(() => closedCode === 4401, 'cierre 4401')
    } finally {
      setUserDisabled(cli, 'valentin', false)
      cli.close()
    }
    p.destroy()
  })

  it('awareness: el servidor impone la identidad y no deja tocar la presencia de otro', async () => {
    const { data } = await api<BoardResponse>('POST', '/api/boards', 'ezequiel', { name: 'Presencia' })
    const boardId = data.board.id
    const watcher = connect('ezequiel', boardId)
    const liar = connect('brian', boardId)
    await waitFor(() => watcher.synced && liar.synced, 'sync')
    watcher.awareness.setLocalState({ user: { id: 'ezequiel', name: 'Ezequiel', color: '#8b5cf6', initials: 'E' } })
    // Brian dice ser Ezequiel…
    liar.awareness.setLocalState({ user: { id: 'ezequiel', name: 'Ezequiel', color: '#000000', initials: 'E' }, cursor: { x: 1, y: 2 } })
    const stateOf = (id: number) => watcher.awareness.getStates().get(id) as { user?: { id?: string; color?: string } } | undefined
    await waitFor(() => stateOf(liar.awareness.clientID)?.user?.id === 'brian', 'identidad real de Brian')
    expect(stateOf(liar.awareness.clientID)?.user?.color).toBe('#f59e0b')
    await waitFor(() => liar.awareness.getStates().has(watcher.awareness.clientID), 'presencia de Ezequiel en Brian')

    // …y con un socket propio intenta borrar la presencia de Ezequiel y llenar el servidor de clientIDs.
    const raw = await rawSocket('brian', boardId)
    const kill = awarenessMessage([{ clientId: watcher.awareness.clientID, clock: 1_000_000, state: null }])
    const flood = awarenessMessage(Array.from({ length: 5000 }, (_, i) => ({ clientId: 900_000 + i, clock: 1, state: null })))
    raw.send(kill)
    raw.send(flood)
    await sleep(200)
    const room = (srv.realtime as unknown as { rooms: Map<string, { awareness: { meta: Map<number, unknown> } }> }).rooms.get(boardId)!
    expect(room.awareness.meta.size).toBeLessThan(10)
    // La presencia de Ezequiel sigue ahí (para el servidor y para los demás).
    expect(liar.awareness.getStates().get(watcher.awareness.clientID)).toBeTruthy()
    raw.close()
    watcher.destroy()
    liar.destroy()
    await waitFor(() => srv.realtime.stats().rooms === 0, 'sala liberada')
  })

  it('awareness: una reconexión del mismo usuario se queda con su clientID y el socket viejo no lo borra al cerrarse', async () => {
    const { data } = await api<BoardResponse>('POST', '/api/boards', 'ezequiel', { name: 'Reconexión' })
    const boardId = data.board.id
    const watcher = connect('ezequiel', boardId)
    await waitFor(() => watcher.synced, 'sync')
    const state = { user: { id: 'brian', name: 'Brian', color: '#f59e0b', initials: 'B' } }
    const oldSocket = await rawSocket('brian', boardId)
    oldSocket.send(awarenessMessage([{ clientId: 4242, clock: 1, state }]))
    await waitFor(() => watcher.awareness.getStates().has(4242), 'presencia inicial')
    const newSocket = await rawSocket('brian', boardId)
    newSocket.send(awarenessMessage([{ clientId: 4242, clock: 2, state: { ...state, cursor: { x: 3, y: 4 } } }]))
    await waitFor(() => (watcher.awareness.getStates().get(4242) as { cursor?: unknown })?.cursor !== undefined, 'update de la reconexión')
    oldSocket.close()
    await sleep(200)
    expect(watcher.awareness.getStates().has(4242)).toBe(true)
    // Al cerrar el socket que sí la controla, se va.
    newSocket.close()
    await waitFor(() => !watcher.awareness.getStates().has(4242), 'limpieza al cerrar la reconexión')
    watcher.destroy()
    await waitFor(() => srv.realtime.stats().rooms === 0, 'sala liberada')
  })

  it('cerrar sesión corta los sockets de esa sesión (4401)', async () => {
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'brian', password: TEST_PASSWORDS.brian }),
    })
    cookies.temp = sessionCookieFrom(login)!
    const { data } = await api<BoardResponse>('POST', '/api/boards', 'ezequiel', { name: 'Logout' })
    const p = connect('temp', data.board.id)
    await waitFor(() => p.synced, 'sync')
    let closedCode = 0
    p.on('closed', (e: { code: number }) => {
      closedCode = e.code
    })
    const out = await api('POST', '/api/auth/logout', 'temp')
    expect(out.status).toBe(204)
    await waitFor(() => closedCode === 4401, 'cierre 4401')
    p.destroy()
  })
})
