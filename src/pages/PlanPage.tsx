/**
 * /plan — Los dos timelines del proyecto (solo lectura), en dos pestañas con la URL:
 *
 * - /plan/desarrollo (y /plan): lo que construimos nosotros, día a día (GET /api/plan/desarrollo).
 * - /plan/implementacion: la puesta en marcha en Walden, lo que siguen Brian y Valentin (GET /api/plan).
 *
 * El detalle abierto también va en la URL (?f=<feature> / ?item=<tarea>), así se puede saltar de un
 * timeline al otro y compartir el link. Se carga lazy (App.tsx): zod y los timelines no viajan con
 * el login ni el dashboard.
 */
import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { CalendarClock, CloudOff, Hammer, Rocket, RotateCw, WifiOff, type LucideIcon } from 'lucide-react'
import { Link, Redirect, useLocation, useRoute, useSearch } from 'wouter'
import { devDayNumber } from '@shared/dev'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/cn'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { Button, Tooltip } from '@/ui'
import { AppHeader } from '@/components/AppHeader'
import { DevView } from './plan/dev/DevView'
import { sprintFocus } from './plan/devModel'
import { ImplView } from './plan/ImplView'
import { countdownTo } from './plan/model'
import { useDev, usePlan, useTodayAR } from './plan/usePlan'
import './plan/plan.css'

type Tab = 'dev' | 'impl'

const TAB_PATH: Record<Tab, string> = { dev: '/plan/desarrollo', impl: '/plan/implementacion' }

export default function PlanPage() {
  const [, params] = useRoute<{ tab: string }>('/plan/:tab')
  const tabParam = params?.tab
  if (tabParam !== undefined && tabParam !== 'desarrollo' && tabParam !== 'implementacion') return <Redirect to="/plan" replace />
  return <PlanTabs tab={tabParam === 'implementacion' ? 'impl' : 'dev'} />
}

