/**
 * App HTTP (Hono). `createApp(deps)` no abre puertos: se puede testear con `app.request()`.
 * Rutas: SPEC §4.4. Errores siempre `{ error: string }` en español.
 */
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { TEMPLATE_IDS } from '../shared/types'
import type {
  BoardContent,
  BoardResponse,
  BoardsResponse,
  MeResponse,
  SessionResponse,
  SnapshotResponse,
  SnapshotsResponse,
  TemplatesResponse,
  UsersResponse,
} from '../shared/types'
import { getTemplate, templateMetas } from '../shared/templates'
import type { AppContext, AppDeps, AppEnv, RealtimeHub } from './context'
import { clientIp } from './context'
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  deleteUserSessions,
  findSession,
  MSG_TOO_MANY,
  RateLimiter,
  readSessionToken,
  requireAuth,
  setSessionCookie,
  touchSession,
} from './auth'
import { getDummyHash, verifyPassword } from './passwords'
import { getUserByUsername, listUsers, setUserPassword, toPublicUser } from './users'
import {
  BOARD_DESCRIPTION_MAX,
  BOARD_EMOJI_MAX,
  BOARD_ID_RE,
  BOARD_NAME_MAX,
  copyName,
  createBoard,
  getBoard,
  listBoards,
  loadBoardContent,
  loadBoardState,
  softDeleteBoard,
  toSummary,
  updateBoardMeta,
  type BoardRow,
} from './boards'
import {
  countManualSnapshots,
  createSnapshot,
  DEFAULT_SNAPSHOT_LABEL,
  getSnapshot,
  listSnapshots,
  MANUAL_SNAPSHOTS_MAX,
  SNAPSHOT_LABEL_MAX,
  SnapshotTooLargeError,
} from './snapshots'
import { CLOSE_BOARD_DELETED, CLOSE_SESSION_ENDED } from './realtime'
import { originCheck, requireJsonBody, securityHeaders } from './security'
import { getPlan } from './plan'
import type { PlanResponse } from '../shared/plan'
import { getDev } from './dev'
import type { DevResponse } from '../shared/dev'
import { registerStatic } from './static'

export const MSG_BAD_LOGIN = 'Usuario o contraseña incorrectos'
export const MSG_BOARD_NOT_FOUND = 'No encontramos esta pizarra'

const LOGIN_WINDOW_MS = 15 * 60 * 1000
/** Fallos por IP + usuario antes del 429 (también se usa para el cambio de contraseña). */
export const LOGIN_PAIR_MAX = 8
/** Fallos por IP (con cualquier usuario) antes del 429. */
export const LOGIN_IP_MAX = 40
/** Fallos por usuario (desde cualquier IP) a partir de los cuales cada intento se demora. */
export const LOGIN_USER_SOFT_LIMIT = 8
const LOGIN_DELAY_BASE_MS = 250
const LOGIN_DELAY_MAX_MS = 5000
/** Versiones manuales por usuario cada 10 minutos. */
const SNAPSHOTS_PER_WINDOW = 30
const SNAPSHOT_WINDOW_MS = 10 * 60 * 1000

