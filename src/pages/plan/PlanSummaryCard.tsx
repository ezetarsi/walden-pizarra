/**
 * Tarjeta compacta del plan para el dashboard (se carga lazy junto con el resto del plan).
 * Dos mitades: el desarrollo (Día N · Semana N · % construido → /plan/desarrollo) y la
 * implementación (contador al arranque, próximo hito y pedidos → /plan/implementacion).
 */
import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, Flag, Hammer, Hand, Rocket } from 'lucide-react'
import { Link } from 'wouter'
import { devDayNumber, devProgress, sprintName, type DevDoc } from '@shared/dev'
import { daysBetween, progressOf, type PlanDoc } from '@shared/plan'
import { cn } from '@/lib/cn'
import { launchFeatures, sprintFocus } from './devModel'
import { countdownText, countdownTo, fmtDay, launchItems, nextMilestone, relDays } from './model'
import { ProgressRing } from './parts'
import { useDev, usePlan, useTodayAR } from './usePlan'
import './plan.css'

export default function PlanSummaryCard() {
  const { plan, status: planStatus } = usePlan()
  const { dev, status: devStatus } = useDev()
  const { today } = useTodayAR()
  if (planStatus === 'loading' && devStatus === 'loading') return <div className="wp-skeleton h-[112px] rounded-3xl" aria-hidden="true" />
  if (!plan && !dev) return null
  const both = !!plan && !!dev

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
      className="pl-card relative overflow-hidden rounded-3xl"
    >
      <div aria-hidden="true" className="bg-aurora pointer-events-none absolute inset-0 opacity-50" />
      <div className={cn('relative grid grid-cols-1', both && 'md:grid-cols-2')}>
        {dev ? <DevHalf dev={dev} today={today} /> : null}
        {plan ? <ImplHalf plan={plan} today={today} divided={both} /> : null}
      </div>
    </motion.div>
  )
}

function Half({ href, label, ring, children, aside, divided }: { href: string; label: string; ring: ReactNode; children: ReactNode; aside?: ReactNode; divided?: boolean }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className={cn(
        'group relative flex flex-col gap-4 p-5 transition-colors hover:bg-[color-mix(in_oklab,var(--brand)_5%,transparent)] sm:flex-row sm:items-center sm:gap-5 sm:p-6',
        divided && 'border-t border-line md:border-l md:border-t-0',
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        {ring}
        <div className="min-w-0">{children}</div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 sm:flex-col sm:items-end">
        {aside}
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-1.5 text-sm font-medium text-fg transition-colors group-hover:bg-surface-3">
          Ver
          <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  )
}

function DevHalf({ dev, today }: { dev: DevDoc; today: string }) {
  const n = devDayNumber(dev, today)
  const sprint = sprintFocus(dev, today).sprint
  const pct = devProgress(launchFeatures(dev))
  const headline = n >= 1 ? `Día ${n}${sprint ? ` · ${sprintName(sprint)}` : ''}` : `Arrancamos ${relDays(daysBetween(today, dev.start))}`
  return (
    <Half
      href="/plan/desarrollo"
      label={`Desarrollo: ${headline}. ${pct}% construido para el arranque. Ver el día a día`}
      ring={
        <ProgressRing value={pct} label="Construido para el arranque" size={68} stroke={8}>
          <span className="text-sm font-semibold tabular-nums text-fg">{pct}%</span>
        </ProgressRing>
      }
    >
      <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">
        <Hammer size={12} aria-hidden="true" />
        Desarrollo · día a día
      </p>
      <p className="mt-1 text-lg font-semibold leading-snug tracking-tight text-fg sm:text-xl">{headline}</p>
      <p className="truncate text-sm text-muted">
        {pct}% construido{sprint ? ` · ${sprint.title}` : ''}
      </p>
    </Half>
  )
}

function ImplHalf({ plan, today, divided }: { plan: PlanDoc; today: string; divided: boolean }) {
  const refYear = today.slice(0, 4)
  const cd = countdownTo(plan.goal.date, today)
  const pct = progressOf(launchItems(plan))
  const next = nextMilestone(plan)
  const pendingAsks = plan.asks.filter((a) => a.status === 'pendiente')
  const overdue = pendingAsks.filter((a) => a.due && daysBetween(today, a.due) < 0).length
  return (
    <Half
      href="/plan/implementacion"
      divided={divided}
      label={`Implementación: ${countdownText(cd)}. Avance ${pct}%. Ver el plan`}
      ring={
        <ProgressRing value={pct} label="Avance hacia el arranque" size={68} stroke={8}>
          <span className="text-sm font-semibold tabular-nums text-fg">{pct}%</span>
        </ProgressRing>
      }
      aside={
        pendingAsks.length ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted">
            <Hand size={13} className={overdue ? 'text-warning' : 'text-subtle'} aria-hidden="true" />
            {pendingAsks.length} {pendingAsks.length === 1 ? 'pedido' : 'pedidos'}
            {overdue ? <span className="font-medium text-warning-fg">· {overdue} vencido{overdue === 1 ? '' : 's'}</span> : null}
          </span>
        ) : null
      }
    >
      <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">
        <Rocket size={12} aria-hidden="true" />
        Implementación
      </p>
      <p className="mt-1 text-lg font-semibold leading-snug tracking-tight text-fg sm:text-xl">{countdownText(cd)}</p>
      <p className="truncate text-sm text-muted">
        {fmtDay(plan.goal.date, { refYear })}
        {next ? (
          <span className="text-subtle">
            {' '}
            · <Flag size={11} className="inline align-[-1px]" aria-hidden="true" /> {next.title} ({relDays(daysBetween(today, next.date))})
          </span>
        ) : null}
      </p>
    </Half>
  )
}
