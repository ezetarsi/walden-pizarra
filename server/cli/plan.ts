/**
 * Plan de implementación (/plan) por consola.
 *
 *   npm run plan -- validate plan/plan.json
 *   npm run plan -- import plan/plan.json [--por ezequiel]
 *   npm run plan -- export [n] > plan-actual.json
 *   npm run plan -- history [cantidad]
 *
 * En producción (build): node dist-server/cli/plan.js <comando> … (lo usa scripts/plan-push.sh).
 *
 * `validate` no necesita base de datos. El resto trabaja sobre DATA_DIR/walden.db y, como el CLI de
 * usuarios, se niega a crear una base nueva salvo con --init: un DATA_DIR relativo corrido desde otra
 * carpeta apuntaría a una base vacía y el plan "se cargaría" en una base que el servidor no usa.
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { daysBetween, planDoc, planProblems, progressOf, todayAR, type PlanDoc, type PlanItem } from '../../shared/plan'
import { loadConfig } from '../config'
import { DB_FILENAME, migrate, openDb, type Db } from '../db'
import { consoleLogger } from '../log'
import { getUserByUsername, seedUsers } from '../users'
import {
  countPlanHistory,
  getPlanHistoryEntry,
  listPlanHistory,
  parseStoredPlan,
  PLAN_HISTORY_MAX,
  readStoredPlan,
  savePlan,
} from '../plan'

const HELP = `Walden · Pizarra — plan de implementación (/plan)

Uso:
  npm run plan -- validate <archivo.json>                 revisa el archivo (no toca la base)
  npm run plan -- import <archivo.json> [--por <usuario>] lo valida y lo carga como plan vigente
  npm run plan -- export [n]                              imprime el plan vigente (o la versión #n) en JSON
  npm run plan -- history [cantidad]                      lista las últimas versiones cargadas (20 por defecto)

Opciones:
  --por <usuario>   import: quién hizo la actualización (ej. --por ezequiel)
  --init            crea la base (y los usuarios iniciales) si todavía no existe en DATA_DIR

La base es DATA_DIR/walden.db (por defecto ./data, relativo a la carpeta desde donde lo corrés).
Se guardan las últimas ${PLAN_HISTORY_MAX} versiones: para volver atrás, export <n> > viejo.json y después import viejo.json.
Para subirlo al servidor de Azure: bash scripts/plan-push.sh
`

/** Tope del archivo del plan (el real pesa ~40 KB). */
const MAX_FILE_BYTES = 5 * 1024 * 1024
const HISTORY_DEFAULT = 20
const TZ = 'America/Argentina/Buenos_Aires'

class CliError extends Error {}

function out(msg = ''): void {
  process.stdout.write(msg + '\n')
}

function err(msg = ''): void {
  process.stderr.write(msg + '\n')
}