/** Demora del login según los fallos recientes del usuario: 0, y desde el umbral 250 ms, 500 ms… hasta 5 s. */
export function loginDelayMs(userFailures: number): number {
  if (userFailures < LOGIN_USER_SOFT_LIMIT) return 0
  return Math.min(LOGIN_DELAY_MAX_MS, LOGIN_DELAY_BASE_MS * 2 ** Math.min(userFailures - LOGIN_USER_SOFT_LIMIT, 10))
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Hub nulo para cuando la app corre sin servidor de tiempo real (tests de API). */
const NO_REALTIME: RealtimeHub = {
  activeUsers: () => [],
  currentState: () => null,
  currentContent: () => null,
  closeBoard: () => {},
  closeSessions: () => {},
  setLiveMeta: () => {},
}

// ───────────────────────────── Esquemas (zod) ─────────────────────────────

const loginSchema = z.object({
  username: z
    .string({ error: 'Ingresá tu usuario' })
    .trim()
    .toLowerCase()
    .min(1, { error: 'Ingresá tu usuario' })
    .max(64, { error: MSG_BAD_LOGIN }),
  password: z.string({ error: 'Ingresá tu contraseña' }).min(1, { error: 'Ingresá tu contraseña' }).max(256, { error: MSG_BAD_LOGIN }),
})

const changePasswordSchema = z.object({
  currentPassword: z.string({ error: 'Ingresá tu contraseña actual' }).min(1, { error: 'Ingresá tu contraseña actual' }).max(256),
  newPassword: z
    .string({ error: 'Ingresá la contraseña nueva' })
    .min(8, { error: 'La contraseña nueva tiene que tener al menos 8 caracteres' })
    .max(256, { error: 'La contraseña nueva es demasiado larga (máximo 256 caracteres)' }),
})

const nameField = z
  .string({ error: 'El nombre tiene que ser texto' })
  .trim()
  .min(1, { error: 'Poné un nombre para la pizarra' })
  .max(BOARD_NAME_MAX, { error: `El nombre puede tener hasta ${BOARD_NAME_MAX} caracteres` })
const emojiField = z
  .string({ error: 'El emoji tiene que ser texto' })
  .trim()
  .max(BOARD_EMOJI_MAX, { error: 'Elegí un solo emoji' })
const descriptionField = z
  .string({ error: 'La descripción tiene que ser texto' })
  .trim()
  .max(BOARD_DESCRIPTION_MAX, { error: `La descripción puede tener hasta ${BOARD_DESCRIPTION_MAX} caracteres` })

const createBoardSchema = z.object({
  name: nameField,
  emoji: emojiField.optional(),
  description: descriptionField.optional(),
  template: z.enum(TEMPLATE_IDS, { error: 'Esa plantilla no existe' }).optional(),
})

const updateBoardSchema = z.object({
  name: nameField.optional(),
  emoji: emojiField.optional(),
  description: descriptionField.optional(),
})

const createSnapshotSchema = z.object({
  label: z
    .string({ error: 'El nombre de la versión tiene que ser texto' })
    .trim()
    .max(SNAPSHOT_LABEL_MAX, { error: `El nombre de la versión puede tener hasta ${SNAPSHOT_LABEL_MAX} caracteres` })
    .nullish(),
})

// ───────────────────────────── Helpers ─────────────────────────────

class BadRequest extends Error {}

/** Lee y valida el cuerpo JSON. Cuerpo vacío = {}. */
async function readBody<S extends z.ZodType>(c: AppContext, schema: S): Promise<z.output<S>> {
  const text = await c.req.text()
  let raw: unknown = {}
  if (text.trim()) {
    try {
      raw = JSON.parse(text)
    } catch {
      throw new BadRequest('El cuerpo no es un JSON válido')
    }
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw new BadRequest(parsed.error.issues[0]?.message ?? 'Datos inválidos')
  return parsed.data
}

export function createApp(deps: AppDeps): Hono<AppEnv> {
  const { db, config, log } = deps
  const realtime = deps.realtime ?? NO_REALTIME
  const loginPairLimiter = new RateLimiter(LOGIN_PAIR_MAX, LOGIN_WINDOW_MS)
  const loginIpLimiter = new RateLimiter(LOGIN_IP_MAX, LOGIN_WINDOW_MS)
  const loginUserCounter = new RateLimiter(LOGIN_USER_SOFT_LIMIT, LOGIN_WINDOW_MS)
  const passwordLimiter = new RateLimiter(LOGIN_PAIR_MAX, LOGIN_WINDOW_MS)
  const snapshotLimiter = new RateLimiter(SNAPSHOTS_PER_WINDOW, SNAPSHOT_WINDOW_MS)
  const ipOf = (c: AppContext) => clientIp(c, config.trustProxy, config.trustProxyHops)
  const auth = requireAuth(db, config)

  const summary = (b: BoardRow) => toSummary(b, realtime.activeUsers(b.id))
  const currentContent = (boardId: string): BoardContent =>
    realtime.currentContent(boardId) ?? loadBoardContent(db, boardId)

  const app = new Hono<AppEnv>()

  app.onError((err, c) => {
    if (err instanceof BadRequest) return c.json({ error: err.message }, 400)
    log.error(`Error en ${c.req.method} ${c.req.path}`, err)
    return c.json({ error: 'Ups, algo falló en el servidor. Probá de nuevo en un ratito.' }, 500)
  })

  app.notFound((c) => c.json({ error: 'No encontrado' }, 404))

  app.use('*', securityHeaders(config))

  const api = new Hono<AppEnv>()
  api.use('*', originCheck(config))
  api.use('*', requireJsonBody())
  api.use(
    '*',
    bodyLimit({
      maxSize: 1024 * 1024,
      onError: (c) => c.json({ error: 'El cuerpo de la solicitud es demasiado grande' }, 413),
    }),
  )

  // ── Salud ──
  api.get('/health', (c) => c.json({ ok: true }))

  // ── Auth ──
  api.post('/auth/login', async (c) => {
    const ip = ipOf(c)
    const body = await readBody(c, loginSchema)
    const who = JSON.stringify(body.username) // viene del cliente: escapado para el log
    // Bloqueo duro (429) por IP + usuario, y por IP sola con un umbral más alto (alguien probando
    // muchos usuarios). Por usuario solo (desde cualquier IP) NO se bloquea: así nadie puede dejar
    // afuera a Brian fallando 8 veces con su nombre; en cambio cada intento se demora más.
    const pairKey = `pair:${ip}|${body.username}`
    const ipKey = `ip:${ip}`
    const userKey = `user:${body.username}`
    const wait = Math.max(loginPairLimiter.retryAfterMs([pairKey]), loginIpLimiter.retryAfterMs([ipKey]))
    if (wait > 0) {
      c.header('Retry-After', String(Math.ceil(wait / 1000)))
      return c.json({ error: MSG_TOO_MANY }, 429)
    }
    const delay = loginDelayMs(loginUserCounter.count(userKey))
    if (delay > 0) await sleep(delay)
    const user = getUserByUsername(db, body.username)
    const ok = user && !user.disabled ? await verifyPassword(body.password, user.passwordHash) : false
    if (!user || user.disabled) await verifyPassword(body.password, await getDummyHash())
    if (!ok || !user) {
      const [pairFails] = loginPairLimiter.recordFailure([pairKey])
      const [ipFails] = loginIpLimiter.recordFailure([ipKey])
      const [userFails] = loginUserCounter.recordFailure([userKey])
      if (pairFails === loginPairLimiter.max) log.warn(`🚫 Login de ${who} bloqueado 15 min desde ${ip} (${pairFails} intentos fallidos)`)
      if (ipFails === loginIpLimiter.max) log.warn(`🚫 Login bloqueado 15 min para la IP ${ip} (${ipFails} intentos fallidos con distintos usuarios)`)
      if (userFails === LOGIN_USER_SOFT_LIMIT) {
        log.warn(`⚠ ${userFails} intentos fallidos para el usuario ${who} en 15 min: los próximos intentos se demoran`)
      }
      return c.json({ error: MSG_BAD_LOGIN }, 401)
    }
    loginPairLimiter.reset(pairKey)
    loginUserCounter.reset(userKey)
    const session = createSession(db, user.id, { userAgent: c.req.header('user-agent') ?? null, ip })
    setSessionCookie(c, config, session.token, session.expiresAt)
    log.info(`🔓 ${user.displayName} inició sesión`)
    return c.json({ user: toPublicUser(user) } satisfies MeResponse)
  })

  api.post('/auth/logout', (c) => {
    const session = findSession(db, readSessionToken(c))
    if (session) {
      deleteSession(db, session.tokenHash)
      realtime.closeSessions([session.tokenHash], CLOSE_SESSION_ENDED, 'Sesión cerrada')
    }
    clearSessionCookie(c, config)
    return c.body(null, 204)
  })

  api.get('/auth/me', auth, (c) => c.json({ user: toPublicUser(c.get('user')) } satisfies MeResponse))

  // Igual que /me pero responde 200 { user: null } sin sesión: el cliente lo usa al arrancar para no
  // ensuciar la consola del navegador con un 401 en cada visita anónima.
  api.get('/auth/session', (c) => {
    const token = readSessionToken(c)
    const session = findSession(db, token)
    if (!session || !token) return c.json({ user: null } satisfies SessionResponse)
    const { renewedUntil } = touchSession(db, session)
    if (renewedUntil !== null) setSessionCookie(c, config, token, renewedUntil)
    return c.json({ user: toPublicUser(session.user) } satisfies SessionResponse)
  })

  api.post('/auth/password', auth, async (c) => {
    const body = await readBody(c, changePasswordSchema)
    const user = c.get('user')
    // Adivinar la contraseña actual con una sesión robada: mismo límite que el login.
    const keys = [`pw-user:${user.id}`, `pw-ip:${ipOf(c)}`]
    const wait = passwordLimiter.retryAfterMs(keys)
    if (wait > 0) {
      c.header('Retry-After', String(Math.ceil(wait / 1000)))
      return c.json({ error: MSG_TOO_MANY }, 429)
    }
    if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
      const [fails] = passwordLimiter.recordFailure(keys)
      if (fails === passwordLimiter.max) log.warn(`🚫 Cambio de contraseña de ${user.displayName} bloqueado 15 min (${fails} intentos fallidos)`)
      return c.json({ error: 'La contraseña actual no coincide' }, 400)
    }
    passwordLimiter.reset(keys[0])
    if (body.currentPassword === body.newPassword) {
      return c.json({ error: 'La contraseña nueva tiene que ser distinta de la actual' }, 400)
    }
    await setUserPassword(db, user.id, body.newPassword)
    const closed = deleteUserSessions(db, user.id, c.get('sessionHash'))
    realtime.closeSessions(closed, CLOSE_SESSION_ENDED, 'Cambió la contraseña')
    log.info(`🔑 ${user.displayName} cambió su contraseña`)
    return c.body(null, 204)
  })

  // ── Usuarios y plantillas ──
  api.get('/users', auth, (c) => c.json({ users: listUsers(db).map(toPublicUser) } satisfies UsersResponse))

  api.get('/templates', auth, (c) => c.json({ templates: templateMetas() } satisfies TemplatesResponse))

  // ── Plan de implementación (solo lectura: se carga por consola con `plan import`) ──
  api.get('/plan', auth, (c) => c.json(getPlan(db, log) satisfies PlanResponse))
  // Timeline de desarrollo (también solo lectura: `plan dev import`).
  api.get('/plan/desarrollo', auth, (c) => c.json(getDev(db, log) satisfies DevResponse))

  // ── Pizarras ──
  api.get('/boards', auth, (c) => c.json({ boards: listBoards(db).map(summary) } satisfies BoardsResponse))

  api.post('/boards', auth, async (c) => {
    const body = await readBody(c, createBoardSchema)
    const template = getTemplate(body.template ?? 'blank')
    if (!template) return c.json({ error: 'Esa plantilla no existe' }, 400)
    const board = createBoard(db, {
      name: body.name,
      emoji: body.emoji,
      description: body.description,
      createdBy: c.get('user').id,
      content: template.build(),
    })
    return c.json({ board: summary(board) } satisfies BoardResponse, 201)
  })

  /** Pizarra de la ruta o null (id con formato inválido = inexistente). */
  const boardParam = (c: AppContext): BoardRow | null => {
    const id = c.req.param('id') ?? ''
    return BOARD_ID_RE.test(id) ? getBoard(db, id) : null
  }

  api.get('/boards/:id', auth, (c) => {
    const board = boardParam(c)
    if (!board) return c.json({ error: MSG_BOARD_NOT_FOUND }, 404)
    return c.json({ board: summary(board) } satisfies BoardResponse)
  })

  api.patch('/boards/:id', auth, async (c) => {
    const board = boardParam(c)
    if (!board) return c.json({ error: MSG_BOARD_NOT_FOUND }, 404)
    const body = await readBody(c, updateBoardSchema)
    const updated = updateBoardMeta(db, board.id, body, c.get('user').id)
    if (!updated) return c.json({ error: MSG_BOARD_NOT_FOUND }, 404)
    if (updated.name !== board.name || updated.emoji !== board.emoji) {
      realtime.setLiveMeta(board.id, { name: updated.name, emoji: updated.emoji })
    }
    return c.json({ board: summary(updated) } satisfies BoardResponse)
  })

  api.delete('/boards/:id', auth, (c) => {
    const board = boardParam(c)
    if (!board || !softDeleteBoard(db, board.id)) return c.json({ error: MSG_BOARD_NOT_FOUND }, 404)
    realtime.closeBoard(board.id, CLOSE_BOARD_DELETED, 'La pizarra fue eliminada')
    log.info(`🗑️  ${c.get('user').displayName} eliminó la pizarra "${board.name}"`)
    return c.body(null, 204)
  })

  api.post('/boards/:id/duplicate', auth, (c) => {
    const board = boardParam(c)
    if (!board) return c.json({ error: MSG_BOARD_NOT_FOUND }, 404)
    const state = realtime.currentState(board.id) ?? loadBoardState(db, board.id) ?? undefined
    const copy = createBoard(db, {
      name: copyName(board.name),
      emoji: board.emoji,
      description: board.description,
      createdBy: c.get('user').id,
      state,
    })
    return c.json({ board: summary(copy) } satisfies BoardResponse, 201)
  })

  // ── Versiones ──
  api.get('/boards/:id/snapshots', auth, (c) => {
    const board = boardParam(c)
    if (!board) return c.json({ error: MSG_BOARD_NOT_FOUND }, 404)
    return c.json({ snapshots: listSnapshots(db, board.id) } satisfies SnapshotsResponse)
  })

  api.post('/boards/:id/snapshots', auth, async (c) => {
    const board = boardParam(c)
    if (!board) return c.json({ error: MSG_BOARD_NOT_FOUND }, 404)
    const body = await readBody(c, createSnapshotSchema)
    const userId = c.get('user').id
    const rateKey = `snap:${userId}`
    const wait = snapshotLimiter.retryAfterMs([rateKey])
    if (wait > 0) {
      c.header('Retry-After', String(Math.ceil(wait / 1000)))
      return c.json({ error: 'Estás guardando versiones muy seguido. Esperá un ratito y probá de nuevo.' }, 429)
    }
    if (countManualSnapshots(db, board.id) >= MANUAL_SNAPSHOTS_MAX) {
      return c.json(
        { error: `Esta pizarra ya tiene ${MANUAL_SNAPSHOTS_MAX} versiones guardadas, el máximo. Duplicala para seguir guardando versiones.` },
        409,
      )
    }
    let snapshot
    try {
      snapshot = createSnapshot(db, {
        boardId: board.id,
        label: body.label || DEFAULT_SNAPSHOT_LABEL,
        auto: false,
        createdBy: userId,
        content: currentContent(board.id),
      })
    } catch (err) {
      if (err instanceof SnapshotTooLargeError) {
        return c.json({ error: 'La pizarra es demasiado grande para guardar una versión.' }, 413)
      }
      throw err
    }
    // Cuenta cada versión creada (no solo fallos): es un límite de ritmo, no de intentos.
    snapshotLimiter.recordFailure([rateKey])
    return c.json({ snapshot }, 201)
  })

  api.get('/boards/:id/snapshots/:sid', auth, (c) => {
    const board = boardParam(c)
    if (!board) return c.json({ error: MSG_BOARD_NOT_FOUND }, 404)
    const found = getSnapshot(db, board.id, c.req.param('sid'))
    if (!found) return c.json({ error: 'No encontramos esa versión' }, 404)
    return c.json(found satisfies SnapshotResponse)
  })

  api.all('*', (c) => c.json({ error: 'No encontrado' }, 404))

  app.route('/api', api)

  if (config.isProduction) registerStatic(app, { staticDir: config.staticDir, log })

  return app
}
