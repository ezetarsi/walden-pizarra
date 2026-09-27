/**
 * Plan de implementación y timeline de desarrollo (/plan) por consola.
 *
 *   npm run plan -- validate plan/plan.json
 *   npm run plan -- import plan/plan.json [--por ezequiel]
 *   npm run plan -- export [n] > plan-actual.json
 *   npm run plan -- history [cantidad]
 *
 *   npm run plan -- dev validate plan/desarrollo.json [--plan plan/plan.json]
 *   npm run plan -- dev import plan/desarrollo.json [--por ezequiel]
 *   npm run plan -- dev export [n] > desarrollo-actual.json
 *   npm run plan -- dev history [cantidad]
 *
 * En producción (build): node dist-server/cli/plan.js <comando> … (lo usa scripts/plan-push.sh).
 *
 * `validate` y `dev validate` no necesitan base de datos. El resto trabaja sobre DATA_DIR/walden.db y,
 * como el CLI de usuarios, se niega a crear una base nueva salvo con --init: un DATA_DIR relativo corrido
 * desde otra carpeta apuntaría a una base vacía y el plan "se cargaría" en una base que el servidor no usa.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { devDayNumber, devDoc, devProblems, devProgress, devWarnings as planningWarnings, featureDone, sprintName, type DevDoc, type DevFeature } from '../../shared/dev'
import { daysBetween, planDoc, planProblems, progressOf, todayAR, type PlanDoc, type PlanItem } from '../../shared/plan'
import { loadConfig } from '../config'
import { DB_FILENAME, migrate, openDb, type Db } from '../db'
import {
  brokenImplRefs,
  countDevHistory,
  currentDev,
  DEV_HISTORY_MAX,
  DevInvalidError,
  getDevHistoryEntry,
  listDevHistory,
  parseStoredDev,
  readStoredDev,
  saveDev,
  type SaveDevResult,
} from '../dev'
import type { DocHistoryEntry, StoredDoc } from '../docstore'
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

const HELP = `Walden · Pizarra — plan de implementación y timeline de desarrollo (/plan)

Plan de implementación (la puesta en marcha en Walden):
  npm run plan -- validate <archivo.json>                  revisa el archivo (no toca la base)
  npm run plan -- import <archivo.json> [--por <usuario>]  lo valida y lo carga como plan vigente
  npm run plan -- export [n]                               imprime el plan vigente (o la versión #n) en JSON
  npm run plan -- history [cantidad]                       lista las últimas versiones cargadas (20 por defecto)

Timeline de desarrollo (lo que construimos nosotros, día a día; también: npm run desarrollo -- <comando>):
  npm run plan -- dev validate <archivo.json> [--plan <plan.json>]
                                          revisa el archivo y que sus "impl" existan en el plan (no toca la base)
  npm run plan -- dev import <archivo.json> [--por <usuario>]
                                          lo valida contra el plan cargado en la base y lo carga como vigente
  npm run plan -- dev export [n]          imprime el timeline vigente (o la versión #n) en JSON
  npm run plan -- dev history [cantidad]  lista las últimas versiones cargadas (20 por defecto)

Opciones:
  --por <usuario>   import y dev import: quién hizo la actualización (ej. --por ezequiel)
  --plan <archivo>  dev validate: plan de implementación contra el que se revisan las referencias
                    (por defecto plan/plan.json)
  --init            crea la base (y los usuarios iniciales) si todavía no existe en DATA_DIR

La base es DATA_DIR/walden.db (por defecto ./data, relativo a la carpeta desde donde lo corrés).
Se guardan las últimas ${PLAN_HISTORY_MAX} versiones de cada uno: para volver atrás, export <n> > viejo.json y
después import viejo.json (o dev export / dev import).
Cargá primero el plan y después el timeline: el timeline se revisa contra el plan que ya está en la base.
Para subir los dos al servidor de Azure: bash scripts/plan-push.sh
`

/** Tope de cada archivo (el plan real pesa ~50 KB y el timeline ~40 KB). */
const MAX_FILE_BYTES = 5 * 1024 * 1024
const HISTORY_DEFAULT = 20
const TZ = 'America/Argentina/Buenos_Aires'
/** Raíz del proyecto: este archivo vive en server/cli/ (tsx) o en dist-server/cli/ (build). */
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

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

