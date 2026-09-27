import fs from 'node:fs'
import path from 'node:path'
import { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getDummyHash, hashPassword, verifyPassword } from './passwords'
import { hashToken, LoginRateLimiter, parseCookieHeader, SESSION_TTL_MS } from './auth'
import { LOGIN_IP_MAX, LOGIN_PAIR_MAX, LOGIN_USER_SOFT_LIMIT, loginDelayMs } from './app'
import { configWarnings } from './config'
import { clientIp, normalizeIp, type AppEnv } from './context'
import { CREDENTIALS_FILENAME, initialsOf, seedUsers, listUsers } from './users'
import { getMeta, migrate, SCHEMA_VERSION } from './db'
import { silentLogger } from './log'
import { jsonInit, loginAs, makeTestApp, sessionCookieFrom, TEST_PASSWORDS, type TestApp } from './testing'

describe('hash de contraseñas (scrypt)', () => {
  it('genera el formato scrypt$N$r$p$salt$hash y verifica', async () => {
    const h = await hashPassword('una clave segura')
    const parts = h.split('$')
    expect(parts).toHaveLength(6)
    expect(parts[0]).toBe('scrypt')
    expect(Number(parts[1])).toBe(2 ** 15)
    expect(Buffer.from(parts[4], 'base64')).toHaveLength(16)
    expect(Buffer.from(parts[5], 'base64')).toHaveLength(64)
    expect(await verifyPassword('una clave segura', h)).toBe(true)
    expect(await verifyPassword('una clave segurA', h)).toBe(false)
  })

  it('usa sal aleatoria (dos hashes de la misma clave difieren)', async () => {
    const [a, b] = await Promise.all([hashPassword('x'), hashPassword('x')])
    expect(a).not.toBe(b)
  })

  it('rechaza hashes mal formados sin tirar error', async () => {
    expect(await verifyPassword('x', '')).toBe(false)
    expect(await verifyPassword('x', 'bcrypt$1$2$3$4$5')).toBe(false)
    expect(await verifyPassword('x', 'scrypt$abc$8$1$AAAA$BBBB')).toBe(false)
    expect(await verifyPassword('x', await getDummyHash())).toBe(false)
  })
})

describe('helpers', () => {
  it('iniciales', () => {
    expect(initialsOf('Brian')).toBe('B')
    expect(initialsOf('valentin')).toBe('V')
    expect(initialsOf('Juan Pérez')).toBe('JP')
    expect(initialsOf('  ')).toBe('?')
  })

  it('parsea el header Cookie', () => {
    expect(parseCookieHeader('a=1; walden_sid=abc%3D; b="x"')).toEqual({ a: '1', walden_sid: 'abc=', b: 'x' })
    expect(parseCookieHeader(undefined)).toEqual({})
  })

  it('rate limiter: 8 fallos en la ventana bloquean, y se libera al pasar la ventana', () => {
    const rl = new LoginRateLimiter(8, 1000)
    const t0 = 1_000_000
    for (let i = 0; i < 7; i++) rl.recordFailure(['ip:1'], t0 + i)
    expect(rl.retryAfterMs(['ip:1'], t0 + 10)).toBe(0)
    rl.recordFailure(['ip:1'], t0 + 8)
    expect(rl.retryAfterMs(['ip:1'], t0 + 10)).toBeGreaterThan(0)
    expect(rl.retryAfterMs(['ip:2'], t0 + 10)).toBe(0)
    expect(rl.retryAfterMs(['ip:1'], t0 + 1001)).toBe(0)
  })

  it('rate limiter acotado: claves largas se recortan y el mapa no pasa de maxKeys', () => {
    const rl = new LoginRateLimiter(2, 60_000, 100)
    const t0 = 1_000_000
    for (let i = 0; i < 1000; i++) rl.recordFailure([`ip:${i}:${'x'.repeat(10_000)}`], t0 + i)
    expect((rl as unknown as { failures: Map<string, number[]> }).failures.size).toBeLessThanOrEqual(100)
    for (const key of (rl as unknown as { failures: Map<string, number[]> }).failures.keys()) expect(key.length).toBeLessThanOrEqual(200)
    // Las más recientes siguen contando.
    expect(rl.count(`ip:999:${'x'.repeat(10_000)}`, t0 + 1000)).toBe(1)
  })
})

