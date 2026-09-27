/**
 * Publica la pizarra en internet con un Quick Tunnel de Cloudflare (https://*.trycloudflare.com).
 *
 *   node scripts/publicar.mjs          (o doble clic en scripts/publicar.cmd)
 *
 * Qué hace:
 *   1. Compila si falta dist/ o dist-server/.
 *   2. Levanta el servidor en modo producción SOLO en 127.0.0.1 (no queda expuesto en la red local),
 *      con TRUST_PROXY y cookie Secure porque llega por el túnel HTTPS.
 *   3. Abre el túnel con cloudflared, muestra el link y lo guarda en DATA_DIR/url-publica.txt.
 *   4. Al cerrar (Ctrl+C o cerrar la ventana) apaga todo; el servidor guarda las pizarras antes de salir.
 *
 * Importante: el link cambia cada vez que se vuelve a publicar, y funciona mientras esta PC esté
 * prendida y esta ventana abierta. Para algo permanente, ver README → Deploy.
 */
import { spawn, spawnSync } from 'node:child_process'
import dns from 'node:dns'
import fs from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.env.PORT ?? 8787)
const dataDir = path.resolve(root, process.env.DATA_DIR ?? 'data')
const isWin = process.platform === 'win32'

const c = {
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
}

function fail(msg) {
  console.error(c.red(`\n✖ ${msg}\n`))
  shutdown(1)
}

function findCloudflared() {
  if (process.env.CLOUDFLARED) return process.env.CLOUDFLARED
  const candidates = isWin
    ? ['C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe']
    : ['/usr/local/bin/cloudflared', '/usr/bin/cloudflared', '/opt/homebrew/bin/cloudflared']
  for (const p of candidates) if (fs.existsSync(p)) return p
  const which = spawnSync(isWin ? 'where' : 'which', ['cloudflared'], { encoding: 'utf8' })
  const found = which.stdout?.split(/\r?\n/).find(Boolean)
  return found || null
}

// ─── 0. ¿La pizarra ya vive en otro servidor? ───────────────────────────
// Si existe DATA_DIR/MIGRADO-A-AZURE.txt, esta copia local es vieja: publicarla crearía una
// segunda pizarra con datos distintos. Se puede forzar borrando ese archivo.
const migrated = path.join(dataDir, 'MIGRADO-A-AZURE.txt')
if (fs.existsSync(migrated)) {
  console.log('')
  console.log(c.yellow('⚠ Esta copia local ya no es la pizarra "de verdad".'))
  console.log('')
  console.log(fs.readFileSync(migrated, 'utf8'))
  process.exit(1)
}

// ─── 1. Build si hace falta ────────────────────────────────────────────
if (!fs.existsSync(path.join(root, 'dist', 'index.html')) || !fs.existsSync(path.join(root, 'dist-server', 'index.js'))) {
  console.log(c.cyan('› Compilando la versión de producción (una sola vez)…'))
  const r = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell: true })
  if (r.status !== 0) {
    console.error(c.red('✖ Falló la compilación.'))
    process.exit(1)
  }
}

const cloudflaredPath = findCloudflared()
if (!cloudflaredPath) {
  console.error(c.red('✖ No encontré cloudflared. Instalalo con: winget install Cloudflare.cloudflared'))
  process.exit(1)
}

// ─── 2. Servidor ───────────────────────────────────────────────────────
const children = []
let closing = false

function shutdown(code = 0) {
  if (closing) return
  closing = true
  console.log(c.dim('\n› Apagando (guardando las pizarras)…'))
  for (const ch of children) {
    if (ch.exitCode === null) {
      try {
        ch.kill('SIGINT')
      } catch {
        /* ya terminó */
      }
    }
  }
  const t = setTimeout(() => process.exit(code), 8000)
  t.unref()
  Promise.all(children.map((ch) => (ch.exitCode !== null ? null : new Promise((r) => ch.once('exit', r))))).then(() =>
    process.exit(code),
  )
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
process.on('SIGHUP', () => shutdown(0))
if (isWin) process.on('SIGBREAK', () => shutdown(0))

console.log(c.cyan(`› Levantando el servidor en http://127.0.0.1:${port} (producción)…`))
const server = spawn(process.execPath, ['dist-server/index.js'], {
  cwd: root,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    HOST: '127.0.0.1',
    DATA_DIR: dataDir,
    TRUST_PROXY: 'true',
    TRUST_PROXY_HOPS: '1',
    COOKIE_SECURE: 'true',
  },
  stdio: ['ignore', 'inherit', 'inherit'],
})
children.push(server)
server.on('exit', (code) => {
  if (!closing) fail(`El servidor se detuvo (código ${code}).`)
})