/** 'AAAA-MM-DD' → 'DD/MM'. */
function fmtShort(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** Día de la semana de una fecha AAAA-MM-DD (calendario, sin zona horaria de por medio). */
function weekday(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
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

/** Números cortos: 12 → '12', 3.5 → '3,5'. */
function fmtNum(n: number): string {
  return String(Math.round(n * 10) / 10).replace('.', ',')
}

function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s
}

/** Lista corta ("a, b, c y 4 más"). */
function someIds(ids: string[], max = 6): string {
  const shown = ids.slice(0, max)
  return ids.length > max ? `${shown.join(', ')} y ${ids.length - max} más` : shown.join(', ')
}

/** "faltan 3 días" / "es hoy" / "fue hace 2 días". */
function countdown(today: string, date: string): string {
  const d = daysBetween(today, date)
  if (d === 0) return 'es hoy'
  return d > 0 ? `${d === 1 ? 'falta' : 'faltan'} ${plural(d, 'día', 'días')}` : `fue hace ${plural(-d, 'día', 'días')}`
}

/**
 * Ruta legible de un error de zod, con el id del elemento cuando lo tiene (o su título, o su fecha):
 * ['items', 3, 'title'] → items[3] (armar-catalogo).title · ['days', 2, 'done'] → days[2] (2026-09-24).done
 */
function describePath(raw: unknown, p: readonly PropertyKey[]): string {
  let s = ''
  let cur: unknown = raw
  for (const seg of p) {
    if (typeof seg === 'number') {
      s += `[${seg}]`
      cur = Array.isArray(cur) ? cur[seg] : undefined
      const label = labelOf(cur)
      if (label) s += ` (${label})`
    } else {
      s += s ? `.${String(seg)}` : String(seg)
      cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[String(seg)] : undefined
    }
  }
  return s || '(el documento entero)'
}

function labelOf(v: unknown): string | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  for (const k of ['id', 'title', 'date']) {
    const val = o[k]
    if (typeof val === 'string' && val) return clip(val, 40)
  }
  return null
}

// ───────────────────────────── Leer y revisar archivos ─────────────────────────────

/** Lee y parsea un JSON (con tope de tamaño y sin BOM). Lanza CliError con un mensaje claro. */
function readJsonFile(file: string): { raw: unknown; abs: string } {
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
  try {
    return { raw: JSON.parse(text), abs }
  } catch (e) {
    throw new CliError(`${file} no es un JSON válido: ${e instanceof Error ? e.message : String(e)}`)
  }
}

function formatError(file: string, what: string, raw: unknown, error: z.ZodError): CliError {
  const lines = error.issues.slice(0, 40).map((i) => `  • ${describePath(raw, i.path)}: ${i.message}`)
  const more = error.issues.length > 40 ? `\n  … y ${error.issues.length - 40} errores más` : ''
  return new CliError(`${file} no cumple el formato ${what} (${plural(error.issues.length, 'error', 'errores')}):\n${lines.join('\n')}${more}`)
}

function problemsError(file: string, problems: string[], extra = ''): CliError {
  return new CliError(
    `${file} tiene ${plural(problems.length, 'problema', 'problemas')} de consistencia:\n${problems.map((p) => `  • ${p}`).join('\n')}${extra}`,
  )
}

/** Lee, parsea y valida (planDoc + planProblems) un archivo de plan. Lanza CliError con la lista de errores. */
function loadPlanFile(file: string | undefined): { plan: PlanDoc; file: string } {
  if (!file) throw new CliError('Falta el archivo del plan (ej. plan/plan.json).')
  const { raw, abs } = readJsonFile(file)
  const parsed = planDoc.safeParse(raw)
  if (!parsed.success) throw formatError(file, 'del plan', raw, parsed.error)
  const problems = planProblems(parsed.data)
  if (problems.length) throw problemsError(file, problems)
  return { plan: parsed.data, file: abs }
}

/**
 * Lee, parsea y valida (devDoc + devProblems) un archivo del timeline de desarrollo. Con `plan`, también
 * revisa que cada `impl` exista en ese plan de implementación.
 */