function PlanTabs({ tab }: { tab: Tab }) {
  const { users } = useAuth()
  const planState = usePlan()
  const devState = useDev()
  const { plan } = planState
  const { dev } = devState
  const { today, now } = useTodayAR()
  const [location, navigate] = useLocation()
  const search = useSearch()
  const query = new URLSearchParams(search)
  const openFeatureId = tab === 'dev' ? query.get('f') : null
  const openItemId = tab === 'impl' ? query.get('item') : null

  useDocumentTitle(tab === 'dev' ? 'Desarrollo · día a día' : 'Plan de implementación')

  // Al cambiar de pestaña, arriba de todo (el detalle que venga en la URL se abre igual).
  const prevTab = useRef(tab)
  useEffect(() => {
    if (prevTab.current !== tab) {
      prevTab.current = tab
      window.scrollTo({ top: 0 })
    }
  }, [tab])

  const openFeature = useCallback(
    (id: string) => {
      const q = `?f=${encodeURIComponent(id)}`
      if (tab === 'dev') navigate(`${location}${q}`, { replace: true })
      else navigate(`${TAB_PATH.dev}${q}`)
    },
    [tab, location, navigate],
  )
  const openItem = useCallback(
    (id: string) => {
      const q = `?item=${encodeURIComponent(id)}`
      if (tab === 'impl') navigate(`${location}${q}`, { replace: true })
      else navigate(`${TAB_PATH.impl}${q}`)
    },
    [tab, location, navigate],
  )
  const closeSheet = useCallback(() => navigate(location, { replace: true }), [location, navigate])

  const active = tab === 'dev' ? devState : planState
  const doc = tab === 'dev' ? dev : plan

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg">
      <div aria-hidden="true" className="bg-aurora pointer-events-none absolute inset-x-0 top-0 h-[640px] [mask-image:linear-gradient(to_bottom,black_40%,transparent)]" />
      <div
        aria-hidden="true"
        className="bg-dots pointer-events-none absolute inset-x-0 top-0 h-[640px] opacity-70 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]"
      />

      <AppHeader />

      <main className="relative mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 sm:pt-10 lg:px-8">
        <PlanTabBar
          tab={tab}
          devSub={dev ? devSubtitle(dev, today) : 'día a día'}
          implSub={plan ? `arranque ${dayMonth(plan.goal.date)}` : dev ? `arranque ${dayMonth(dev.target.date)}` : 'la puesta en marcha'}
          implHint={plan ? implHint(plan.goal.date, today) : null}
        />

        {active.stale ? (
          <div className="mt-6 flex justify-center">
            <Tooltip content={active.error ?? 'Sin conexión'}>
              <button
                type="button"
                onClick={() => void active.reload()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--warning)_35%,transparent)] bg-[color-mix(in_oklab,var(--warning)_10%,transparent)] px-3 py-1 text-xs font-medium text-warning-fg"
              >
                <WifiOff size={12} aria-hidden="true" />
                Sin conexión · mostrando lo último que cargamos · reintentar
              </button>
            </Tooltip>
          </div>
        ) : null}

        <div className="mt-8 sm:mt-10">
          {active.status === 'loading' ? (
            <LoadingState label={tab === 'dev' ? 'Cargando el timeline de desarrollo' : 'Cargando el plan'} />
          ) : active.status === 'error' ? (
            <ErrorState
              title={tab === 'dev' ? 'No pudimos cargar el timeline de desarrollo' : 'No pudimos cargar el plan'}
              message={active.error}
              onRetry={() => void active.reload()}
            />
          ) : !doc ? (
            <EmptyState tab={tab} invalid={active.invalid} />
          ) : tab === 'dev' && dev ? (
            <DevView
              doc={dev}
              plan={plan}
              today={today}
              now={now}
              openId={openFeatureId}
              onOpenFeature={openFeature}
              onCloseFeature={closeSheet}
              onOpenImplItem={openItem}
            />
          ) : plan ? (
            <ImplView
              plan={plan}
              dev={dev}
              today={today}
              now={now}
              users={users}
              openId={openItemId}
              onOpenItem={openItem}
              onCloseItem={closeSheet}
              onOpenFeature={openFeature}
            />
          ) : null}
        </div>
      </main>

      <footer className="relative border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-subtle sm:flex-row sm:px-6 lg:px-8">
          <span>{tab === 'dev' ? 'Walden · Timeline de desarrollo' : 'Walden · Plan de implementación'} — un proyecto de Sebigus para Walden</span>
          <span>Se actualiza a medida que avanzamos.</span>
        </div>
      </footer>
    </div>
  )
}

/** "9/11" */
function dayMonth(d: string): string {
  return `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`
}

function devSubtitle(dev: Parameters<typeof devDayNumber>[0], today: string): ReactNode {
  const n = devDayNumber(dev, today)
  const s = sprintFocus(dev, today).sprint
  if (n < 1) return 'día a día'
  return (
    <>
      día a día · día {n}
      {s ? <span className="hidden sm:inline"> · semana {s.n}</span> : null}
    </>
  )
}

function implHint(goal: string, today: string): string | null {
  const cd = countdownTo(goal, today)
  if (cd.kind === 'today') return '¡hoy!'
  if (cd.kind === 'before') return cd.days === 1 ? 'falta 1 día' : `faltan ${cd.days} días`
  return null
}

// ───────────────────────────── Pestañas ─────────────────────────────

function PlanTabBar({ tab, devSub, implSub, implHint }: { tab: Tab; devSub: ReactNode; implSub: string; implHint: string | null }) {
  return (
    <nav aria-label="Timelines del proyecto" className="flex justify-center sm:justify-start">
      <ul className="grid w-full grid-cols-2 gap-1 rounded-2xl border border-line bg-surface p-1 backdrop-blur sm:inline-grid sm:w-auto">
        <TabLink href={TAB_PATH.dev} active={tab === 'dev'} icon={Hammer} title="Desarrollo" sub={devSub} />
        <TabLink href={TAB_PATH.impl} active={tab === 'impl'} icon={Rocket} title="Implementación" sub={
            <>
              {implSub}
              {implHint ? <span className="hidden sm:inline"> · {implHint}</span> : null}
            </>
          } />
      </ul>
    </nav>
  )
}