async function waitForHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`)
      if (r.ok) return true
    } catch {
      /* todavía no */
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

if (!(await waitForHealth())) fail('El servidor no respondió a tiempo.')

// ─── 3. Túnel ──────────────────────────────────────────────────────────
console.log(c.cyan('› Abriendo el túnel de Cloudflare…'))
fs.mkdirSync(dataDir, { recursive: true })
const logFile = fs.createWriteStream(path.join(dataDir, 'cloudflared.log'), { flags: 'a' })
const tunnel = spawn(cloudflaredPath, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
})
children.push(tunnel)

let publicUrl = null
const URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i

/**
 * Espera a que el link exista de verdad en internet ANTES de mostrarlo. Si alguien (o el router de
 * la oficina) lo consulta antes de que el DNS esté publicado, queda cacheado como "no existe" hasta
 * 30 minutos. Por eso se consulta solo a DNS públicos (1.1.1.1 / 8.8.8.8), nunca al DNS local.
 */
async function waitUntilReachable(url) {
  const host = new URL(url).hostname
  const resolver = new dns.promises.Resolver()
  resolver.setServers(['1.1.1.1', '8.8.8.8'])
  for (let i = 0; i < 60; i++) {
    try {
      const [ip] = await resolver.resolve4(host)
      const ok = await new Promise((resolve) => {
        const req = https.get(
          { host, path: '/api/health', timeout: 8000, lookup: (_h, opts, cb) => (opts?.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)) },
          (res) => {
            res.resume()
            resolve(res.statusCode === 200)
          },
        )
        req.on('error', () => resolve(false))
        req.on('timeout', () => req.destroy())
      })
      if (ok) return true
    } catch {
      /* todavía no está publicado */
    }
    await new Promise((r) => setTimeout(r, 3000))
  }
  return false
}

async function announce(url) {
  console.log(c.dim('› Esperando a que el link esté disponible en internet (puede tardar hasta un minuto)…'))
  console.log(c.dim('  No lo abras todavía: si se consulta antes de tiempo, la red puede recordarlo como inexistente.'))
  const ready = await waitUntilReachable(url)
  if (closing) return
  if (!ready) console.log(c.yellow('  El link tarda en responder desde afuera; igual te lo muestro. Si no abre, esperá unos minutos.'))
  fs.writeFileSync(path.join(dataDir, 'url-publica.txt'), url + '\n')
  const creds = path.join(dataDir, 'credenciales-iniciales.txt')
  console.log('')
  console.log(c.green('  ┌──────────────────────────────────────────────────────────────'))
  console.log(c.green('  │ ') + c.bold('Walden · Pizarra está publicada'))
  console.log(c.green('  │'))
  console.log(c.green('  │ ') + c.bold(c.cyan(url)))
  console.log(c.green('  │'))
  if (fs.existsSync(creds)) console.log(c.green('  │ ') + `Usuarios y contraseñas iniciales: ${creds}`)
  console.log(c.green('  │ ') + c.dim('El link funciona mientras esta ventana esté abierta y la PC prendida.'))
  console.log(c.green('  │ ') + c.dim('Cerrá esta ventana (o Ctrl+C) para apagarla.'))
  console.log(c.green('  └──────────────────────────────────────────────────────────────'))
  console.log('')
}

// Un link viejo en el archivo confundiría: se borra hasta que el nuevo esté listo.
fs.rmSync(path.join(dataDir, 'url-publica.txt'), { force: true })

function onTunnelOutput(chunk) {
  const text = chunk.toString()
  logFile.write(text)
  if (!publicUrl) {
    const m = URL_RE.exec(text)
    if (m) {
      publicUrl = m[0]
      void announce(publicUrl)
    }
  }
  for (const line of text.split(/\r?\n/)) {
    if (/\bERR\b|error/i.test(line) && !/Cannot determine default configuration path/i.test(line)) {
      console.log(c.yellow(`  [túnel] ${line.trim()}`))
    }
  }
}
tunnel.stdout.on('data', onTunnelOutput)
tunnel.stderr.on('data', onTunnelOutput)
tunnel.on('exit', (code) => {
  if (!closing) fail(`El túnel de Cloudflare se cerró (código ${code}). Volvé a publicar para obtener un link nuevo.`)
})

setTimeout(() => {
  if (!publicUrl && !closing) console.log(c.yellow('  Todavía esperando el link del túnel… (ver data/cloudflared.log)'))
}, 30000).unref()