function loadDevFile(file: string | undefined, plan: PlanDoc | null): { dev: DevDoc; file: string } {
  if (!file) throw new CliError('Falta el archivo del timeline de desarrollo (ej. plan/desarrollo.json).')
  const { raw, abs } = readJsonFile(file)
  const parsed = devDoc.safeParse(raw)
  if (!parsed.success) throw formatError(file, 'del timeline de desarrollo', raw, parsed.error)
  const problems = devProblems(parsed.data, plan)
  if (problems.length) throw problemsError(file, problems)
  return { dev: parsed.data, file: abs }
}

/**
 * Plan de implementación contra el que `dev validate` revisa las referencias: el de --plan o, si no se
 * indicó, plan/plan.json (desde la carpeta actual o, si no está, la del proyecto). null si no hay ninguno.
 */
function planForDev(planOpt: string | undefined): { plan: PlanDoc; file: string } | null {
  if (planOpt !== undefined) return loadPlanFile(planOpt)
  const candidates = [path.resolve('plan', 'plan.json'), path.join(PROJECT_ROOT, 'plan', 'plan.json')]
  const found = candidates.find((f) => fs.existsSync(f))
  return found ? loadPlanFile(found) : null
}

// ───────────────────────────── Resumen y avisos: plan de implementación ─────────────────────────────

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
  lines.push(`  Meta: ${plan.goal.label} — ${fmtDay(plan.goal.date)} (${countdown(today, plan.goal.date)})`)
  return lines
}

function futureUpdatedAt(updatedAt: string, now: number): string | null {
  const updated = Date.parse(updatedAt)
  if (!Number.isNaN(updated) && updated > now + 10 * 60 * 1000) {
    return `updatedAt (${updatedAt}) está en el futuro: la página va a mostrar una fecha rara.`
  }
  return null
}

/** Avisos que no impiden cargar el plan pero probablemente sean un olvido al actualizarlo. */
function warnings(plan: PlanDoc, today = todayAR(), now = Date.now()): string[] {
  const w: string[] = []
  const overdue = plan.items.filter((i) => i.status !== 'hecho' && i.end < today).map((i) => i.id)
  if (overdue.length === 1) {
    w.push(`1 tarea ya tendría que estar terminada y no está como hecha: ${someIds(overdue)}`)
  } else if (overdue.length) {
    w.push(`${overdue.length} tareas ya tendrían que estar terminadas y no están como hechas: ${someIds(overdue)}`)
  }
  const late = plan.items.filter((i) => i.status === 'pendiente' && i.start < today && i.end >= today).map((i) => i.id)
  if (late.length === 1) {
    w.push(`1 tarea tendría que haber arrancado y sigue pendiente: ${someIds(late)}`)
  } else if (late.length) {
    w.push(`${late.length} tareas tendrían que haber arrancado y siguen pendientes: ${someIds(late)}`)
  }
  const future = futureUpdatedAt(plan.updatedAt, now)
  if (future) w.push(future)
  return w
}

// ───────────────────────────── Resumen y avisos: timeline de desarrollo ─────────────────────────────

function sumEstimate(features: DevFeature[], weight: (f: DevFeature) => number = () => 1): number {
  return features.reduce((acc, f) => acc + f.estimateDays * weight(f), 0)
}

