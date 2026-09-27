import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { AnimatePresence, motion, useAnimate, useMotionValue, useReducedMotion, useSpring } from 'motion/react'
import { ArrowRight, CircleAlert, Eye, EyeOff, Lock, ShieldCheck, Timer, UserRound, WifiOff } from 'lucide-react'
import { ApiError } from '@/lib/api'
import { getLastUsername, useAuth } from '@/lib/auth'
import { cn } from '@/lib/cn'
import { submitOnEnter } from '@/lib/forms'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { Button, Input, Logo } from '@/ui'
import { EcosystemIllustration } from '@/components/EcosystemIllustration'

type LoginError = {
  message: string
  field?: 'username' | 'password'
  /** 0 = sin conexión, 429 = demasiados intentos, etc. */
  status?: number
}

const LEGEND = [
  { label: 'Sincronización', color: '#06b6d4', dashed: false },
  { label: 'Flujo de datos', color: '#8b5cf6', dashed: false },
  { label: 'Reemplaza a', color: '#f43f5e', dashed: true },
] as const

/** Mouse → valores -1..1 suavizados con resorte, para el parallax de la ilustración. */
function useParallax() {
  const reduce = useReducedMotion() ?? false
  const rawX = useMotionValue(0)
  const rawY = useMotionValue(0)
  const x = useSpring(rawX, { stiffness: 60, damping: 18, mass: 0.6 })
  const y = useSpring(rawY, { stiffness: 60, damping: 18, mass: 0.6 })
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (reduce || e.pointerType === 'touch') return
    const r = e.currentTarget.getBoundingClientRect()
    rawX.set(((e.clientX - r.left) / r.width) * 2 - 1)
    rawY.set(((e.clientY - r.top) / r.height) * 2 - 1)
  }
  const onPointerLeave = () => {
    rawX.set(0)
    rawY.set(0)
  }
  return { x, y, onPointerMove, onPointerLeave }
}

