/**
 * Tarjeta compacta del plan para el dashboard (se carga lazy junto con el resto del plan).
 * Contador al arranque, avance, próximo hito y pedidos pendientes → /plan.
 */
import { motion } from 'motion/react'
import { ArrowRight, Flag, Hand, Rocket } from 'lucide-react'
import { Link } from 'wouter'
import { daysBetween, progressOf } from '@shared/plan'
import { countdownText, countdownTo, fmtDay, launchItems, nextMilestone, relDays } from './model'
import { ProgressRing } from './parts'
import { usePlan, useTodayAR } from './usePlan'
import './plan.css'

export default function PlanSummaryCard() {
  const { plan, status } = usePlan()
  const { today } = useTodayAR()
  if (status === 'loading') return <div className="wp-skeleton h-[112px] rounded-3xl" aria-hidden="true" />
  if (!plan) return null

  const refYear = today.slice(0, 4)
  const cd = countdownTo(plan.goal.date, today)
  const pct = progressOf(launchItems(plan))
  const next = nextMilestone(plan)
  const pendingAsks = plan.asks.filter((a) => a.status === 'pendiente')
  const overdue = pendingAsks.filter((a) => a.due && daysBetween(today, a.due) < 0).length

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}>
      <Link
        href="/plan"
        className="pl-card pl-card-interactive group relative flex flex-col gap-5 overflow-hidden rounded-3xl p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6"
        aria-label={`Plan de implementación: ${countdownText(cd)}. Avance ${pct}%. Ver el plan`}
      >
        <div aria-hidden="true" className="bg-aurora pointer-events-none absolute inset-0 opacity-50" />
        <div className="relative flex items-center gap-4">
          <ProgressRing value={pct} label="Avance hacia el arranque" size={72} stroke={8}>
            <span className="text-sm font-semibold tabular-nums text-fg">{pct}%</span>
          </ProgressRing>
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">
              <Rocket size={12} aria-hidden="true" />
              Plan de implementación
            </p>
            <p className="mt-1 text-lg font-semibold leading-snug tracking-tight text-fg sm:text-xl">{countdownText(cd)}</p>
            <p className="text-sm text-muted">{fmtDay(plan.goal.date, { refYear })}</p>
          </div>
        </div>

        <div className="relative flex flex-1 flex-wrap items-center gap-x-6 gap-y-3 sm:justify-end">
          {next ? (
            <div className="flex min-w-0 items-start gap-2 text-sm">
              <Flag size={15} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-xs text-subtle">Próximo hito · {relDays(daysBetween(today, next.date))}</span>
                <span className="block truncate font-medium text-fg">{next.title}</span>
              </span>
            </div>
          ) : null}
          {pendingAsks.length ? (
            <div className="flex items-start gap-2 text-sm">
              <Hand size={15} className={overdue ? 'mt-0.5 shrink-0 text-warning' : 'mt-0.5 shrink-0 text-subtle'} aria-hidden="true" />
              <span>
                <span className="block text-xs text-subtle">Necesitamos de ustedes</span>
                <span className="block font-medium text-fg">
                  {pendingAsks.length} {pendingAsks.length === 1 ? 'pedido' : 'pedidos'}
                  {overdue ? <span className="text-warning-fg"> · {overdue} vencido{overdue === 1 ? '' : 's'}</span> : null}
                </span>
              </span>
            </div>
          ) : null}
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-sm font-medium text-fg transition-colors group-hover:bg-surface-3">
            Ver el plan
            <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>
      </Link>
    </motion.div>
  )
}