/** Resumen para la consola: features, avance, día N, semana actual, tareas de hoy. */
function devSummary(dev: DevDoc, today = todayAR()): string[] {
  const lines: string[] = []
  const by = (s: DevFeature['status']) => dev.features.filter((f) => f.status === s).length
  const tasks = dev.features.flatMap((f) => f.tasks)
  lines.push(`  ${dev.title} · actualizado ${fmtIsoDateTime(dev.updatedAt)}`)
  lines.push(
    `  ${plural(dev.modules.length, 'módulo', 'módulos')} · ${plural(dev.sprints.length, 'semana', 'semanas')} · ` +
      `${plural(dev.features.length, 'feature', 'features')} (${tasks.filter((t) => t.done).length} de ${plural(tasks.length, 'tarea', 'tareas')} tildadas) · ` +
      `${plural(dev.days.length, 'parte diario', 'partes diarios')} · ${plural(dev.decisions.length, 'decisión', 'decisiones')}`,
  )
  lines.push(`  Features: ${by('hecho')} hechas · ${by('en_curso')} en curso · ${by('pendiente')} pendientes · ${by('bloqueado')} trabadas`)
  lines.push(
    `  Avance: ${devProgress(dev.features)} % ` +
      `(${fmtNum(sumEstimate(dev.features, featureDone))} de ${fmtNum(sumEstimate(dev.features))} días de trabajo estimados)`,
  )

  const n = devDayNumber(dev, today)
  const current = dev.sprints.find((s) => s.start <= today && today <= s.end)
  const dayLabel = n >= 1 ? `día ${n} del desarrollo` : `${countdown(today, dev.start)} para arrancar (${fmtDay(dev.start)})`
  const weekLabel = current ? `${sprintName(current).toLowerCase()} «${current.title}»` : 'fuera de las semanas planificadas'
  lines.push(`  Hoy: ${weekday(today)} ${fmtDay(today)} · ${dayLabel} · ${weekLabel}`)

  const labels = dev.sprints.map((s) => clip(`${sprintName(s)} · ${s.title}`, 52))
  const width = Math.max(...labels.map((l) => l.length))
  dev.sprints.forEach((s, idx) => {
    const feats = dev.features.filter((f) => f.sprint === s.id)
    const pct = feats.length ? `${String(devProgress(feats)).padStart(3)} %` : '  – %'
    lines.push(
      `    ${labels[idx].padEnd(width)}  ${pct}  (${plural(feats.length, 'feature', 'features')}, ${fmtShort(s.start)} → ${fmtShort(s.end)})` +
        (s === current ? '  ← esta semana' : ''),
    )
  })
  if (current) lines.push(`  Objetivo de la semana: ${clip(current.goal, 220)}`)
  lines.push(`  Meta: ${dev.target.label} — ${fmtDay(dev.target.date)} (${countdown(today, dev.target.date)})`)

  const inProgress = dev.features.filter((f) => f.status === 'en_curso')
  if (inProgress.length) {
    lines.push(`  En curso: ${inProgress.map((f) => `${f.id} (${Math.round(featureDone(f) * 100)} %)`).join(', ')}`)
  }

  const todays = dev.features.flatMap((f) => f.tasks.filter((t) => t.date === today).map((t) => ({ f, t })))
  if (!todays.length) {
    lines.push('  Tareas de hoy: ninguna planificada.')
  } else {
    lines.push(`  Tareas de hoy (${todays.filter((x) => x.t.done).length} de ${todays.length} tildadas):`)
    for (const { f, t } of todays) lines.push(`    ${t.done ? '✓' : '☐'} ${t.title}  (${f.id})`)
  }

  const last = dev.days.reduce<string | null>((acc, d) => (acc === null || d.date > acc ? d.date : acc), null)
  if (last) lines.push(`  Último parte diario: ${weekday(last)} ${fmtDay(last)}${last === today ? ' (hoy)' : ` (${countdown(today, last)})`}`)
  else lines.push('  Todavía no hay partes diarios.')
  return lines
}