describe('base de datos y semilla de usuarios', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await makeTestApp({}, false)
  })
  afterAll(() => t.cleanup())

  it('migraciones idempotentes', () => {
    expect(migrate(t.db)).toBe(SCHEMA_VERSION)
    expect(migrate(t.db)).toBe(SCHEMA_VERSION)
    expect(getMeta(t.db, 'schema_version')).toBe(String(SCHEMA_VERSION))
  })

  it('crea los 3 usuarios con nombre, rol y color', () => {
    const users = listUsers(t.db)
    expect(users.map((u) => [u.id, u.displayName, u.role, u.color, u.initials])).toEqual([
      ['ezequiel', 'Ezequiel', 'Sebigus · Proyecto', '#8b5cf6', 'E'],
      ['brian', 'Brian', 'Director de Operaciones', '#f59e0b', 'B'],
      ['valentin', 'Valentin', 'Operación Walden', '#10b981', 'V'],
    ])
  })

  it('sin WALDEN_PASSWORD_* genera contraseñas legibles y las guarda en credenciales-iniciales.txt', async () => {
    const file = path.join(t.dir, CREDENTIALS_FILENAME)
    const text = fs.readFileSync(file, 'utf8')
    const m = /^brian: (\S+)/m.exec(text)
    expect(m).not.toBeNull()
    const password = m![1]
    expect(password).toMatch(/^walden-[a-z]+-\d{4}-[a-z]+$/)
    const res = await t.app.request('/api/auth/login', jsonInit('POST', { username: 'brian', password }))
    expect(res.status).toBe(200)
  })

  it('volver a sembrar no crea ni pisa nada', async () => {
    const before = listUsers(t.db).map((u) => u.passwordHash)
    const created = await seedUsers(t.db, t.config, silentLogger)
    expect(created).toEqual([])
    expect(listUsers(t.db).map((u) => u.passwordHash)).toEqual(before)
  })
})

