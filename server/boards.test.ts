import fs from 'node:fs'
import path from 'node:path'
import * as Y from 'yjs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BoardResponse, BoardsResponse, SnapshotResponse, SnapshotsResponse, TemplatesResponse } from '../shared/types'
import { getTemplate, templateMetas } from '../shared/templates'
import { makeEdge, makeNode } from '../shared/defaults'
import { addEdges, addNodes, readContent, SERVER_ORIGIN } from '../shared/yboard'
import { createApp } from './app'
import { copyName, getBoard, loadBoardContent, loadBoardState, recoverRescuedStates, RESCUE_DIRNAME, saveBoardState } from './boards'
import { getMeta } from './db'
import { silentLogger } from './log'
import { seedBoards } from './seed'
import { buildCsp, HSTS } from './security'
import {
  AUTO_SNAPSHOT_LABEL,
  countManualSnapshots,
  createSnapshot,
  listSnapshots,
  MANUAL_SNAPSHOTS_MAX,
  pruneAutoSnapshots,
  SnapshotTooLargeError,
} from './snapshots'
import { jsonInit, loginAs, makeTempDir, makeTestApp, removeDir, type TestApp } from './testing'

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T
}

describe('semilla de pizarras', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await makeTestApp()
  })
  afterAll(() => t.cleanup())

  it('crea las pizarras de ejemplo una sola vez (meta.seed_version)', async () => {
    expect(getMeta(t.db, 'seed_version')).toBe('1')
    const cookie = await loginAs(t.app, 'brian')
    const { boards } = await json<BoardsResponse>(await t.app.request('/api/boards', { headers: { Cookie: cookie } }))
    const expected = [
      ['ecosistema', 'Ecosistema Walden', '🌐'],
      ['roadmap', 'Roadmap del proyecto', '🗺️'],
      ['brainstorm', 'Ideas y preguntas', '💡'],
    ].filter(([id]) => getTemplate(id as 'ecosistema'))
    if (expected.length) {
      expect(boards.map((b) => [b.name, b.emoji])).toEqual(expected.map(([, n, e]) => [n, e]))
    } else {
      expect(boards.map((b) => b.name)).toEqual(['Primera pizarra'])
    }
    for (const b of boards) expect(b.createdBy).toBe('ezequiel')
    expect(seedBoards(t.db, silentLogger)).toEqual([])
  })
})