/** Avisos que no impiden cargar el timeline pero probablemente sean un olvido al actualizarlo. */
function devWarnings(dev: DevDoc, today = todayAR(), now = Date.now()): string[] {
  // Planificación (dependencias que se pisan, fechas fuera de su semana, tareas en fin de semana)…
  const w: string[] = planningWarnings(dev)
  const overdue = dev.features.filter((f) => f.status !== 'hecho' && f.end < today).map((f) => f.id)
  if (overdue.length) {
    w.push(
      overdue.length === 1
        ? `1 feature ya tendría que estar terminada y no está como hecha: ${someIds(overdue)}`
        : `${overdue.length} features ya tendrían que estar terminadas y no están como hechas: ${someIds(overdue)}`,
    )
  }
  const late = dev.features.filter((f) => f.status === 'pendiente' && f.start < today && f.end >= today).map((f) => f.id)
  if (late.length) {
    w.push(
      late.length === 1
        ? `1 feature tendría que haber arrancado y sigue pendiente: ${someIds(late)}`
        : `${late.length} features tendrían que haber arrancado y siguen pendientes: ${someIds(late)}`,
    )
  }
  const lateTasks = dev.features.flatMap((f) => f.tasks.filter((t) => !t.done && t.date !== undefined && t.date < today).map((t) => `"${clip(t.title, 50)}" (${f.id})`))
  if (lateTasks.length) {
    w.push(
      lateTasks.length === 1
        ? `1 tarea con fecha pasada sigue sin tildar: ${someIds(lateTasks, 4)}`
        : `${lateTasks.length} tareas con fecha pasada siguen sin tildar: ${someIds(lateTasks, 4)}`,
    )
  }
  const allTicked = dev.features.filter((f) => f.status !== 'hecho' && f.tasks.length > 0 && f.tasks.every((t) => t.done)).map((f) => f.id)
  if (allTicked.length) {
    w.push(
      allTicked.length === 1
        ? `1 feature tiene todas las tareas tildadas pero no está como hecha: ${someIds(allTicked)}`
        : `${allTicked.length} features tienen todas las tareas tildadas pero no están como hechas: ${someIds(allTicked)}`,
    )
  }
  const noDoneOn = dev.features.filter((f) => f.status === 'hecho' && !f.doneOn).map((f) => f.id)
  if (noDoneOn.length) {
    w.push(`${plural(noDoneOn.length, 'feature hecha no tiene', 'features hechas no tienen')} doneOn (el burn-up usa su fecha de fin): ${someIds(noDoneOn)}`)
  }
  const future = futureUpdatedAt(dev.updatedAt, now)
  if (future) w.push(future)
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

function positiveInt(v: string | undefined, what: string): number | undefined {
  if (v === undefined) return undefined
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1) throw new CliError(`${what} tiene que ser un número entero positivo (recibí "${v}").`)
  return n
}

function userIdFor(db: Db, por: string | undefined): string | null {
  if (por === undefined) return null
  const user = getUserByUsername(db, por)
  if (!user) throw new CliError(`No existe el usuario "${por}". Mirá la lista con: npm run users -- list`)
  return user.id
}

/** Lo que cambia entre el plan y el timeline para export y history. */
type DocKind = {
  /** 'plan' / 'timeline de desarrollo' */
  noun: string
  /** Prefijo de los comandos para los mensajes de ayuda. */
  cmd: string
  sample: string
  max: number
  read: (db: Db) => StoredDoc | null
  entry: (db: Db, id: number) => DocHistoryEntry | null
  count: (db: Db) => number
  list: (db: Db, limit: number) => DocHistoryEntry[]
  describe: (json: string) => string
}

const PLAN_KIND: DocKind = {
  noun: 'plan',
  cmd: 'npm run plan --',
  sample: 'plan/plan.json',
  max: PLAN_HISTORY_MAX,
  read: readStoredPlan,
  entry: getPlanHistoryEntry,
  count: countPlanHistory,
  list: listPlanHistory,
  describe: (json) => {
    const parsed = parseStoredPlan(json)
    if (!parsed.ok) return '(formato viejo)'
    return `${plural(parsed.plan.items.length, 'tarea', 'tareas').padStart(10)}  avance ${String(progressOf(parsed.plan.items)).padStart(3)} %`
  },
}

const DEV_KIND: DocKind = {
  noun: 'timeline de desarrollo',
  cmd: 'npm run plan -- dev',
  sample: 'plan/desarrollo.json',
  max: DEV_HISTORY_MAX,
  read: readStoredDev,
  entry: getDevHistoryEntry,
  count: countDevHistory,
  list: listDevHistory,
  describe: (json) => {
    const parsed = parseStoredDev(json)
    if (!parsed.ok) return '(formato viejo)'
    const f = parsed.dev.features
    return `${plural(f.length, 'feature', 'features').padStart(12)}  avance ${String(devProgress(f)).padStart(3)} %`
  },
}

