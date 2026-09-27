/**
 * Usuarios: lectura, alta, cambio de contraseña y semilla inicial (Ezequiel, Brian, Valentin).
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomInt } from 'node:crypto'
import type { PublicUser } from '../shared/types'
import { asNumber, asString, tx, type Db, type Row } from './db'
import { hashPassword } from './passwords'
import type { Config } from './config'
import type { Logger } from './log'

export type UserRow = PublicUser & {
  passwordHash: string
  disabled: boolean
  createdAt: number
  updatedAt: number
}

export type SeedUser = { username: string; displayName: string; role: string; color: string }

export const SEED_USERS: readonly SeedUser[] = [
  { username: 'ezequiel', displayName: 'Ezequiel', role: 'Sebigus · Proyecto', color: '#8b5cf6' },
  { username: 'brian', displayName: 'Brian', role: 'Director de Operaciones', color: '#f59e0b' },
  { username: 'valentin', displayName: 'Valentin', role: 'Operación Walden', color: '#10b981' },
]

export const CREDENTIALS_FILENAME = 'credenciales-iniciales.txt'

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,31}$/
export const COLOR_RE = /^#[0-9a-f]{6}$/i

/** Colores para usuarios nuevos creados por CLI sin color explícito. */
export const EXTRA_COLORS = ['#0ea5e9', '#f43f5e', '#6366f1', '#14b8a6', '#d946ef', '#84cc16', '#f97316', '#06b6d4']

/** 1 letra (o 2 si el nombre tiene dos palabras), en mayúscula. */
export function initialsOf(displayName: string): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const first = Array.from(words[0])[0] ?? '?'
  if (words.length >= 2) {
    const second = Array.from(words[words.length - 1])[0] ?? ''
    return (first + second).toUpperCase()
  }
  return first.toUpperCase()
}

function rowToUser(r: Row): UserRow {
  const displayName = asString(r.display_name)
  return {
    id: asString(r.id),
    username: asString(r.username),
    displayName,
    role: asString(r.role),
    color: asString(r.color),
    initials: initialsOf(displayName),
    passwordHash: asString(r.password_hash),
    disabled: asNumber(r.disabled) !== 0,
    createdAt: asNumber(r.created_at),
    updatedAt: asNumber(r.updated_at),
  }
}

export function toPublicUser(u: UserRow | PublicUser): PublicUser {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    color: u.color,
    initials: u.initials,
  }
}

export function listUsers(db: Db, opts: { includeDisabled?: boolean } = {}): UserRow[] {
  const sql = opts.includeDisabled
    ? 'SELECT * FROM users ORDER BY created_at, username'
    : 'SELECT * FROM users WHERE disabled = 0 ORDER BY created_at, username'
  return db.prepare(sql).all().map(rowToUser)
}

export function getUserById(db: Db, id: string): UserRow | null {
  const r = db.prepare('SELECT * FROM users WHERE id = ?').get(id)
  return r ? rowToUser(r) : null
}

export function getUserByUsername(db: Db, username: string): UserRow | null {
  const r = db.prepare('SELECT * FROM users WHERE username = ?').get(username.trim().toLowerCase())
  return r ? rowToUser(r) : null
}

export type CreateUserInput = {
  username: string
  displayName: string
  role?: string
  color: string
  password: string
  now?: number
}

/** Crea un usuario (id === username). Lanza si ya existe. */
export async function createUser(db: Db, input: CreateUserInput): Promise<UserRow> {
  const username = input.username.trim().toLowerCase()
  if (!USERNAME_RE.test(username)) throw new Error(`Nombre de usuario inválido: "${input.username}"`)
  if (!COLOR_RE.test(input.color)) throw new Error(`Color inválido: "${input.color}" (usá el formato #rrggbb)`)
  const passwordHash = await hashPassword(input.password)
  const now = input.now ?? Date.now()
  db.prepare(
    `INSERT INTO users (id, username, display_name, role, color, password_hash, disabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(username, username, input.displayName.trim(), (input.role ?? '').trim(), input.color.toLowerCase(), passwordHash, now, now)
  const created = getUserById(db, username)
  if (!created) throw new Error('No se pudo crear el usuario')
  return created
}

export async function setUserPassword(db: Db, userId: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password)
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, Date.now(), userId)
}

export function setUserDisabled(db: Db, userId: string, disabled: boolean): void {
  tx(db, () => {
    db.prepare('UPDATE users SET disabled = ?, updated_at = ? WHERE id = ?').run(disabled ? 1 : 0, Date.now(), userId)
    if (disabled) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
  })
}

// ───────────────────────────── Contraseñas legibles ─────────────────────────────

const WORDS = [
  'lima', 'sol', 'rio', 'mate', 'pampa', 'ceibo', 'faro', 'nube', 'luna', 'delta', 'monte', 'brisa', 'cerro',
  'puerto', 'tango', 'yerba', 'andes', 'lago', 'bosque', 'ruta', 'norte', 'sur', 'jazmin', 'trigo', 'puma',
  'condor', 'hornero', 'tala', 'palo', 'costa', 'isla', 'nieve', 'arena', 'piedra', 'cobre', 'plata', 'ombu',
]

/** Contraseña aleatoria fácil de dictar, ej. "walden-lima-4821-sol". */
export function generateReadablePassword(): string {
  const w = () => WORDS[randomInt(WORDS.length)]
  const digits = String(randomInt(1000, 10000))
  return `walden-${w()}-${digits}-${w()}`
}

// ───────────────────────────── Semilla ─────────────────────────────

export type SeededUser = { username: string; password: string; generated: boolean }

/**
 * Crea los usuarios semilla que falten. Nunca toca la contraseña de un usuario existente.
 * Las contraseñas generadas al azar se agregan a DATA_DIR/credenciales-iniciales.txt y se loguean una vez.
 */
export async function seedUsers(
  db: Db,
  config: Pick<Config, 'dataDir' | 'initialPasswords'>,
  log: Logger,
): Promise<SeededUser[]> {
  const created: SeededUser[] = []
  for (const seed of SEED_USERS) {
    if (getUserById(db, seed.username)) continue
    const fromEnv = config.initialPasswords[seed.username]
    const password = fromEnv ?? generateReadablePassword()
    await createUser(db, { ...seed, password })
    created.push({ username: seed.username, password, generated: !fromEnv })
  }

  const generated = created.filter((c) => c.generated)
  if (generated.length && config.dataDir !== ':memory:') {
    const file = path.join(config.dataDir, CREDENTIALS_FILENAME)
    const header = fs.existsSync(file)
      ? ''
      : '# Walden · Pizarra — contraseñas iniciales generadas automáticamente.\n' +
        '# Cambialas desde la app (menú de usuario → Cambiar contraseña) y después borrá este archivo.\n'
    const lines = generated.map((g) => `${g.username}: ${g.password}   (creado ${new Date().toISOString()})`)
    fs.mkdirSync(config.dataDir, { recursive: true })
    fs.appendFileSync(file, header + lines.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 })
    log.info(`🔑 Se crearon usuarios con contraseña inicial aleatoria (también guardadas en ${file}):`)
    for (const g of generated) log.info(`   • ${g.username.padEnd(10)} ${g.password}`)
  }
  for (const c of created.filter((x) => !x.generated)) {
    log.info(`👤 Usuario ${c.username} creado con la contraseña de WALDEN_PASSWORD_${c.username.toUpperCase()}.`)
  }
  return created
}