describe('API de pizarras', () => {
  let t: TestApp
  let cookie: string
  let brianCookie: string
  const auth = () => ({ Cookie: cookie })

  beforeAll(async () => {
    t = await makeTestApp()
    cookie = await loginAs(t.app, 'ezequiel')
    brianCookie = await loginAs(t.app, 'brian')
  })
  afterAll(() => t.cleanup())

  it('GET /api/templates devuelve las plantillas disponibles', async () => {
    const res = await t.app.request('/api/templates', { headers: auth() })
    const { templates } = await json<TemplatesResponse>(res)
    expect(templates).toEqual(templateMetas())
    expect(templates.some((x) => x.id === 'blank')).toBe(true)
  })

  it('crear: valida y usa defaults (plantilla en blanco, emoji 🗺️)', async () => {
    const res = await t.app.request('/api/boards', jsonInit('POST', { name: '  Mapa de prueba  ' }, auth()))
    expect(res.status).toBe(201)
    const { board } = await json<BoardResponse>(res)
    expect(board).toMatchObject({
      name: 'Mapa de prueba',
      emoji: '🗺️',
      description: '',
      createdBy: 'ezequiel',
      updatedBy: 'ezequiel',
      nodeCount: 0,
      edgeCount: 0,
      preview: [],
      activeUsers: [],
    })
    expect(board.id).toMatch(/^[0-9a-z]{12}$/)
    // El doc guarda el nombre "en vivo" para la barra superior.
    const doc = new Y.Doc()
    Y.applyUpdate(doc, loadBoardState(t.db, board.id)!)
    expect(doc.getMap('meta').get('name')).toBe('Mapa de prueba')

    for (const body of [{}, { name: '' }, { name: '   ' }, { name: 'x'.repeat(81) }, { name: 'ok', emoji: 'x'.repeat(17) }, { name: 'ok', description: 'x'.repeat(281) }, { name: 'ok', template: 'inexistente' }]) {
      const bad = await t.app.request('/api/boards', jsonInit('POST', body, auth()))
      expect(bad.status, JSON.stringify(body)).toBe(400)
      expect(typeof (await json<{ error: string }>(bad)).error).toBe('string')
    }
  })

  it('crear desde plantilla (o 400 si la plantilla todavía no existe)', async () => {
    const res = await t.app.request('/api/boards', jsonInit('POST', { name: 'Eco', template: 'ecosistema', emoji: '🌐', description: 'Desc' }, auth()))
    const tpl = getTemplate('ecosistema')
    if (!tpl) {
      expect(res.status).toBe(400)
      expect(await json(res)).toEqual({ error: 'Esa plantilla no existe' })
      return
    }
    expect(res.status).toBe(201)
    const { board } = await json<BoardResponse>(res)
    const content = tpl.build()
    expect(board.nodeCount).toBe(content.nodes.length)
    expect(board.preview.length).toBe(Math.min(400, content.nodes.length))
    expect(loadBoardContent(t.db, board.id).nodes).toHaveLength(content.nodes.length)
  })

  it('listar (orden por última edición), obtener, 404', async () => {
    const a = await json<BoardResponse>(await t.app.request('/api/boards', jsonInit('POST', { name: 'Primera' }, auth())))
    await new Promise((r) => setTimeout(r, 5))
    const b = await json<BoardResponse>(await t.app.request('/api/boards', jsonInit('POST', { name: 'Segunda' }, auth())))
    const { boards } = await json<BoardsResponse>(await t.app.request('/api/boards', { headers: auth() }))
    const ids = boards.map((x) => x.id)
    expect(ids.indexOf(b.board.id)).toBeLessThan(ids.indexOf(a.board.id))
    for (let i = 1; i < boards.length; i++) expect(boards[i - 1].updatedAt).toBeGreaterThanOrEqual(boards[i].updatedAt)

    const one = await t.app.request(`/api/boards/${a.board.id}`, { headers: auth() })
    expect(one.status).toBe(200)
    expect((await json<BoardResponse>(one)).board.name).toBe('Primera')
    const missing = await t.app.request('/api/boards/noexiste123', { headers: auth() })
    expect(missing.status).toBe(404)
    expect(await json(missing)).toEqual({ error: 'No encontramos esta pizarra' })
    expect((await t.app.request('/api/boards/..%2F..', { headers: auth() })).status).toBe(404)
  })

  it('PATCH renombra y registra quién editó', async () => {
    const { board } = await json<BoardResponse>(await t.app.request('/api/boards', jsonInit('POST', { name: 'Viejo' }, auth())))
    const res = await t.app.request(
      `/api/boards/${board.id}`,
      jsonInit('PATCH', { name: 'Nuevo nombre', emoji: '🚀', description: 'Algo' }, { Cookie: brianCookie }),
    )
    expect(res.status).toBe(200)
    const updated = (await json<BoardResponse>(res)).board
    expect(updated).toMatchObject({ name: 'Nuevo nombre', emoji: '🚀', description: 'Algo', updatedBy: 'brian' })
    expect(updated.updatedAt).toBeGreaterThanOrEqual(board.updatedAt)
    const bad = await t.app.request(`/api/boards/${board.id}`, jsonInit('PATCH', { name: '' }, auth()))
    expect(bad.status).toBe(400)
    expect((await t.app.request('/api/boards/noexiste', jsonInit('PATCH', { name: 'x' }, auth()))).status).toBe(404)
  })

  it('duplicar copia el estado Yjs y agrega "(copia)"', async () => {
    const { board } = await json<BoardResponse>(await t.app.request('/api/boards', jsonInit('POST', { name: 'Original', emoji: '🧪', description: 'D' }, auth())))
    // Le cargamos contenido directamente al estado guardado.
    const doc = new Y.Doc()
    Y.applyUpdate(doc, loadBoardState(t.db, board.id)!)
    const n1 = makeNode('system', { x: 0, y: 0 }, { data: { title: 'ECOMAP', status: 'reemplazar' } })
    const n2 = makeNode('system', { x: 400, y: 0 }, { data: { title: 'ERP Walden' } })
    addNodes(doc, [n1, n2], SERVER_ORIGIN)
    addEdges(doc, [makeEdge(n1.id, n2.id, { data: { kind: 'reemplaza' } })], SERVER_ORIGIN)
    saveBoardState(t.db, board.id, Y.encodeStateAsUpdate(doc))

    const res = await t.app.request(`/api/boards/${board.id}/duplicate`, { method: 'POST', headers: { Cookie: brianCookie } })
    expect(res.status).toBe(201)
    const copy = (await json<BoardResponse>(res)).board
    expect(copy.id).not.toBe(board.id)
    expect(copy).toMatchObject({ name: 'Original (copia)', emoji: '🧪', description: 'D', createdBy: 'brian', nodeCount: 2, edgeCount: 1 })
    expect(copy.preview).toHaveLength(2)
    expect(loadBoardContent(t.db, copy.id)).toEqual(readContent(doc))
    // El nombre en vivo del doc copiado es el de la copia.
    const copyDoc = new Y.Doc()
    Y.applyUpdate(copyDoc, loadBoardState(t.db, copy.id)!)
    expect(copyDoc.getMap('meta').get('name')).toBe('Original (copia)')

    expect(copyName('x'.repeat(80))).toHaveLength(80)
    expect(copyName('x'.repeat(80)).endsWith(' (copia)')).toBe(true)
  })

  it('eliminar es borrado lógico (204) y después 404', async () => {
    const { board } = await json<BoardResponse>(await t.app.request('/api/boards', jsonInit('POST', { name: 'Para borrar' }, auth())))
    const res = await t.app.request(`/api/boards/${board.id}`, { method: 'DELETE', headers: auth() })
    expect(res.status).toBe(204)
    expect((await t.app.request(`/api/boards/${board.id}`, { headers: auth() })).status).toBe(404)
    const { boards } = await json<BoardsResponse>(await t.app.request('/api/boards', { headers: auth() }))
    expect(boards.some((b) => b.id === board.id)).toBe(false)
    expect((await t.app.request(`/api/boards/${board.id}`, { method: 'DELETE', headers: auth() })).status).toBe(404)
    expect((await t.app.request(`/api/boards/${board.id}/duplicate`, { method: 'POST', headers: auth() })).status).toBe(404)
    // Sigue en la base con deleted_at.
    expect(getBoard(t.db, board.id, { includeDeleted: true })?.deletedAt).toBeTypeOf('number')
  })

  it('versiones: crear (manual), listar, leer, validar', async () => {
    const { board } = await json<BoardResponse>(await t.app.request('/api/boards', jsonInit('POST', { name: 'Con versiones' }, auth())))
    const doc = new Y.Doc()
    Y.applyUpdate(doc, loadBoardState(t.db, board.id)!)
    addNodes(doc, [makeNode('note', { x: 10, y: 20 }, { data: { title: '¿Stock en tiempo real?', variant: 'pregunta' } })], SERVER_ORIGIN)
    saveBoardState(t.db, board.id, Y.encodeStateAsUpdate(doc))

    const base = `/api/boards/${board.id}/snapshots`
    const r1 = await t.app.request(base, jsonInit('POST', { label: '  Antes de la reunión ' }, auth()))
    expect(r1.status).toBe(201)
    const s1 = (await json<{ snapshot: SnapshotResponse['snapshot'] }>(r1)).snapshot
    expect(s1).toMatchObject({ boardId: board.id, label: 'Antes de la reunión', auto: false, createdBy: 'ezequiel', nodeCount: 1, edgeCount: 0 })
    expect(s1.id).toMatch(/^s_[0-9a-z]{12}$/)

    await new Promise((r) => setTimeout(r, 5))
    const r2 = await t.app.request(base, { method: 'POST', headers: auth() })
    expect(r2.status).toBe(201)
    const s2 = (await json<{ snapshot: SnapshotResponse['snapshot'] }>(r2)).snapshot
    expect(s2.label).toBe('Versión guardada')
    const r3 = await t.app.request(base, jsonInit('POST', { label: '' }, auth()))
    expect((await json<{ snapshot: { label: string } }>(r3)).snapshot.label).toBe('Versión guardada')

    const list = await json<SnapshotsResponse>(await t.app.request(base, { headers: auth() }))
    expect(list.snapshots.map((s) => s.id).slice(-2)).toEqual([s2.id, s1.id])
    // La lista trae la miniatura de cada versión (el historial no descarga el contenido entero).
    expect(list.snapshots.find((s) => s.id === s1.id)?.preview).toHaveLength(1)
    expect(s1.preview).toHaveLength(1)
    for (let i = 1; i < list.snapshots.length; i++) {
      expect(list.snapshots[i - 1].createdAt).toBeGreaterThanOrEqual(list.snapshots[i].createdAt)
    }

    const one = await json<SnapshotResponse>(await t.app.request(`${base}/${s1.id}`, { headers: auth() }))
    expect(one.snapshot.id).toBe(s1.id)
    expect(one.content.nodes).toHaveLength(1)
    expect(one.content.nodes[0].data.title).toBe('¿Stock en tiempo real?')

    expect((await t.app.request(`${base}/s_noexiste`, { headers: auth() })).status).toBe(404)
    expect((await t.app.request(base, jsonInit('POST', { label: 'x'.repeat(81) }, auth()))).status).toBe(400)
    expect((await t.app.request('/api/boards/noexiste/snapshots', { headers: auth() })).status).toBe(404)
  })

  it('las versiones automáticas se recortan a las últimas 60', async () => {
    const { board } = await json<BoardResponse>(await t.app.request('/api/boards', jsonInit('POST', { name: 'Muchas versiones' }, auth())))
    const content = { nodes: [], edges: [] }
    for (let i = 0; i < 65; i++) {
      createSnapshot(t.db, { boardId: board.id, label: AUTO_SNAPSHOT_LABEL, auto: true, createdBy: null, content, now: 1000 + i })
    }
    createSnapshot(t.db, { boardId: board.id, label: 'Manual', auto: false, createdBy: 'brian', content, now: 500 })
    expect(pruneAutoSnapshots(t.db, board.id)).toBe(0)
    const all = listSnapshots(t.db, board.id, 1000)
    expect(all.filter((s) => s.auto)).toHaveLength(60)
    expect(all.filter((s) => !s.auto)).toHaveLength(1)
    expect(Math.min(...all.filter((s) => s.auto).map((s) => s.createdAt))).toBe(1005)
  })

  it('versiones manuales: límite de ritmo, tope por pizarra y tamaño máximo', async () => {
    const own = await makeTestApp()
    try {
      const cookie = await loginAs(own.app, 'valentin')
      const h = { Cookie: cookie }
      const { board } = await json<BoardResponse>(await own.app.request('/api/boards', jsonInit('POST', { name: 'Límites' }, h)))
      const base = `/api/boards/${board.id}/snapshots`
      for (let i = 0; i < 30; i++) expect((await own.app.request(base, { method: 'POST', headers: h })).status).toBe(201)
      const tooFast = await own.app.request(base, { method: 'POST', headers: h })
      expect(tooFast.status).toBe(429)
      expect(Number(tooFast.headers.get('retry-after'))).toBeGreaterThan(0)

      // Tope por pizarra (otro usuario, para no chocar con el límite de ritmo).
      const brian = await loginAs(own.app, 'brian')
      for (let i = 0; i < MANUAL_SNAPSHOTS_MAX - 30; i++) {
        createSnapshot(own.db, { boardId: board.id, label: 'x', auto: false, createdBy: 'brian', content: { nodes: [], edges: [] } })
      }
      const full = await own.app.request(base, { method: 'POST', headers: { Cookie: brian } })
      expect(full.status).toBe(409)

      // Contenido gigante → 413 (y la versión automática lo saltea sin romper nada).
      const { board: big } = await json<BoardResponse>(await own.app.request('/api/boards', jsonInit('POST', { name: 'Gigante' }, h)))
      const doc = new Y.Doc()
      Y.applyUpdate(doc, loadBoardState(own.db, big.id)!)
      const long = 'x'.repeat(100_000)
      addNodes(doc, Array.from({ length: 60 }, (_, i) => makeNode('note', { x: i, y: 0 }, { data: { title: 't', description: long } })), SERVER_ORIGIN)
      saveBoardState(own.db, big.id, Y.encodeStateAsUpdate(doc))
      const huge = await own.app.request(`/api/boards/${big.id}/snapshots`, { method: 'POST', headers: { Cookie: brian } })
      expect(huge.status).toBe(413)
      expect(() =>
        createSnapshot(own.db, { boardId: big.id, label: 'x', auto: true, createdBy: null, content: loadBoardContent(own.db, big.id) }),
      ).toThrow(SnapshotTooLargeError)
      expect(countManualSnapshots(own.db, big.id)).toBe(0)
    } finally {
      own.cleanup()
    }
  })

  it('recupera documentos rescatados (DATA_DIR/rescate) mezclándolos con lo guardado', async () => {
    const { board } = await json<BoardResponse>(await t.app.request('/api/boards', jsonInit('POST', { name: 'Rescate' }, auth())))
    // Lo guardado en la base: un nodo. Lo rescatado: ese estado + otro nodo agregado después.
    const doc = new Y.Doc()
    Y.applyUpdate(doc, loadBoardState(t.db, board.id)!)
    addNodes(doc, [makeNode('note', { x: 0, y: 0 }, { id: 'guardado' })], SERVER_ORIGIN)
    saveBoardState(t.db, board.id, Y.encodeStateAsUpdate(doc))
    addNodes(doc, [makeNode('note', { x: 0, y: 0 }, { id: 'rescatado' })], SERVER_ORIGIN)
    const rescueDir = path.join(t.config.dataDir, RESCUE_DIRNAME)
    fs.mkdirSync(rescueDir, { recursive: true })
    const file = path.join(rescueDir, `${board.id}-${Date.now()}.yjs`)
    fs.writeFileSync(file, Y.encodeStateAsUpdate(doc))
    fs.writeFileSync(path.join(rescueDir, 'noexiste123-1.yjs'), Y.encodeStateAsUpdate(doc))

    expect(recoverRescuedStates(t.db, t.config.dataDir, silentLogger)).toBe(1)
    expect(loadBoardContent(t.db, board.id).nodes.map((n) => n.id).sort()).toEqual(['guardado', 'rescatado'])
    expect(getBoard(t.db, board.id)?.nodeCount).toBe(2)
    expect(fs.existsSync(file)).toBe(false)
    // Lo que no se pudo aplicar queda para revisar a mano.
    expect(fs.existsSync(path.join(rescueDir, 'noexiste123-1.yjs'))).toBe(true)
  })

  it('miniaturas guardadas con formas inválidas se filtran al leer', async () => {
    const { board } = await json<BoardResponse>(await t.app.request('/api/boards', jsonInit('POST', { name: 'Miniatura vieja' }, auth())))
    const shapes = [
      { x: 0, y: 0, w: 10, h: 10, kind: 'note', accent: 'yellow' },
      { x: 0, y: 0, w: 10, h: 10, kind: 'foo', accent: 'yellow' },
      { x: 0, y: 0, w: 10, h: 10, kind: 'note', accent: 'x'.repeat(5000) },
      { x: null, y: 0, w: 10, h: 10, kind: 'note', accent: 'yellow' },
    ]
    t.db.prepare('UPDATE boards SET preview_json = ? WHERE id = ?').run(JSON.stringify(shapes), board.id)
    const res = await json<BoardResponse>(await t.app.request(`/api/boards/${board.id}`, { headers: auth() }))
    expect(res.board.preview).toEqual([shapes[0]])
  })

  it('rutas desconocidas de la API → 404 JSON', async () => {
    const res = await t.app.request('/api/nada', { headers: auth() })
    expect(res.status).toBe(404)
    expect(await json(res)).toEqual({ error: 'No encontrado' })
  })

  it('headers de seguridad (sin CSP fuera de producción)', async () => {
    const res = await t.app.request('/api/health')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(res.headers.get('content-security-policy')).toBeNull()
  })
})