async function exportCmd(kind: DocKind, arg: string | undefined, init: boolean): Promise<void> {
  const n = positiveInt(arg, 'El número de versión')
  const db = await openExistingDb(init, err)
  try {
    let json: string
    if (n !== undefined) {
      const entry = kind.entry(db, n)
      if (!entry) throw new CliError(`No hay una versión #${n}. Mirá cuáles hay con: ${kind.cmd} history`)
      json = entry.json
      err(`Versión #${n} del ${fmtTs(entry.updatedAt)}${entry.updatedBy ? ` (por ${entry.updatedBy})` : ''}.`)
    } else {
      const stored = kind.read(db)
      if (!stored) throw new CliError(`Todavía no se cargó ningún ${kind.noun}. Cargalo con: ${kind.cmd} import ${kind.sample}`)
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
}

async function historyCmd(kind: DocKind, arg: string | undefined, init: boolean): Promise<void> {
  const limit = positiveInt(arg, 'La cantidad') ?? HISTORY_DEFAULT
  const db = await openExistingDb(init, out)
  try {
    const total = kind.count(db)
    if (!total) {
      out(`Todavía no se cargó ningún ${kind.noun}.`)
      return
    }
    const rows = kind.list(db, limit)
    const current = kind.read(db)
    const shown =
      rows.length === total
        ? plural(total, 'versión', 'versiones')
        : rows.length === 1
          ? `la última de ${total}`
          : `las últimas ${rows.length} de ${total}`
    out(`Versiones del ${kind.noun} (${shown}; se guardan hasta ${kind.max}):\n`)
    rows.forEach((r, idx) => {
      const mark = idx === 0 && current && current.json === r.json ? '  ← vigente' : ''
      out(`  #${String(r.id).padEnd(5)} ${fmtTs(r.updatedAt).padEnd(18)} ${(r.updatedBy ?? '—').padEnd(12)} ${kind.describe(r.json)}${mark}`)
    })
  } finally {
    db.close()
  }
}

// ───────────────────────────── Comandos ─────────────────────────────

type Args = {
  cmd: string | undefined
  rest: string[]
  flags: Set<string>
  por: string | undefined
  plan: string | undefined
}

/** Opciones que llevan un valor (--por ezequiel o --por=ezequiel). */
const VALUE_OPTIONS = {
  '--por': 'el usuario (ej. --por ezequiel)',
  '--plan': 'el archivo del plan (ej. --plan plan/plan.json)',
} as const

function parseArgs(argv: string[]): Args {
  const positional: string[] = []
  const flags = new Set<string>()
  const values: Partial<Record<keyof typeof VALUE_OPTIONS, string>> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const opt = (Object.keys(VALUE_OPTIONS) as (keyof typeof VALUE_OPTIONS)[]).find((o) => a === o || a.startsWith(`${o}=`))
    if (opt) {
      let v: string | undefined
      if (a === opt) {
        v = argv[i + 1]
        if (!v || v.startsWith('-')) throw new CliError(`Falta ${VALUE_OPTIONS[opt]} después de ${opt}.`)
        i++
      } else {
        v = a.slice(opt.length + 1)
        if (!v) throw new CliError(`Falta ${VALUE_OPTIONS[opt]} después de ${opt}=.`)
      }
      values[opt] = v
    } else if (a === '-h') {
      flags.add('--help')
    } else if (a.startsWith('--')) {
      flags.add(a)
    } else {
      positional.push(a)
    }
  }
  const [cmd, ...rest] = positional
  return { cmd, rest, flags, por: values['--por'], plan: values['--plan'] }
}

async function run(argv: string[]): Promise<void> {
  const { cmd, rest, flags, por, plan: planOpt } = parseArgs(argv)
  const isDev = cmd === 'dev'
  const sub = isDev ? rest[0] : cmd
  const args = isDev ? rest.slice(1) : rest
  if (!sub || sub === 'help' || flags.has('--help')) {
    out(HELP)
    return
  }
  for (const f of flags) {
    if (f !== '--init') throw new CliError(`Opción desconocida: "${f}".\n\n${HELP}`)
  }
  if (por !== undefined && sub !== 'import') throw new CliError('--por solo se usa con import (o dev import).')
  if (planOpt !== undefined && !(isDev && sub === 'validate')) throw new CliError('--plan solo se usa con dev validate.')

  // Mensajes de zod en castellano (solo afecta a este proceso).
  z.config(z.locales.es())
  const init = flags.has('--init')

  if (isDev) {
    await runDev(sub, args, { por, planOpt, init })
    return
  }

  switch (sub) {
    case 'validate': {
      const { plan, file } = loadPlanFile(args[0])
      out(`✓ ${file} está bien.`)
      for (const l of summary(plan)) out(l)
      printWarnings(warnings(plan))
      return
    }

    case 'import': {
      // Primero el archivo: si está roto no se toca la base.
      const { plan, file } = loadPlanFile(args[0])
      const db = await openExistingDb(init, out)
      try {
        const userId = userIdFor(db, por)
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
        // El timeline de desarrollo ya cargado apunta a tareas de este plan: avisar si alguna desapareció.
        const dev = currentDev(db)
        const broken = dev ? brokenImplRefs(dev, plan) : []
        if (broken.length) {
          w.push(
            `El timeline de desarrollo cargado apunta a ${plural(broken.length, 'tarea', 'tareas')} que este plan ya no tiene ` +
              `(${someIds(broken.map((b) => `${b.feature} → ${b.impl}`), 4)}). Cargá el timeline actualizado: ` +
              'npm run plan -- dev import plan/desarrollo.json (o bash scripts/plan-push.sh).',
          )
        }
        printWarnings(w)
      } finally {
        db.close()
      }
      return
    }

    case 'export':
      return exportCmd(PLAN_KIND, args[0], init)

    case 'history':
      return historyCmd(PLAN_KIND, args[0], init)

    default:
      throw new CliError(`Comando desconocido: "${sub}".\n\n${HELP}`)
  }
}

async function runDev(
  sub: string,
  args: string[],
  { por, planOpt, init }: { por: string | undefined; planOpt: string | undefined; init: boolean },
): Promise<void> {
  switch (sub) {
    case 'validate': {
      const ref = planForDev(planOpt)
      const { dev, file } = loadDevFile(args[0], ref?.plan ?? null)
      out(`✓ ${file} está bien.`)
      if (ref) out(`  Referencias al plan de implementación revisadas contra ${ref.file}.`)
      for (const l of devSummary(dev)) out(l)
      const w = devWarnings(dev)
      if (!ref) w.unshift('No encontré plan/plan.json: no revisé que las "impl" existan en el plan de implementación (indicalo con --plan <archivo>).')
      printWarnings(w)
      return
    }

    case 'import': {
      // Primero el archivo (formato y consistencia interna): si está roto no se toca la base. Las
      // referencias al plan se revisan contra el plan que está cargado en la base (saveDev).
      const { dev, file } = loadDevFile(args[0], null)
      const db = await openExistingDb(init, out)
      try {
        const userId = userIdFor(db, por)
        const before = readStoredDev(db)
        const prev = before ? parseStoredDev(before.json) : null
        let res: SaveDevResult
        try {
          res = saveDev(db, dev, userId)
        } catch (e) {
          if (e instanceof DevInvalidError) {
            throw problemsError(
              file,
              e.problems,
              '\n  Las "impl" se revisan contra el plan de implementación cargado en la base: si agregaste tareas al plan, cargalo primero ' +
                '(npm run plan -- import plan/plan.json).',
            )
          }
          throw e
        }
        if (!res.changed) {
          out(`= Sin cambios: el timeline vigente ya es igual a ${file} (cargado el ${fmtTs(res.updatedAt)}).`)
        } else {
          out(`✓ Timeline de desarrollo cargado desde ${file}${userId ? ` por ${userId}` : ''}. Ya se ve en /plan (pestaña Desarrollo).`)
        }
        for (const l of devSummary(dev)) out(l)
        const w = devWarnings(dev)
        if (res.changed && prev?.ok && prev.dev.updatedAt === dev.updatedAt) {
          w.unshift(`Cambió el contenido pero updatedAt quedó igual (${dev.updatedAt}): la página va a seguir mostrando la fecha anterior.`)
        }
        if (!res.implChecked) {
          w.unshift('Todavía no hay un plan de implementación cargado en esta base: no se revisó que las "impl" existan.')
        }
        printWarnings(w)
      } finally {
        db.close()
      }
      return
    }

    case 'export':
      return exportCmd(DEV_KIND, args[0], init)

    case 'history':
      return historyCmd(DEV_KIND, args[0], init)

    default:
      throw new CliError(`Comando desconocido: "dev ${sub}".\n\n${HELP}`)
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
