/**
 * /plan — Plan de implementación (solo lectura). Lo que Brian y Valentin abren cada semana
 * para ver el avance: contador al arranque, pedidos, timeline, fases, por qué, decisiones,
 * riesgos y bitácora. El contenido sale de GET /api/plan (plan/plan.json subido con el script).
 *
 * Se carga lazy (App.tsx): zod y el timeline no viajan con el login ni el dashboard.
 */
import { useCallback, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { CalendarClock, CloudOff, RotateCw, WifiOff } from 'lucide-react'
import type { PlanItem } from '@shared/plan'
import { useAuth } from '@/lib/auth'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { Button, Tooltip } from '@/ui'
import { AppHeader } from '@/components/AppHeader'
import { PlanHero } from './plan/Hero'
import { ItemSheet } from './plan/ItemSheet'
import { AsksSection, DecisionsRisksSection, LogSection, PainsSection, PhasesSection } from './plan/Sections'
import { TimelineSection } from './plan/Timeline'
import { usePlan, useTodayAR } from './plan/usePlan'
import './plan/plan.css'

const JUMPS = [
  { href: '#pedidos', label: 'Pedidos' },
  { href: '#timeline', label: 'Timeline' },
  { href: '#fases', label: 'Fases' },
  { href: '#por-que', label: 'Por qué' },
  { href: '#decisiones', label: 'Decisiones y riesgos' },
  { href: '#bitacora', label: 'Bitácora' },
]

export default function PlanPage() {
  const { users } = useAuth()
  const { status, plan, invalid, error, stale, reload } = usePlan()
  const { today, now } = useTodayAR()
  const [openId, setOpenId] = useState<string | null>(null)

  useDocumentTitle('Plan de implementación')

  const items = useMemo(() => new Map<string, PlanItem>((plan?.items ?? []).map((i) => [i.id, i])), [plan])
  const openItem = useCallback((id: string) => setOpenId(id), [])
  const openedItem = openId ? (items.get(openId) ?? null) : null

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg">
      <div aria-hidden="true" className="bg-aurora pointer-events-none absolute inset-x-0 top-0 h-[640px] [mask-image:linear-gradient(to_bottom,black_40%,transparent)]" />
      <div
        aria-hidden="true"
        className="bg-dots pointer-events-none absolute inset-x-0 top-0 h-[640px] opacity-70 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]"
      />

      <AppHeader />

      <main className="relative mx-auto max-w-7xl px-4 pb-24 pt-10 sm:px-6 sm:pt-14 lg:px-8">
        {stale ? (
          <div className="mb-6 flex justify-center">
            <Tooltip content={error ?? 'Sin conexión'}>
              <button
                type="button"
                onClick={() => void reload()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--warning)_35%,transparent)] bg-[color-mix(in_oklab,var(--warning)_10%,transparent)] px-3 py-1 text-xs font-medium text-warning-fg"
              >
                <WifiOff size={12} aria-hidden="true" />
                Sin conexión · mostrando lo último que cargamos · reintentar
              </button>
            </Tooltip>
          </div>
        ) : null}

        {status === 'loading' ? (
          <LoadingState />
        ) : status === 'error' ? (
          <ErrorState message={error} onRetry={() => void reload()} />
        ) : !plan ? (
          <EmptyState invalid={invalid} />
        ) : (
          <>
            <PlanHero plan={plan} today={today} now={now} onOpenItem={openItem} />

            <nav aria-label="Secciones del plan" className="-mx-4 mt-10 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <ul className="flex w-max items-center gap-1.5">
                {JUMPS.map((j) => (
                  <li key={j.href}>
                    <a
                      href={j.href}
                      className="inline-flex h-8 items-center whitespace-nowrap rounded-full border border-line bg-surface px-3 text-[13px] font-medium text-muted backdrop-blur transition-colors hover:border-line-strong hover:text-fg"
                    >
                      {j.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="mt-12 space-y-16 sm:mt-14 sm:space-y-20">
              <AsksSection plan={plan} items={items} today={today} users={users} onOpenItem={openItem} />
              <TimelineSection plan={plan} today={today} onOpenItem={openItem} />
              <PhasesSection plan={plan} today={today} onOpenItem={openItem} />
              <PainsSection plan={plan} items={items} onOpenItem={openItem} />
              <DecisionsRisksSection plan={plan} today={today} />
              <LogSection plan={plan} today={today} />
            </div>

            <ItemSheet plan={plan} item={openedItem} today={today} users={users} onClose={() => setOpenId(null)} />
          </>
        )}
      </main>

      <footer className="relative border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-subtle sm:flex-row sm:px-6 lg:px-8">
          <span>Walden · Plan de implementación — un proyecto de Sebigus para Walden</span>
          <span>Se actualiza a medida que avanzamos.</span>
        </div>
      </footer>
    </div>
  )
}

function LoadingState() {
  return (
    <div aria-busy="true" aria-label="Cargando el plan">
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

function EmptyState({ invalid }: { invalid: boolean }) {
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
          <CalendarClock size={26} aria-hidden="true" />
        </span>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-fg">Todavía no cargamos el plan</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {invalid
            ? 'Estamos acomodando la última versión del plan. En un ratito vuelve a aparecer acá.'
            : 'Estamos terminando de armarlo. Apenas esté listo lo vas a ver acá, con el timeline y lo que necesitamos de ustedes.'}
        </p>
        <p className="mt-4 text-xs text-subtle">Esta página se actualiza sola.</p>
      </div>
    </motion.div>
  )
}

function ErrorState({ message, onRetry }: { message: string | null; onRetry: () => void }) {
  return (
    <div role="alert" className="glass mx-auto flex max-w-2xl flex-col items-center rounded-3xl px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--danger)_14%,transparent)] text-danger">
        <CloudOff size={22} aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-lg font-semibold text-fg">No pudimos cargar el plan</h1>
      <p className="mt-1 max-w-sm text-sm text-muted">{message ?? 'Revisá tu conexión y probá de nuevo.'}</p>
      <Button variant="secondary" icon={RotateCw} className="mt-5" onClick={onRetry}>
        Reintentar
      </Button>
      <p className="mt-3 text-xs text-subtle">Igual lo reintentamos solos cada minuto.</p>
    </div>
  )
}