describe('API de autenticación', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await makeTestApp()
  })
  afterAll(() => t.cleanup())

  it('health no requiere sesión', async () => {
    const res = await t.app.request('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('las rutas protegidas devuelven 401 con mensaje en español', async () => {
    for (const p of ['/api/auth/me', '/api/users', '/api/boards', '/api/templates']) {
      const res = await t.app.request(p)
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'Necesitás iniciar sesión' })
    }
    const bogus = await t.app.request('/api/auth/me', { headers: { Cookie: 'walden_sid=inventado' } })
    expect(bogus.status).toBe(401)
  })

  it('login correcto: cookie HttpOnly/Lax/30 días y usuario público', async () => {
    const res = await t.app.request('/api/auth/login', jsonInit('POST', { username: '  Brian ', password: TEST_PASSWORDS.brian }))
    expect(res.status).toBe(200)
    const body = (await res.json()) as { user: Record<string, unknown> }
    expect(body.user).toEqual({
      id: 'brian',
      username: 'brian',
      displayName: 'Brian',
      role: 'Director de Operaciones',
      color: '#f59e0b',
      initials: 'B',
    })
    const setCookie = res.headers.get('set-cookie') ?? ''
    expect(setCookie).toMatch(/walden_sid=[A-Za-z0-9_-]{43}/)
    expect(setCookie).toMatch(/HttpOnly/i)
    expect(setCookie).toMatch(/SameSite=Lax/i)
    expect(setCookie).toMatch(/Path=\//)
    expect(setCookie).toContain(`Max-Age=${SESSION_TTL_MS / 1000}`)
    expect(setCookie).not.toMatch(/Secure/i)

    // En la DB se guarda el sha256 del token, nunca el token.
    const token = /walden_sid=([^;]+)/.exec(setCookie)![1]
    const row = t.db.prepare('SELECT token_hash FROM sessions WHERE token_hash = ?').get(hashToken(token))
    expect(row).toBeDefined()
    expect(t.db.prepare('SELECT 1 FROM sessions WHERE token_hash = ?').get(token)).toBeUndefined()

    const me = await t.app.request('/api/auth/me', { headers: { Cookie: `walden_sid=${token}` } })
    expect(me.status).toBe(200)
    expect(((await me.json()) as { user: { id: string } }).user.id).toBe('brian')

    const session = await t.app.request('/api/auth/session', { headers: { Cookie: `walden_sid=${token}` } })
    expect(session.status).toBe(200)
    expect(((await session.json()) as { user: { id: string } }).user.id).toBe('brian')
  })

  it('/api/auth/session sin sesión responde 200 { user: null } (sin 401)', async () => {
    for (const headers of [undefined, { Cookie: 'walden_sid=inventado' }]) {
      const res = await t.app.request('/api/auth/session', { headers })
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ user: null })
    }
  })

  it('login incorrecto: 401 genérico (usuario existente o no)', async () => {
    for (const body of [
      { username: 'brian', password: 'mala' },
      { username: 'nadie', password: 'x' },
    ]) {
      const res = await t.app.request('/api/auth/login', jsonInit('POST', body))
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'Usuario o contraseña incorrectos' })
    }
  })

  it('valida el cuerpo del login', async () => {
    const res = await t.app.request('/api/auth/login', jsonInit('POST', { username: 'brian' }))
    expect(res.status).toBe(400)
    const bad = await t.app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{no es json',
    })
    expect(bad.status).toBe(400)
    expect(await bad.json()).toEqual({ error: 'El cuerpo no es un JSON válido' })
  })

  it('GET /api/users lista los usuarios habilitados', async () => {
    const cookie = await loginAs(t.app, 'valentin')
    const res = await t.app.request('/api/users', { headers: { Cookie: cookie } })
    const { users } = (await res.json()) as { users: Array<{ id: string }> }
    expect(users.map((u) => u.id)).toEqual(['ezequiel', 'brian', 'valentin'])
    t.db.prepare("UPDATE users SET disabled = 1 WHERE id = 'ezequiel'").run()
    try {
      const again = await t.app.request('/api/users', { headers: { Cookie: cookie } })
      const list = ((await again.json()) as { users: Array<{ id: string }> }).users.map((u) => u.id)
      expect(list).toEqual(['brian', 'valentin'])
      const blocked = await t.app.request('/api/auth/login', jsonInit('POST', { username: 'ezequiel', password: TEST_PASSWORDS.ezequiel }))
      expect(blocked.status).toBe(401)
    } finally {
      t.db.prepare("UPDATE users SET disabled = 0 WHERE id = 'ezequiel'").run()
    }
  })

  it('logout borra la sesión y la cookie (204)', async () => {
    const cookie = await loginAs(t.app, 'ezequiel')
    const res = await t.app.request('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie } })
    expect(res.status).toBe(204)
    expect(res.headers.get('set-cookie')).toMatch(/walden_sid=;.*Max-Age=0/)
    const me = await t.app.request('/api/auth/me', { headers: { Cookie: cookie } })
    expect(me.status).toBe(401)
    // Logout sin sesión también responde 204.
    expect((await t.app.request('/api/auth/logout', { method: 'POST' })).status).toBe(204)
  })

  it('cambio de contraseña: valida, invalida las otras sesiones y mantiene la actual', async () => {
    const current = await loginAs(t.app, 'valentin')
    const other = await loginAs(t.app, 'valentin')
    const headers = { Cookie: current }

    const wrong = await t.app.request('/api/auth/password', jsonInit('POST', { currentPassword: 'nope', newPassword: 'otra-clave-larga' }, headers))
    expect(wrong.status).toBe(400)
    expect(await wrong.json()).toEqual({ error: 'La contraseña actual no coincide' })

    const short = await t.app.request('/api/auth/password', jsonInit('POST', { currentPassword: TEST_PASSWORDS.valentin, newPassword: 'corta' }, headers))
    expect(short.status).toBe(400)
    expect(((await short.json()) as { error: string }).error).toMatch(/al menos 8/)

    const ok = await t.app.request(
      '/api/auth/password',
      jsonInit('POST', { currentPassword: TEST_PASSWORDS.valentin, newPassword: 'nueva-clave-segura' }, headers),
    )
    expect(ok.status).toBe(204)
    expect((await t.app.request('/api/auth/me', { headers: { Cookie: current } })).status).toBe(200)
    expect((await t.app.request('/api/auth/me', { headers: { Cookie: other } })).status).toBe(401)

    await loginAs(t.app, 'valentin', 'nueva-clave-segura')
    const old = await t.app.request('/api/auth/login', jsonInit('POST', { username: 'valentin', password: TEST_PASSWORDS.valentin }))
    expect(old.status).toBe(401)
  })

  it('renovación deslizante: si faltan < 15 días, extiende y reemite la cookie', async () => {
    const cookie = await loginAs(t.app, 'brian')
    const token = cookie.split('=')[1]
    const soon = Date.now() + 2 * 24 * 60 * 60 * 1000
    t.db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(soon, hashToken(token))
    const res = await t.app.request('/api/auth/me', { headers: { Cookie: cookie } })
    expect(res.status).toBe(200)
    expect(sessionCookieFrom(res)).toBe(cookie)
    const row = t.db.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?').get(hashToken(token))
    expect(Number(row?.expires_at)).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000)

    // Sin necesidad de renovar, no se reemite.
    const again = await t.app.request('/api/auth/me', { headers: { Cookie: cookie } })
    expect(again.headers.get('set-cookie')).toBeNull()
  })

  it('sesión vencida → 401', async () => {
    const cookie = await loginAs(t.app, 'brian')
    t.db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(Date.now() - 1, hashToken(cookie.split('=')[1]))
    expect((await t.app.request('/api/auth/me', { headers: { Cookie: cookie } })).status).toBe(401)
  })
})

