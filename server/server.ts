/**
 * Arranque del servidor completo (DB + semillas + API + WebSocket) en un puerto.
 * Lo usan `index.ts` (producción/dev) y los tests de tiempo real (puerto 0).
 */
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { serve } from '@hono/node-server'
import type { Hono } from 'hono'
import type { Config } from './config'
import { migrate, openDb, type Db } from './db'
import { consoleLogger, type Logger } from './log'
import { seedUsers } from './users'
import { seedBoards } from './seed'
import { recoverRescuedStates } from './boards'
import { purgeExpiredSessions } from './auth'
import { Realtime, type RealtimeOptions } from './realtime'
import { createApp } from './app'
import type { AppEnv } from './context'

export type StartOptions = {
  config: Config
  log?: Logger
  /** Ajustes de tiempo real (tests: debounce corto, versiones automáticas inmediatas…). */
  realtime?: Omit<RealtimeOptions, 'db' | 'config' | 'log'>
}

export type RunningServer = {
  config: Config
  db: Db
  app: Hono<AppEnv>
  realtime: Realtime
  server: Server
  port: number
  /** URL base local, ej. http://127.0.0.1:8787 */
  url: string
  /** Guarda todo y cierra (idempotente). */
  close: () => Promise<void>
}

/** Prepara la base (migraciones + semillas). Idempotente. */
export async function prepareDatabase(config: Config, log: Logger): Promise<Db> {
  const db = openDb(config.dataDir)
  try {
    migrate(db)
    await seedUsers(db, config, log)
    seedBoards(db, log)
    recoverRescuedStates(db, config.dataDir, log)
    purgeExpiredSessions(db)
  } catch (err) {
    db.close()
    throw err
  }
  return db
}

export async function startServer(opts: StartOptions): Promise<RunningServer> {
  const { config } = opts
  const log = opts.log ?? consoleLogger
  const db = await prepareDatabase(config, log)
  const realtime = new Realtime({ db, config, log, ...opts.realtime })
  const app = createApp({ db, config, log, realtime })

  let server: Server
  try {
    server = await new Promise<Server>((resolve, reject) => {
      // Sin la opción `websocket`, @hono/node-server NO escucha 'upgrade': lo manejamos nosotros.
      // serve() devuelve ServerType (http | http2); acá siempre es un http.Server.
      const s = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, () => resolve(s as Server)) as Server
      s.once('error', reject)
    })
  } catch (err) {
    realtime.close()
    db.close()
    throw err
  }

  server.on('upgrade', (req, socket, head) => realtime.handleUpgrade(req, socket, head))
  server.on('clientError', (_err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
    else socket.destroy()
  })

  const sweeper = setInterval(() => {
    try {
      purgeExpiredSessions(db)
    } catch (err) {
      log.warn('No se pudieron limpiar las sesiones vencidas', err)
    }
  }, 6 * 60 * 60 * 1000)
  sweeper.unref()

  const address = server.address() as AddressInfo
  const port = address.port
  const localHost = config.host === '0.0.0.0' || config.host === '::' ? '127.0.0.1' : config.host

  let closing: Promise<void> | null = null
  const close = (): Promise<void> => {
    closing ??= (async () => {
      clearInterval(sweeper)
      realtime.close()
      await new Promise<void>((resolve) => {
        const force = setTimeout(() => {
          server.closeAllConnections()
          resolve()
        }, 3000)
        force.unref()
        server.close(() => {
          clearTimeout(force)
          resolve()
        })
        server.closeIdleConnections()
      })
      db.close()
    })()
    return closing
  }

  return { config, db, app, realtime, server, port, url: `http://${localHost}:${port}`, close }
}
