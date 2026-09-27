/**
 * Punto de entrada del servidor: `npm run dev:server` (tsx) o `npm start` (dist-server/index.js).
 */
import fs from 'node:fs'
import path from 'node:path'
import { configWarnings, loadConfig } from './config'
import { consoleLogger as log } from './log'
import { startServer, type RunningServer } from './server'

// .env opcional (las variables ya definidas en el entorno tienen prioridad).
if (fs.existsSync('.env')) {
  const before = { ...process.env }
  process.loadEnvFile('.env')
  for (const [k, v] of Object.entries(before)) process.env[k] = v
}

let running: RunningServer | null = null
let shuttingDown = false
let lockFile: string | null = null

/**
 * Un solo servidor por carpeta de datos: dos procesos con la misma walden.db tendrían cada uno su
 * propia copia en memoria de las pizarras y se pisarían al guardar (ej. `npm run dev` mientras la
 * pizarra está publicada). Se deja un archivo con el PID; si ese proceso sigue vivo, no arrancamos.
 */
function acquireDataLock(dataDir: string): void {
  fs.mkdirSync(dataDir, { recursive: true })
  const file = path.join(dataDir, 'servidor.pid')
  const other = Number.parseInt(fs.readFileSync(file, { encoding: 'utf8', flag: 'a+' }).trim(), 10)
  if (Number.isInteger(other) && other > 0 && other !== process.pid) {
    let alive = false
    try {
      process.kill(other, 0)
      alive = true
    } catch (err) {
      alive = (err as NodeJS.ErrnoException).code === 'EPERM'
    }
    if (alive) {
      log.error(
        `Ya hay otro servidor usando ${dataDir} (proceso ${other}). Cerralo primero ` +
          `(por ejemplo la ventana de "publicar") o usá otra carpeta con DATA_DIR. ` +
          `Si estás seguro de que no hay ninguno corriendo, borrá ${file}.`,
      )
      process.exit(1)
    }
  }
  fs.writeFileSync(file, String(process.pid))
  lockFile = file
}

function releaseDataLock(): void {
  if (!lockFile) return
  try {
    if (fs.readFileSync(lockFile, 'utf8').trim() === String(process.pid)) fs.rmSync(lockFile, { force: true })
  } catch {
    /* ya no está */
  }
  lockFile = null
}

async function shutdown(signal: string, code = 0): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  log.info(`${signal} recibido: guardando pizarras y cerrando…`)
  const force = setTimeout(() => {
    log.error('El cierre tardó demasiado; saliendo igual.')
    process.exit(code || 1)
  }, 10_000)
  force.unref()
  try {
    await running?.close()
    log.info('Listo. ¡Hasta luego! 👋')
  } catch (err) {
    log.error('Error al cerrar', err)
    code = code || 1
  }
  releaseDataLock()
  process.exit(code)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
// Windows: SIGHUP = se cerró la ventana de la consola (hay ~10 s antes del cierre forzado);
// SIGBREAK = Ctrl+Break. En ambos casos guardamos las pizarras antes de salir.
process.on('SIGHUP', () => void shutdown('SIGHUP'))
if (process.platform === 'win32') process.on('SIGBREAK', () => void shutdown('SIGBREAK'))
process.on('unhandledRejection', (reason) => log.error('Promesa rechazada sin manejar', reason))
process.on('uncaughtException', (err) => {
  log.error('Excepción no manejada', err)
  void shutdown('uncaughtException', 1)
})

try {
  const config = loadConfig()
  acquireDataLock(config.dataDir)
  running = await startServer({ config, log })
  const where = `http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${running.port}`
  log.info(`🧭 Walden · Pizarra escuchando en ${where} (${config.isProduction ? 'producción' : 'desarrollo'})`)
  log.info(`   Datos en ${config.dataDir}`)
  if (config.isProduction) log.info(`   Sirviendo el cliente desde ${config.staticDir}`)
  for (const warning of configWarnings(config)) log.warn(warning)
} catch (err) {
  const e = err as NodeJS.ErrnoException
  if (e?.code === 'EADDRINUSE') {
    const key = process.env.NODE_ENV === 'production' ? 'PORT' : 'API_PORT'
    log.error(`El puerto ya está en uso. Probá con otro, por ejemplo ${key}=8788.`)
  }
  else log.error('No se pudo iniciar el servidor', err)
  releaseDataLock()
  process.exit(1)
}