describe('rate limit de login', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await makeTestApp()
  })
  afterAll(() => t.cleanup())

  it('8 fallos desde la misma IP → 429 para ese usuario (aunque después la clave sea correcta)', async () => {
    for (let i = 0; i < 8; i++) {
      const res = await t.app.request('/api/auth/login', jsonInit('POST', { username: 'brian', password: `mala-${i}` }))
      expect(res.status).toBe(401)
    }
    const blocked = await t.app.request('/api/auth/login', jsonInit('POST', { username: 'brian', password: TEST_PASSWORDS.brian }))
    expect(blocked.status).toBe(429)
    expect(await blocked.json()).toEqual({ error: 'Demasiados intentos. Esperá unos minutos y probá de nuevo.' })
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)

    // Misma IP, otro usuario: sigue pudiendo entrar (el bloqueo duro es por IP + usuario).
    const sameIp = await t.app.request('/api/auth/login', jsonInit('POST', { username: 'ezequiel', password: TEST_PASSWORDS.ezequiel }))
    expect(sameIp.status).toBe(200)
  })

  it('fallos desde otras IPs no dejan afuera al usuario: solo demoran', async () => {
    const proxied = await makeTestApp({ trustProxy: true })
    try {
      const from = (ip: string) => ({ 'X-Forwarded-For': ip })
      for (let i = 0; i < LOGIN_PAIR_MAX; i++) {
        const res = await proxied.app.request('/api/auth/login', jsonInit('POST', { username: 'brian', password: `mala-${i}` }, from('203.0.113.9')))
        expect(res.status).toBe(401)
      }
      // El atacante quedó bloqueado…
      const attacker = await proxied.app.request('/api/auth/login', jsonInit('POST', { username: 'brian', password: 'otra' }, from('203.0.113.9')))
      expect(attacker.status).toBe(429)
      // …pero Brian, desde su IP, entra (con una pequeña demora).
      const started = Date.now()
      const real = await proxied.app.request('/api/auth/login', jsonInit('POST', { username: 'brian', password: TEST_PASSWORDS.brian }, from('198.51.100.7')))
      expect(real.status).toBe(200)
      expect(Date.now() - started).toBeGreaterThanOrEqual(loginDelayMs(LOGIN_PAIR_MAX) - 20)
    } finally {
      proxied.cleanup()
    }
  })

  it('una IP probando muchos usuarios distintos → 429', async () => {
    const proxied = await makeTestApp({ trustProxy: true })
    try {
      const init = (i: number) => jsonInit('POST', { username: `nadie${i}`, password: 'x' }, { 'X-Forwarded-For': '203.0.113.50' })
      for (let i = 0; i < LOGIN_IP_MAX; i++) expect((await proxied.app.request('/api/auth/login', init(i))).status).toBe(401)
      expect((await proxied.app.request('/api/auth/login', init(999))).status).toBe(429)
    } finally {
      proxied.cleanup()
    }
  })

  it('demora progresiva por usuario, con techo', () => {
    expect(loginDelayMs(0)).toBe(0)
    expect(loginDelayMs(LOGIN_USER_SOFT_LIMIT - 1)).toBe(0)
    expect(loginDelayMs(LOGIN_USER_SOFT_LIMIT)).toBe(250)
    expect(loginDelayMs(LOGIN_USER_SOFT_LIMIT + 1)).toBe(500)
    expect(loginDelayMs(1000)).toBe(5000)
  })
})