// ───────────────────────────── Formato ─────────────────────────────

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** 'AAAA-MM-DD' → 'DD/MM/AAAA'. */
function fmtDay(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** Fecha y hora de Argentina: '26/09/2026 17:05'. */
function fmtTs(ts: number): string {
  const f = new Intl.DateTimeFormat('es-AR', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const p = Object.fromEntries(f.formatToParts(new Date(ts)).map((x) => [x.type, x.value]))
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`
}

function fmtIsoDateTime(iso: string): string {
  const t = Date.parse(iso)
  return Number.isNaN(t) ? iso : fmtTs(t)
}

/** Lista corta de ids ("a, b, c y 4 más"). */
function someIds(items: PlanItem[], max = 6): string {
  const ids = items.slice(0, max).map((i) => i.id)
  return items.length > max ? `${ids.join(', ')} y ${items.length - max} más` : ids.join(', ')
}

/**
 * Ruta legible de un error de zod, con el id del elemento cuando lo tiene:
 * ['items', 3, 'title'] → items[3] (armar-catalogo).title
 */
function describePath(raw: unknown, p: readonly PropertyKey[]): string {
  let s = ''
  let cur: unknown = raw
  for (const seg of p) {
    if (typeof seg === 'number') {
      s += `[${seg}]`
      cur = Array.isArray(cur) ? cur[seg] : undefined
      const id = cur && typeof cur === 'object' && typeof (cur as { id?: unknown }).id === 'string' ? (cur as { id: string }).id : null
      if (id) s += ` (${id})`
    } else {
      s += s ? `.${String(seg)}` : String(seg)
      cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[String(seg)] : undefined
    }
  }
  return s || '(el documento entero)'
}

// ───────────────────────────── Leer y revisar el archivo ─────────────────────────────

/** Lee, parsea y valida (planDoc + planProblems) un archivo de plan. Lanza CliError con la lista de errores. */
function loadPlanFile(file: string | undefined): { plan: PlanDoc; file: string } {
  if (!file) throw new CliError('Falta el archivo del plan (ej. plan/plan.json).')
  const abs = path.resolve(file)
  let stat: fs.Stats
  try {
    stat = fs.statSync(abs)
  } catch {
    throw new CliError(`No encontré el archivo ${abs}.`)
  }
  if (!stat.isFile()) throw new CliError(`${abs} no es un archivo.`)
  if (stat.size > MAX_FILE_BYTES) throw new CliError(`El archivo es demasiado grande (${Math.round(stat.size / 1024)} KB; el máximo es 5 MB).`)
  // Algunos editores de Windows guardan el JSON con BOM: JSON.parse no lo acepta.
  const text = fs.readFileSync(abs, 'utf8').replace(/^﻿/, '')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    throw new CliError(`${file} no es un JSON válido: ${e instanceof Error ? e.message : String(e)}`)
  }
  const parsed = planDoc.safeParse(raw)
  if (!parsed.success) {
    const lines = parsed.error.issues.slice(0, 40).map((i) => `  • ${describePath(raw, i.path)}: ${i.message}`)
    const more = parsed.error.issues.length > 40 ? `\n  … y ${parsed.error.issues.length - 40} errores más` : ''
    throw new CliError(`${file} no cumple el formato del plan (${plural(parsed.error.issues.length, 'error', 'errores')}):\n${lines.join('\n')}${more}`)
  }
  const problems = planProblems(parsed.data)
  if (problems.length) {
    throw new CliError(
      `${file} tiene ${plural(problems.length, 'problema', 'problemas')} de consistencia:\n${problems.map((p) => `  • ${p}`).join('\n')}`,
    )
  }
  return { plan: parsed.data, file: abs }
}

/** Resumen para la consola: fases, tareas, avance, meta. */
function summary(plan: PlanDoc, today = todayAR()): string[] {
  const lines: string[] = []
  const by = (s: PlanItem['status']) => plan.items.filter((i) => i.status === s).length
  const pendingAsks = plan.asks.filter((a) => a.status === 'pendiente').length
  lines.push(`  ${plan.title} · actualizado ${fmtIsoDateTime(plan.updatedAt)}`)
  lines.push(
    `  ${plural(plan.phases.length, 'fase', 'fases')} · ${plural(plan.items.length, 'tarea', 'tareas')} · ` +
      `${plural(plan.milestones.length, 'hito', 'hitos')} · ${plural(plan.asks.length, 'pedido', 'pedidos')} a Walden (${pendingAsks} pendientes)`,
  )
  lines.push(`  Tareas: ${by('hecho')} hechas · ${by('en_curso')} en curso · ${by('pendiente')} pendientes · ${by('bloqueado')} bloqueadas`)
  lines.push(`  Avance total: ${progressOf(plan.items)} %`)
  const labels = plan.phases.map((p) => `${p.short} · ${p.name}`)
  const width = Math.max(...labels.map((l) => l.length))
  plan.phases.forEach((p, idx) => {
    const items = plan.items.filter((i) => i.phase === p.id)
    lines.push(
      `    ${labels[idx].padEnd(width)}  ${String(progressOf(items)).padStart(3)} %  ` +
        `(${plural(items.length, 'tarea', 'tareas')}, ${fmtDay(p.start)} → ${fmtDay(p.end)})`,
    )
  })
  const d = daysBetween(today, plan.goal.date)
  const when = d > 0 ? `faltan ${plural(d, 'día', 'días')}` : d === 0 ? 'es hoy' : `fue hace ${plural(-d, 'día', 'días')}`
  lines.push(`  Meta: ${plan.goal.label} — ${fmtDay(plan.goal.date)} (${when})`)
  return lines
}

/** Avisos que no impiden cargar el plan pero probablemente sean un olvido al actualizarlo. */
function warnings(plan: PlanDoc, today = todayAR(), now = Date.now()): string[] {
  const w: string[] = []
  const overdue = plan.items.filter((i) => i.status !== 'hecho' && i.end < today)
  if (overdue.length === 1) {
    w.push(`1 tarea ya tendría que estar terminada y no está como hecha: ${someIds(overdue)}`)
  } else if (overdue.length) {
    w.push(`${overdue.length} tareas ya tendrían que estar terminadas y no están como hechas: ${someIds(overdue)}`)
  }
  const late = plan.items.filter((i) => i.status === 'pendiente' && i.start < today && i.end >= today)
  if (late.length === 1) {
    w.push(`1 tarea tendría que haber arrancado y sigue pendiente: ${someIds(late)}`)
  } else if (late.length) {
    w.push(`${late.length} tareas tendrían que haber arrancado y siguen pendientes: ${someIds(late)}`)
  }
  const updated = Date.parse(plan.updatedAt)
  if (!Number.isNaN(updated) && updated > now + 10 * 60 * 1000) {
    w.push(`updatedAt (${plan.updatedAt}) está en el futuro: la página va a mostrar una fecha rara.`)
  }
  return w
}

function printWarnings(list: string[]): void {
  for (const x of list) out(`  ⚠ ${x}`)
}

// ───────────────────────────── Base de datos ─────────────────────────────

/**
 * Abre DATA_DIR/walden.db (misma resolución que el servidor y el CLI de usuarios). Sin --init se niega
 * a crear una base nueva. `info` decide dónde se imprime la ruta (export la manda a stderr para que
 * stdout sea solo el JSON).
 */
async function openExistingDb(init: boolean, info: (msg: string) => void): Promise<Db> {
  if (fs.existsSync('.env')) {
    const before = { ...process.env }
    process.loadEnvFile('.env')
    for (const [k, v] of Object.entries(before)) process.env[k] = v
  }
  const config = loadConfig()
  const dbFile = path.join(config.dataDir, DB_FILENAME)
  const exists = fs.existsSync(dbFile)
  if (!exists && !init) {
    throw new CliError(
      `No encontré la base de datos en ${dbFile}.\n` +
        '  Corré el comando desde la carpeta del proyecto (donde está data/), o indicá dónde está con DATA_DIR=/ruta/a/data.\n' +
        '  Si de verdad querés crear una base nueva ahí, agregá --init.',
    )
  }
  info(`📁 Base de datos: ${dbFile}${exists ? '' : ' (nueva)'}`)
  const db = openDb(config.dataDir)
  try {
    migrate(db)
    // Base nueva (--init): crea los usuarios semilla, igual que el servidor al arrancar.
    if (!exists) await seedUsers(db, config, consoleLogger)
  } catch (e) {
    db.close()
    throw e
  }
  return db
}

function countFromStored(json: string): string {
  const parsed = parseStoredPlan(json)
  if (!parsed.ok) return '(formato viejo)'
  return `${plural(parsed.plan.items.length, 'tarea', 'tareas').padStart(10)}  avance ${String(progressOf(parsed.plan.items)).padStart(3)} %`
}

function positiveInt(v: string | undefined, what: string): number | undefined {
  if (v === undefined) return undefined
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1) throw new CliError(`${what} tiene que ser un número entero positivo (recibí "${v}").`)
  return n
}

// ───────────────────────────── Comandos ─────────────────────────────

type Args = { cmd: string | undefined; rest: string[]; flags: Set<string>; por: string | undefined }

function parseArgs(argv: string[]): Args {
  const positional: string[] = []
  const flags = new Set<string>()
  let por: string | undefined
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--por') {
      const v = argv[i + 1]
      if (!v || v.startsWith('-')) throw new CliError('Falta el usuario después de --por (ej. --por ezequiel).')
      por = v
      i++
    } else if (a.startsWith('--por=')) {
      por = a.slice('--por='.length)
      if (!por) throw new CliError('Falta el usuario después de --por= (ej. --por=ezequiel).')
    } else if (a === '-h') {
      flags.add('--help')
    } else if (a.startsWith('--')) {
      flags.add(a)
    } else {
      positional.push(a)
    }
  }
  const [cmd, ...rest] = positional
  return { cmd, rest, flags, por }
}

async function run(argv: string[]): Promise<void> {
  const { cmd, rest, flags, por } = parseArgs(argv)
  if (!cmd || cmd === 'help' || flags.has('--help')) {
    out(HELP)
    return
  }
  for (const f of flags) {
    if (f !== '--init') throw new CliError(`Opción desconocida: "${f}".\n\n${HELP}`)
  }
  if (por !== undefined && cmd !== 'import') throw new CliError('--por solo se usa con import.')

  // Mensajes de zod en castellano (solo afecta a este proceso).
  z.config(z.locales.es())
  const init = flags.has('--init')

  switch (cmd) {
    case 'validate': {
      const { plan, file } = loadPlanFile(rest[0])
      out(`✓ ${file} está bien.`)
      for (const l of summary(plan)) out(l)
      printWarnings(warnings(plan))
      return
    }

    case 'import': {
      // Primero el archivo: si está roto no se toca la base.
      const { plan, file } = loadPlanFile(rest[0])
      const db = await openExistingDb(init, out)
      try {
        let userId: string | null = null
        if (por !== undefined) {
          const user = getUserByUsername(db, por)
          if (!user) throw new CliError(`No existe el usuario "${por}". Mirá la lista con: npm run users -- list`)
          userId = user.id
        }
        const before = readStoredPlan(db)
        const prev = before ? parseStoredPlan(before.json) : null
        const res = savePlan(db, plan, userId)
        if (!res.changed) {
          out(`= Sin cambios: el plan vigente ya es igual a ${file} (cargado el ${fmtTs(res.updatedAt)}).`)
        } else {
          out(`✓ Plan cargado desde ${file}${userId ? ` por ${userId}` : ''}. Ya se ve en /plan (recargando la página).`)
        }
        for (const l of summary(plan)) out(l)
        const w = warnings(plan)
        if (res.changed && prev?.ok && prev.plan.updatedAt === plan.updatedAt) {
          w.unshift(`Cambió el contenido pero updatedAt quedó igual (${plan.updatedAt}): la página va a seguir mostrando la fecha anterior.`)
        }
        printWarnings(w)
      } finally {
        db.close()
      }
      return
    }

    case 'export': {
      const n = positiveInt(rest[0], 'El número de versión')
      const db = await openExistingDb(init, err)
      try {
        let json: string
        if (n !== undefined) {
          const entry = getPlanHistoryEntry(db, n)
          if (!entry) throw new CliError(`No hay una versión #${n}. Mirá cuáles hay con: npm run plan -- history`)
          json = entry.json
          err(`Versión #${n} del ${fmtTs(entry.updatedAt)}${entry.updatedBy ? ` (por ${entry.updatedBy})` : ''}.`)
        } else {
          const stored = readStoredPlan(db)
          if (!stored) throw new CliError('Todavía no se cargó ningún plan. Cargalo con: npm run plan -- import plan/plan.json')
          json = stored.json
        }
        let pretty = json
        try {
          pretty = JSON.stringify(JSON.parse(json), null, 2)
        } catch {
          /* se imprime tal cual */
        }
        process.stdout.write(pretty + '\n')
      } finally {
        db.close()
      }
      return
    }

    case 'history': {
      const limit = positiveInt(rest[0], 'La cantidad') ?? HISTORY_DEFAULT
      const db = await openExistingDb(init, out)
      try {
        const total = countPlanHistory(db)
        if (!total) {
          out('Todavía no se cargó ningún plan.')
          return
        }
        const rows = listPlanHistory(db, limit)
        const current = readStoredPlan(db)
        const shown =
          rows.length === total
            ? plural(total, 'versión', 'versiones')
            : rows.length === 1
              ? `la última de ${total}`
              : `las últimas ${rows.length} de ${total}`
        out(`Versiones del plan (${shown}; se guardan hasta ${PLAN_HISTORY_MAX}):\n`)
        rows.forEach((r, idx) => {
          const mark = idx === 0 && current && current.json === r.json ? '  ← vigente' : ''
          out(`  #${String(r.id).padEnd(5)} ${fmtTs(r.updatedAt).padEnd(18)} ${(r.updatedBy ?? '—').padEnd(12)} ${countFromStored(r.json)}${mark}`)
        })
        return
      } finally {
        db.close()
      }
    }

    default:
      throw new CliError(`Comando desconocido: "${cmd}".\n\n${HELP}`)
  }
}

run(process.argv.slice(2)).catch((e: unknown) => {
  if (e instanceof CliError) {
    err(`✖ ${e.message}`)
  } else {
    err(`✖ Error inesperado: ${e instanceof Error ? e.message : String(e)}`)
  }
  process.exitCode = 1
})