describe('producción: estáticos + SPA + CSP', () => {
  let t: TestApp
  let staticDir: string
  beforeAll(async () => {
    staticDir = makeTempDir('walden-dist-')
    fs.mkdirSync(path.join(staticDir, 'assets'))
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Walden</title>' + '<!-- relleno -->'.repeat(100))
    fs.writeFileSync(path.join(staticDir, 'assets', 'index-abc123.js'), 'console.log("hola");'.repeat(200))
    fs.writeFileSync(path.join(staticDir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
    t = await makeTestApp({ isProduction: true, nodeEnv: 'production', staticDir })
  })
  afterAll(() => {
    t.cleanup()
    removeDir(staticDir)
  })

  it('assets con hash → immutable; index → no-cache; CSP', async () => {
    const asset = await t.app.request('/assets/index-abc123.js')
    expect(asset.status).toBe(200)
    expect(asset.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(asset.headers.get('content-type')).toMatch(/javascript/)
    expect(await asset.text()).toContain('console.log')

    const index = await t.app.request('/')
    expect(index.status).toBe(200)
    expect(index.headers.get('cache-control')).toBe('no-cache')
    expect(index.headers.get('content-type')).toMatch(/text\/html/)
    expect(index.headers.get('content-security-policy')).toBe(buildCsp('ws://localhost'))
    expect(index.headers.get('content-security-policy')).not.toMatch(/ws: wss:/)
    expect(index.headers.get('strict-transport-security')).toBeNull()
    expect(await index.text()).toContain('<title>Walden</title>')

    const fav = await t.app.request('/favicon.svg')
    expect(fav.headers.get('content-type')).toBe('image/svg+xml')
  })

  it('fallback SPA para rutas del cliente; 404 para archivos inexistentes y /api', async () => {
    const spa = await t.app.request('/b/abc123')
    expect(spa.status).toBe(200)
    expect(await spa.text()).toContain('<title>Walden</title>')
    expect((await t.app.request('/login')).status).toBe(200)
    expect((await t.app.request('/assets/viejo-999.js')).status).toBe(404)
    const api = await t.app.request('/api/noexiste')
    expect(api.status).toBe(404)
    expect(api.headers.get('content-type')).toMatch(/json/)
    const traversal = await t.app.request('/..%2F..%2Fpackage.json')
    expect([400, 404]).toContain(traversal.status)
  })

  it('HTTPS → HSTS y CSP con wss del mismo host', async () => {
    const res = await t.app.request('https://pizarra.walden.com/')
    expect(res.headers.get('strict-transport-security')).toBe(HSTS)
    expect(res.headers.get('content-security-policy')).toBe(buildCsp('wss://pizarra.walden.com'))
  })

  it('nunca sirve archivos ocultos ni rutas con ":" o "\\"', async () => {
    fs.writeFileSync(path.join(staticDir, '.env'), 'WALDEN_PASSWORD_BRIAN=secreto')
    fs.mkdirSync(path.join(staticDir, '.git'), { recursive: true })
    fs.writeFileSync(path.join(staticDir, '.git', 'config'), '[core]')
    try {
      for (const p of ['/.env', '/%2Eenv', '/.git/config', '/assets/../.env', '/index.html::$DATA', '/index.html%3A%3A$DATA', '/assets%5C..%5C.env']) {
        const res = await t.app.request(p)
        expect(res.status, p).toBe(404)
        expect(await res.text(), p).not.toContain('secreto')
      }
    } finally {
      fs.rmSync(path.join(staticDir, '.env'), { force: true })
      fs.rmSync(path.join(staticDir, '.git'), { recursive: true, force: true })
    }
  })

  it('comprime con br/gzip y responde 304 con ETag', async () => {
    const br = await t.app.request('/assets/index-abc123.js', { headers: { 'Accept-Encoding': 'gzip, deflate, br' } })
    expect(br.headers.get('content-encoding')).toBe('br')
    const gz = await t.app.request('/assets/index-abc123.js', { headers: { 'Accept-Encoding': 'gzip' } })
    expect(gz.headers.get('content-encoding')).toBe('gzip')
    const etag = gz.headers.get('etag')!
    const cached = await t.app.request('/assets/index-abc123.js', { headers: { 'If-None-Match': etag } })
    expect(cached.status).toBe(304)
  })

  it('sin build del cliente → 503 amable', async () => {
    const empty = makeTempDir('walden-empty-')
    const dir = makeTempDir()
    try {
      const app = createApp({ db: t.db, config: { ...t.config, staticDir: empty, dataDir: dir }, log: silentLogger })
      const res = await app.request('/')
      expect(res.status).toBe(503)
    } finally {
      removeDir(empty)
      removeDir(dir)
    }
  })
})