describe('cambio de contraseña: límite de intentos', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await makeTestApp()
  })
  afterAll(() => t.cleanup())

  it('8 contraseñas actuales incorrectas → 429 (aunque después acierte)', async () => {
    const cookie = await loginAs(t.app, 'valentin')
    const change = (currentPassword: string) =>
      t.app.request('/api/auth/password', jsonInit('POST', { currentPassword, newPassword: 'una-clave-nueva-larga' }, { Cookie: cookie }))
    for (let i = 0; i < LOGIN_PAIR_MAX; i++) expect((await change(`mala-${i}`)).status).toBe(400)
    const blocked = await change(TEST_PASSWORDS.valentin)
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
  })
})

describe('IP del cliente detrás de un proxy', () => {
  async function ipFor(headers: Record<string, string>, trustProxy = true, hops = 1): Promise<string> {
    const app = new Hono<AppEnv>()
    app.get('/', (c) => c.text(clientIp(c, trustProxy, hops)))
    const res = await app.request('/', { headers })
    return res.text()
  }

  it('usa el valor de X-Forwarded-For que agregó el proxy (el de la derecha), no el que manda el cliente', async () => {
    expect(await ipFor({ 'X-Forwarded-For': '1.1.1.1, 203.0.113.9' })).toBe('203.0.113.9')
    expect(await ipFor({ 'X-Forwarded-For': '1.1.1.1, 203.0.113.9, 10.0.0.2' }, true, 2)).toBe('203.0.113.9')
    expect(await ipFor({ 'X-Forwarded-For': '203.0.113.9:4321' })).toBe('203.0.113.9')
    expect(await ipFor({ 'X-Forwarded-For': '[2001:db8::1]:443' })).toBe('2001:db8::1')
  })

  it('valores inválidos o gigantes no se usan como IP', async () => {
    expect(await ipFor({ 'X-Forwarded-For': 'x'.repeat(8000) })).toBe('desconocida')
    expect(await ipFor({ 'X-Forwarded-For': '1.1.1.1, no-es-una-ip' })).toBe('desconocida')
    expect(await ipFor({ 'X-Forwarded-For': 'basura', 'X-Real-IP': '198.51.100.7' })).toBe('198.51.100.7')
    // Sin TRUST_PROXY el header se ignora.
    expect(await ipFor({ 'X-Forwarded-For': '203.0.113.9' }, false)).toBe('desconocida')
  })

  it('normalizeIp', () => {
    expect(normalizeIp(' 10.0.0.1 ')).toBe('10.0.0.1')
    expect(normalizeIp('::FFFF:10.0.0.1')).toBe('::ffff:10.0.0.1')
    expect(normalizeIp('999.1.1.1')).toBeUndefined()
    expect(normalizeIp('')).toBeUndefined()
  })
})