function TabLink({ href, active, icon: Icon, title, sub }: { href: string; active: boolean; icon: LucideIcon; title: string; sub: ReactNode }) {
  return (
    <li className="relative min-w-0">
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative z-10 flex min-w-0 items-center gap-2.5 rounded-xl px-3 py-2 transition-colors sm:min-w-[15rem] sm:px-4',
          active ? 'text-fg' : 'text-muted hover:text-fg',
        )}
      >
        <span
          className={cn(
            'grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors',
            active ? 'bg-gradient-brand text-white shadow-[0_6px_18px_-8px_rgba(139,92,246,0.9)]' : 'bg-surface-2 text-subtle',
          )}
        >
          <Icon size={16} aria-hidden="true" />
        </span>
        <span className="min-w-0 text-left">
          <span className="block truncate text-sm font-semibold leading-tight">{title}</span>
          <span className="block truncate text-xs leading-tight text-subtle">{sub}</span>
        </span>
      </Link>
      {active ? (
        <motion.span
          layoutId="pl-tab-pill"
          aria-hidden="true"
          className="absolute inset-0 rounded-xl bg-surface-solid shadow-sm ring-1 ring-line"
          transition={{ type: 'spring', stiffness: 500, damping: 40 }}
        />
      ) : null}
    </li>
  )
}

// ───────────────────────────── Estados ─────────────────────────────

function LoadingState({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label}>
      <div className="wp-skeleton h-7 w-64 rounded-full" />
      <div className="wp-skeleton mt-6 h-14 w-full max-w-xl rounded-2xl" />
      <div className="wp-skeleton mt-4 h-5 w-full max-w-2xl rounded-lg" />
      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_1fr]">
        <div className="wp-skeleton h-64 rounded-3xl" />
        <div className="wp-skeleton h-64 rounded-3xl" />
      </div>
    </div>
  )
}

function EmptyState({ tab, invalid }: { tab: Tab; invalid: boolean }) {
  const what = tab === 'dev' ? 'el timeline de desarrollo' : 'el plan'
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
      className="glass relative mx-auto max-w-2xl overflow-hidden rounded-3xl px-6 py-16 text-center"
    >
      <div aria-hidden="true" className="bg-dots absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <div className="relative mx-auto flex max-w-md flex-col items-center">
        <span className="bg-gradient-brand grid h-14 w-14 place-items-center rounded-2xl text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,0.8)]">
          {tab === 'dev' ? <Hammer size={26} aria-hidden="true" /> : <CalendarClock size={26} aria-hidden="true" />}
        </span>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-fg">Todavía no cargamos {what}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {invalid
            ? `Estamos acomodando la última versión de ${what}. En un ratito vuelve a aparecer acá.`
            : tab === 'dev'
              ? 'Estamos terminando de armarlo. Apenas esté listo lo vas a ver acá, día por día.'
              : 'Estamos terminando de armarlo. Apenas esté listo lo vas a ver acá, con el timeline y lo que necesitamos de ustedes.'}
        </p>
        <p className="mt-4 text-xs text-subtle">Esta página se actualiza sola.</p>
      </div>
    </motion.div>
  )
}

function ErrorState({ title, message, onRetry }: { title: string; message: string | null; onRetry: () => void }) {
  return (
    <div role="alert" className="glass mx-auto flex max-w-2xl flex-col items-center rounded-3xl px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--danger)_14%,transparent)] text-danger">
        <CloudOff size={22} aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-lg font-semibold text-fg">{title}</h1>
      <p className="mt-1 max-w-sm text-sm text-muted">{message ?? 'Revisá tu conexión y probá de nuevo.'}</p>
      <Button variant="secondary" icon={RotateCw} className="mt-5" onClick={onRetry}>
        Reintentar
      </Button>
      <p className="mt-3 text-xs text-subtle">Igual lo reintentamos solos cada minuto.</p>
    </div>
  )
}
