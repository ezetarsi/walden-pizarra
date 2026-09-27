/**
 * Administración de usuarios por consola.
 *
 *   npm run users -- list
 *   npm run users -- set-password <usuario> [--stdin]
 *   npm run users -- add <usuario> "<Nombre>" ["<Rol>"] [#color]
 *   npm run users -- disable <usuario>
 *   npm run users -- enable <usuario>
 *
 * En producción (build): node dist-server/cli/users.js <comando> …
 *
 * Trabaja sobre DATA_DIR/walden.db y se niega a crear una base nueva salvo con --init: un DATA_DIR
 * relativo corrido desde otra carpeta apuntaría a una base vacía y "deshabilitaría" a alguien en
 * una base que el servidor no usa.
 */
import fs from 'node:fs'
import path from 'node:path'
import { loadConfig } from '../config'
import { DB_FILENAME, migrate, openDb, type Db } from '../db'
import { consoleLogger } from '../log'
import { deleteUserSessions } from '../auth'
import {
  COLOR_RE,
  createUser,
  EXTRA_COLORS,
  generateReadablePassword,
  getUserByUsername,
  listUsers,
  seedUsers,
  setUserDisabled,
  setUserPassword,
  USERNAME_RE,
} from '../users'

const HELP = `Walden · Pizarra — usuarios

Uso:
  npm run users -- list
  npm run users -- set-password <usuario>             (genera una contraseña nueva y la muestra)
  npm run users -- set-password <usuario> --stdin     (la lee de la entrada estándar)
  npm run users -- add <usuario> "<Nombre>" ["<Rol>"] [#color]
  npm run users -- disable <usuario>
  npm run users -- enable <usuario>

Opciones:
  --init    crea la base (y los usuarios iniciales) si todavía no existe en DATA_DIR
  --stdin   set-password: lee la contraseña nueva de la entrada estándar (no queda en el historial)

La base es DATA_DIR/walden.db (por defecto ./data, relativo a la carpeta desde donde lo corrés).
`

class CliError extends Error {}

function out(msg = ''): void {
  process.stdout.write(msg + '\n')
}

function requireUser(db: Db, username: string | undefined) {
  if (!username) throw new CliError('Falta el nombre de usuario.')
  const user = getUserByUsername(db, username)
  if (!user) throw new CliError(`No existe el usuario "${username}". Mirá la lista con: npm run users -- list`)
  return user
}

function fmtDate(ts: number): string {
  return new Date(ts).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })
}

/** Lee la contraseña de stdin (primera línea). */
async function readStdinLine(): Promise<string> {
  if (process.stdin.isTTY) process.stderr.write('Nueva contraseña (Enter para confirmar): ')
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
    if (Buffer.concat(chunks).includes(10)) break
  }
  return Buffer.concat(chunks).toString('utf8').split(/\r?\n/)[0] ?? ''
}