describe('advertencias de configuración', () => {
  it('avisa en producción sin TRUST_PROXY', () => {
    expect(configWarnings({ isProduction: true, trustProxy: false, cookieSecure: 'auto' })).toHaveLength(1)
    expect(configWarnings({ isProduction: true, trustProxy: true, cookieSecure: 'auto' })).toEqual([])
    expect(configWarnings({ isProduction: false, trustProxy: false, cookieSecure: 'auto' })).toEqual([])
  })
})

describe('anti-CSRF y Content-Type', () => {
  let t: TestApp
  let cookie: string
  beforeAll(async () => {
    t = await makeTestApp()
    cookie = await loginAs(t.app, 'ezequiel')
  })
  afterAll(() => t.cleanup())

  it('Origin de otro sitio → 403', async () => {
    const res = await t.app.request(
      'http://localhost/api/boards',
      jsonInit('POST', { name: 'X' }, { Cookie: cookie, Host: 'localhost', Origin: 'https://malicioso.example' }),
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Origen no permitido' })
    const nullOrigin = await t.app.request('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie, Origin: 'null' } })
    expect(nullOrigin.status).toBe(403)
  })

  it('Origin del mismo host → OK; sin Origin → OK', async () => {
    const same = await t.app.request(
      'http://localhost:8787/api/boards',
      jsonInit('POST', { name: 'Mismo origen' }, { Cookie: cookie, Host: 'localhost:8787', Origin: 'http://localhost:8787' }),
    )
    expect(same.status).toBe(201)
    const none = await t.app.request('/api/boards', jsonInit('POST', { name: 'Sin origin' }, { Cookie: cookie }))
    expect(none.status).toBe(201)
  })

  it('X-Forwarded-Host solo cuenta con TRUST_PROXY', async () => {
    const init = jsonInit(
      'POST',
      { name: 'Proxy' },
      { Cookie: cookie, Host: 'interno:8787', 'X-Forwarded-Host': 'pizarra.walden.com', Origin: 'https://pizarra.walden.com' },
    )
    expect((await t.app.request('http://interno:8787/api/boards', init)).status).toBe(403)
    const proxied = await makeTestApp({ trustProxy: true })
    try {
      const c2 = await loginAs(proxied.app, 'ezequiel')
      const init2 = jsonInit(
        'POST',
        { name: 'Proxy' },
        { Cookie: c2, Host: 'interno:8787', 'X-Forwarded-Host': 'pizarra.walden.com', Origin: 'https://pizarra.walden.com' },
      )
      expect((await proxied.app.request('http://interno:8787/api/boards', init2)).status).toBe(201)
    } finally {
      proxied.cleanup()
    }
  })

  it('cuerpo que no es JSON → 415', async () => {
    const res = await t.app.request('/api/boards', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'text/plain' }, body: 'name=x' })
    expect(res.status).toBe(415)
    const form = await t.app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'username=brian&password=x',
    })
    expect(form.status).toBe(415)
  })

  it('cookie Secure con COOKIE_SECURE=true o con X-Forwarded-Proto https + TRUST_PROXY', async () => {
    const secure = await makeTestApp({ cookieSecure: 'always' })
    try {
      const res = await secure.app.request('/api/auth/login', jsonInit('POST', { username: 'brian', password: TEST_PASSWORDS.brian }))
      expect(res.headers.get('set-cookie')).toMatch(/Secure/)
    } finally {
      secure.cleanup()
    }
    const proxied = await makeTestApp({ trustProxy: true })
    try {
      const res = await proxied.app.request(
        '/api/auth/login',
        jsonInit('POST', { username: 'brian', password: TEST_PASSWORDS.brian }, { 'X-Forwarded-Proto': 'https' }),
      )
      expect(res.headers.get('set-cookie')).toMatch(/Secure/)
    } finally {
      proxied.cleanup()
    }
  })
})