export function LoginPage() {
  const { login } = useAuth()
  const [lastUsername] = useState(() => getLastUsername())
  const [returning, setReturning] = useState(() => Boolean(lastUsername))
  const [username, setUsername] = useState(lastUsername ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [error, setError] = useState<LoginError | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const userRef = useRef<HTMLInputElement>(null)
  const passRef = useRef<HTMLInputElement>(null)
  const [cardRef, animate] = useAnimate<HTMLDivElement>()
  const reduce = useReducedMotion() ?? false
  const parallax = useParallax()

  useDocumentTitle(returning ? '¡Hola de nuevo!' : 'Iniciá sesión')

  // Foco inicial: contraseña si ya conocemos al usuario, si no el usuario.
  useEffect(() => {
    const el = lastUsername ? passRef.current : userRef.current
    el?.focus()
  }, [lastUsername])

  const shake = () => {
    if (reduce || !cardRef.current) return
    void animate(cardRef.current, { x: [0, -9, 8, -5, 4, 0] }, { duration: 0.42, ease: 'easeInOut' })
  }

  const fail = (err: LoginError, focus: 'username' | 'password') => {
    setError(err)
    shake()
    ;(focus === 'username' ? userRef : passRef).current?.focus()
  }

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (submitting) return
    const u = username.trim()
    if (!u) return fail({ message: 'Escribí tu usuario para entrar.', field: 'username' }, 'username')
    if (!password) return fail({ message: 'Escribí tu contraseña.', field: 'password' }, 'password')
    setSubmitting(true)
    setError(null)
    try {
      // Al quedar autenticado, la ruta /login redirige sola a `next` (o al inicio).
      await login(u, password)
    } catch (err) {
      const status = err instanceof ApiError ? err.status : undefined
      const message =
        err instanceof ApiError && err.message ? err.message : 'No pudimos iniciar sesión. Probá de nuevo en un ratito.'
      setPassword('')
      fail({ message, status }, 'password')
    } finally {
      setSubmitting(false)
    }
  }

  const onPasswordKey = (e: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(e.getModifierState('CapsLock'))
  }

  const switchUser = () => {
    setReturning(false)
    setUsername('')
    setPassword('')
    setError(null)
    requestAnimationFrame(() => userRef.current?.focus())
  }

  const ErrorIcon = error?.status === 429 ? Timer : error?.status === 0 ? WifiOff : CircleAlert

  return (
    <div className="relative grid min-h-dvh bg-bg lg:grid-cols-[minmax(0,1.12fr)_minmax(440px,0.88fr)]">
      {/* ───────── Panel izquierdo: el ecosistema ───────── */}
      <section
        aria-label="Presentación del proyecto"
        onPointerMove={parallax.onPointerMove}
        onPointerLeave={parallax.onPointerLeave}
        className="bg-aurora relative hidden overflow-hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col"
      >
        <div aria-hidden="true" className="bg-dots absolute inset-0 opacity-80 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_80%)]" />
        <div aria-hidden="true" className="eco-backglow left-[18%] top-[30%] h-72 w-72 bg-[#8b5cf6]" />
        <div aria-hidden="true" className="eco-backglow bottom-[12%] right-[10%] h-64 w-64 bg-[#06b6d4] opacity-35" />
        <div aria-hidden="true" className="wp-login-divider absolute bottom-0 right-0 top-0 w-px" />

        <header className="relative z-10 flex items-center justify-between px-10 pt-9 xl:px-14 [@media(max-height:820px)]:pt-6">
          <Logo size={38} subtitle="Pizarra" />
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted backdrop-blur">
            <span className="wp-live-dot" aria-hidden="true" />
            Colaboración en vivo
          </span>
        </header>

        <div className="relative z-0 min-h-0 flex-1 px-8 xl:px-12 [container-type:size]">
          <div className="absolute inset-0 flex items-center justify-center px-8 xl:px-12">
            <div className="w-[min(100cqw,calc(100cqh*1.2308),680px)]">
              <EcosystemIllustration px={parallax.x} py={parallax.y} />
            </div>
          </div>
        </div>

        <div className="relative z-10 px-10 pb-10 xl:px-14 xl:pb-12 [@media(max-height:820px)]:pb-7">
          <motion.h2
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1], delay: 0.1 }}
            className="max-w-xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-fg xl:text-[46px] [@media(max-height:820px)]:text-[32px]"
          >
            El mapa vivo del nuevo <span className="text-gradient-brand whitespace-nowrap">ecosistema Walden</span>
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1], delay: 0.2 }}
            className="mt-4 max-w-lg text-[15px] leading-relaxed text-muted [@media(max-height:820px)]:mt-2.5 [@media(max-height:820px)]:text-sm"
          >
            Sistemas de hoy, integraciones e ideas conectadas en una pizarra que diseñamos juntos y en tiempo real.
          </motion.p>
          <motion.ul
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.35 }}
            className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-subtle [@media(max-height:820px)]:mt-4"
            aria-label="Referencias de las conexiones"
          >
            {LEGEND.map((l) => (
              <li key={l.label} className="inline-flex items-center gap-2">
                <svg width="26" height="6" aria-hidden="true">
                  <line
                    x1="1"
                    y1="3"
                    x2="25"
                    y2="3"
                    stroke={l.color}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeDasharray={l.dashed ? '5 4' : undefined}
                  />
                </svg>
                {l.label}
              </li>
            ))}
          </motion.ul>
        </div>
      </section>

      {/* ───────── Panel derecho: formulario ───────── */}
      <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10 sm:px-8">
        <div aria-hidden="true" className="bg-aurora absolute inset-0 lg:hidden" />
        <div
          aria-hidden="true"
          className="bg-dots absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)] lg:hidden"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 hidden bg-[radial-gradient(36rem_28rem_at_50%_30%,color-mix(in_oklab,var(--brand)_9%,transparent),transparent_70%)] lg:block"
        />

        <div className="relative w-full max-w-[420px]">
          {/* Encabezado mobile */}
          <div className="mb-8 lg:hidden">
            <Logo size={36} subtitle="Pizarra" />
            <h2 className="mt-6 text-[28px] font-semibold leading-tight tracking-tight text-fg">
              El mapa vivo del nuevo <span className="text-gradient-brand whitespace-nowrap">ecosistema Walden</span>
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              ERP, WMS y Catálogo Mayorista conectados con Mercado Libre y Tienda Nube.
            </p>
          </div>

          <motion.div
            ref={cardRef}
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.55, ease: [0.2, 0.8, 0.2, 1] }}
            className="glass relative rounded-3xl p-7 sm:p-8"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 -top-px h-px bg-[linear-gradient(90deg,transparent,color-mix(in_oklab,var(--brand)_70%,transparent),color-mix(in_oklab,var(--brand-2)_60%,transparent),transparent)]"
            />
            <div className="mb-7 hidden items-center justify-between lg:flex">
              <Logo size={40} subtitle={null} />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-muted">
                <ShieldCheck size={13} className="text-success" aria-hidden="true" />
                Acceso privado
              </span>
            </div>

            <h1 className="text-[26px] font-semibold tracking-tight text-fg">
              {returning ? '¡Hola de nuevo!' : 'Iniciá sesión'}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              {returning
                ? 'Ingresá tu contraseña para seguir donde lo dejaste.'
                : 'Entrá con tu usuario para ver y editar el mapa del proyecto.'}
            </p>

            <form className="mt-7 flex flex-col gap-4" onSubmit={onSubmit} onKeyDown={submitOnEnter} noValidate>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-username" className="text-xs font-medium uppercase tracking-wide text-subtle">
                  Usuario
                </label>
                <Input
                  ref={userRef}
                  id="login-username"
                  name="username"
                  icon={UserRound}
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="tu.usuario"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value)
                    if (error?.field === 'username') setError(null)
                  }}
                  invalid={error?.field === 'username'}
                  aria-describedby={error?.field === 'username' ? 'login-error' : undefined}
                  className="h-11 text-[15px]"
                  disabled={submitting}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-password" className="text-xs font-medium uppercase tracking-wide text-subtle">
                  Contraseña
                </label>
                <div className="relative">
                  <Input
                    ref={passRef}
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    icon={Lock}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (error?.field === 'password') setError(null)
                    }}
                    onKeyDown={onPasswordKey}
                    onKeyUp={onPasswordKey}
                    onBlur={() => setCapsLock(false)}
                    invalid={error?.field === 'password' || (!!error && !error.field)}
                    aria-describedby={error && error.field !== 'username' ? 'login-error' : undefined}
                    className="h-11 pr-11 text-[15px]"
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowPassword((v) => !v)
                      passRef.current?.focus()
                    }}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    aria-pressed={showPassword}
                    aria-controls="login-password"
                    className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-surface-3 hover:text-fg"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {capsLock ? (
                    <motion.p
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="text-xs font-medium text-warning-fg"
                    >
                      Ojo: tenés activado Bloq Mayús.
                    </motion.p>
                  ) : null}
                </AnimatePresence>
              </div>

              <AnimatePresence initial={false} mode="wait">
                {error ? (
                  <motion.div
                    key={error.message}
                    id="login-error"
                    role="alert"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15 }}
                    className={cn(
                      'flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] leading-snug',
                      error.status === 429
                        ? 'border-[color-mix(in_oklab,var(--warning)_35%,transparent)] bg-[color-mix(in_oklab,var(--warning)_10%,transparent)] text-[color-mix(in_oklab,var(--warning)_80%,var(--fg))]'
                        : 'border-[color-mix(in_oklab,var(--danger)_35%,transparent)] bg-[color-mix(in_oklab,var(--danger)_10%,transparent)] text-[color-mix(in_oklab,var(--danger)_75%,var(--fg))]',
                    )}
                  >
                    <ErrorIcon size={16} className="mt-px shrink-0" aria-hidden="true" />
                    <span>{error.message}</span>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <Button type="submit" variant="primary" size="lg" loading={submitting} iconRight={ArrowRight} className="mt-1 w-full">
                {submitting ? 'Entrando…' : 'Entrar'}
              </Button>
            </form>

            {returning ? (
              <p className="mt-5 text-center text-[13px] text-muted">
                ¿No sos <span className="font-medium text-fg">{lastUsername}</span>?{' '}
                <button
                  type="button"
                  onClick={switchUser}
                  className="rounded font-medium text-brand underline-offset-4 hover:underline"
                >
                  Entrá con otro usuario
                </button>
              </p>
            ) : null}
          </motion.div>

          <p className="mt-6 flex items-start justify-center gap-2 px-4 text-center text-xs leading-relaxed text-subtle">
            <Lock size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Pizarra privada del equipo Walden · Sebigus. ¿Te olvidaste la contraseña? Pedile una nueva a quien administra la
              pizarra.
            </span>
          </p>
        </div>
      </main>
    </div>
  )
}