async function run(argv: string[]): Promise<void> {
  const flags = new Set(argv.filter((a) => a.startsWith('--')))
  const args = argv.filter((a) => !a.startsWith('--'))
  const [cmd, ...rest] = args
  if (!cmd || cmd === 'help' || flags.has('--help') || cmd === '-h') {
    out(HELP)
    return
  }
  for (const f of flags) {
    if (f !== '--init' && f !== '--stdin') throw new CliError(`Opción desconocida: "${f}".\n\n${HELP}`)
  }

  if (fs.existsSync('.env')) {
    const before = { ...process.env }
    process.loadEnvFile('.env')
    for (const [k, v] of Object.entries(before)) process.env[k] = v
  }
  const config = loadConfig()
  const dbFile = path.join(config.dataDir, DB_FILENAME)
  const exists = fs.existsSync(dbFile)
  if (!exists && !flags.has('--init')) {
    throw new CliError(
      `No encontré la base de datos en ${dbFile}.\n` +
        '  Corré el comando desde la carpeta del proyecto (donde está data/), o indicá dónde está con DATA_DIR=/ruta/a/data.\n' +
        '  Si de verdad querés crear una base nueva ahí, agregá --init.',
    )
  }
  out(`📁 Base de datos: ${dbFile}${exists ? '' : ' (nueva)'}`)
  const db = openDb(config.dataDir)
  try {
    migrate(db)
    // Base nueva (--init): crea los usuarios semilla, igual que el servidor al arrancar.
    if (!exists) await seedUsers(db, config, consoleLogger)

    switch (cmd) {
      case 'list': {
        const users = listUsers(db, { includeDisabled: true })
        if (!users.length) {
          out('No hay usuarios.')
          return
        }
        out(`Usuarios en ${config.dataDir}:\n`)
        for (const u of users) {
          const state = u.disabled ? '⛔ deshabilitado' : '✅ activo'
          out(`  ${u.username.padEnd(14)} ${u.displayName.padEnd(16)} ${u.role.padEnd(26)} ${u.color}  ${state}  (alta ${fmtDate(u.createdAt)})`)
        }
        return
      }

      case 'set-password': {
        const user = requireUser(db, rest[0])
        let given: string | undefined
        if (flags.has('--stdin')) {
          given = (await readStdinLine()).trim()
          if (!given) throw new CliError('No llegó ninguna contraseña por la entrada estándar.')
        } else if (rest[1] !== undefined) {
          // Compatibilidad: sigue andando, pero queda en el historial de la terminal y en la lista de procesos.
          given = rest[1]
          process.stderr.write('⚠ Pasar la contraseña como argumento la deja en el historial de la terminal. La próxima usá --stdin o dejá que se genere.\n')
        }
        if (given !== undefined && given.length < 8) throw new CliError('La contraseña tiene que tener al menos 8 caracteres.')
        if (given !== undefined && given.length > 256) throw new CliError('La contraseña puede tener hasta 256 caracteres.')
        const password = given ?? generateReadablePassword()
        await setUserPassword(db, user.id, password)
        const closed = deleteUserSessions(db, user.id)
        out(`🔑 Contraseña de ${user.displayName} (${user.username}) actualizada.`)
        if (given === undefined) out(`   Nueva contraseña: ${password}`)
        if (closed.length) {
          out(`   Se cerraron ${closed.length} sesión(es) abiertas: va a tener que volver a entrar.`)
          out('   Si tenía una pizarra abierta, el servidor la desconecta en menos de un minuto.')
        }
        return
      }

      case 'add': {
        const [usernameRaw, displayName, maybeRole, maybeColor] = rest
        if (!usernameRaw || !displayName) throw new CliError('Uso: npm run users -- add <usuario> "<Nombre>" ["<Rol>"] [#color]')
        const username = usernameRaw.trim().toLowerCase()
        if (!USERNAME_RE.test(username)) {
          throw new CliError('El usuario tiene que tener entre 2 y 32 caracteres: letras minúsculas, números, punto, guion o guion bajo.')
        }
        if (getUserByUsername(db, username)) throw new CliError(`Ya existe el usuario "${username}".`)
        // El rol es opcional: si el 3er argumento parece un color, es el color.
        let role = maybeRole ?? ''
        let color = maybeColor
        if (!color && role && COLOR_RE.test(role)) {
          color = role
          role = ''
        }
        if (color && !COLOR_RE.test(color)) throw new CliError(`Color inválido: "${color}". Usá el formato #rrggbb (ej. #0ea5e9).`)
        if (!color) {
          const used = new Set(listUsers(db, { includeDisabled: true }).map((u) => u.color.toLowerCase()))
          color = EXTRA_COLORS.find((c) => !used.has(c)) ?? EXTRA_COLORS[0]
        }
        const password = generateReadablePassword()
        const user = await createUser(db, { username, displayName, role, color, password })
        out(`👤 Usuario creado: ${user.displayName} (${user.username})${user.role ? ` · ${user.role}` : ''} · ${user.color}`)
        out(`   Contraseña inicial: ${password}`)
        out('   Pedile que la cambie desde el menú de usuario → "Cambiar contraseña".')
        return
      }

      case 'disable': {
        const user = requireUser(db, rest[0])
        if (user.disabled) {
          out(`${user.displayName} ya estaba deshabilitado.`)
          return
        }
        setUserDisabled(db, user.id, true)
        out(`⛔ ${user.displayName} (${user.username}) deshabilitado. Se cerraron sus sesiones.`)
        out('   Si tenía una pizarra abierta, el servidor la desconecta en menos de un minuto.')
        return
      }

      case 'enable': {
        const user = requireUser(db, rest[0])
        if (!user.disabled) {
          out(`${user.displayName} ya estaba activo.`)
          return
        }
        setUserDisabled(db, user.id, false)
        out(`✅ ${user.displayName} (${user.username}) habilitado de nuevo.`)
        return
      }

      default:
        throw new CliError(`Comando desconocido: "${cmd}".\n\n${HELP}`)
    }
  } finally {
    db.close()
  }
}

run(process.argv.slice(2)).catch((err: unknown) => {
  if (err instanceof CliError) {
    process.stderr.write(`✖ ${err.message}\n`)
  } else {
    process.stderr.write(`✖ Error inesperado: ${err instanceof Error ? err.message : String(err)}\n`)
  }
  process.exitCode = 1
})
