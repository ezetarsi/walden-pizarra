import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Flag,
  Gavel,
  Hand,
  Layers,
  Lightbulb,
  MessageSquareQuote,
  ShieldAlert,
  Star,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import { daysBetween, progressOf, type PlanAsk, type PlanDoc, type PlanItem, type PlanLogEntry, type PlanPhase } from '@shared/plan'
import type { PublicUser } from '@shared/types'
import { ACCENT_HEX } from '@/lib/accents'
import { cn } from '@/lib/cn'
import { currentPhase, fmtDay, rangeLabel, relDays, RISK_LABEL, sortAsks, STATUS_LABEL } from './model'
import { LaneDot, ProgressBar, SectionHeader, StatusChip, WhoAvatars, whoName } from './parts'

const EASE: [number, number, number, number] = [0.2, 0.8, 0.2, 1]

/** Aparece suave al entrar en pantalla (una sola vez). */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -60px 0px' }}
      transition={{ duration: 0.5, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  )
}

type ItemLookup = Map<string, PlanItem>

function useLaneColors(plan: PlanDoc) {
  return useMemo(() => new Map(plan.lanes.map((l) => [l.id, ACCENT_HEX[l.accent]])), [plan.lanes])
}

/** Chip de una tarea que abre su detalle. */
function ItemChip({ item, color, onOpen }: { item: PlanItem; color: string; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(item.id)}
      className="pl-item-chip"
      data-status={item.status}
      style={{ '--a': color } as CSSProperties}
      title={`${item.title} · ${STATUS_LABEL[item.status]}`}
    >
      {item.status === 'hecho' ? <Check size={12} className="shrink-0 text-success" strokeWidth={2.6} aria-hidden="true" /> : <span className="pl-item-chip-dot" aria-hidden="true" />}
      <span className="truncate">{item.title}</span>
    </button>
  )
}

// ───────────────────────────── Lo que necesitamos de ustedes ─────────────────────────────

export function AsksSection({
  plan,
  items,
  today,
  users,
  onOpenItem,
}: {
  plan: PlanDoc
  items: ItemLookup
  today: string
  users: PublicUser[]
  onOpenItem: (id: string) => void
}) {
  const { pending, done } = sortAsks(plan.asks)
  const colors = useLaneColors(plan)
  const [showDone, setShowDone] = useState(false)
  if (!plan.asks.length) return null
  return (
    <section id="pedidos" aria-labelledby="asks-title" className="pl-section">
      <SectionHeader
        id="asks-title"
        eyebrow="Pedidos"
        icon={Hand}
        title="Lo que necesitamos de ustedes"
        count={pending.length || undefined}
        description={
          pending.length
            ? 'Sin esto no podemos avanzar con datos reales. Cuanto antes lo tengamos, más margen para el arranque.'
            : '¡Nada pendiente! Tenemos todo lo que necesitamos por ahora.'
        }
      />
      {pending.length ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {pending.map((a, idx) => (
            <li key={a.id}>
              <Reveal delay={Math.min(idx, 6) * 0.04} className="h-full">
                <AskCard ask={a} items={items} colors={colors} today={today} users={users} onOpenItem={onOpenItem} />
              </Reveal>
            </li>
          ))}
        </ul>
      ) : null}
      {done.length ? (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            aria-expanded={showDone}
            className="inline-flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <CheckCircle2 size={16} className="text-success" aria-hidden="true" />
            Ya resueltos ({done.length})
            <ChevronDown size={15} className={cn('transition-transform', showDone && 'rotate-180')} aria-hidden="true" />
          </button>
          <AnimatePresence initial={false}>
            {showDone ? (
              <motion.ul
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: EASE }}
                className="overflow-hidden"
              >
                {done.map((a) => (
                  <li key={a.id} className="mt-2 flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--success)_16%,transparent)] text-success">
                      <Check size={14} strokeWidth={2.6} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 text-muted line-through decoration-[var(--line-strong)]">{a.title}</span>
                    <span className="hidden shrink-0 text-xs text-subtle sm:inline">{whoName(a.who)}</span>
                  </li>
                ))}
              </motion.ul>
            ) : null}
          </AnimatePresence>
        </div>
      ) : null}
    </section>
  )
}

function AskCard({
  ask,
  items,
  colors,
  today,
  users,
  onOpenItem,
}: {
  ask: PlanAsk
  items: ItemLookup
  colors: Map<string, string>
  today: string
  users: PublicUser[]
  onOpenItem: (id: string) => void
}) {
  const days = ask.due ? daysBetween(today, ask.due) : null
  const overdue = days !== null && days < 0
  const soon = days !== null && days >= 0 && days <= 3
  const blocked = ask.blocks.map((id) => items.get(id)).filter((x): x is PlanItem => !!x)
  return (
    <article
      className={cn(
        'pl-card flex h-full flex-col rounded-2xl p-5',
        overdue && 'border-[color-mix(in_oklab,var(--warning)_50%,var(--line))] shadow-[0_18px_40px_-28px_var(--warning)]',
      )}
    >
      <div className="flex items-start gap-3.5">
        <WhoAvatars who={ask.who} users={users} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="text-xs font-semibold text-muted">{whoName(ask.who)}</p>
            {days !== null ? (
              <span
                className={cn(
                  'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11.5px] font-semibold',
                  overdue
                    ? 'bg-[color-mix(in_oklab,var(--warning)_16%,transparent)] text-warning-fg'
                    : soon
                      ? 'bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-brand'
                      : 'bg-surface-2 text-muted',
                )}
                title={ask.due ? `Para el ${fmtDay(ask.due)}` : undefined}
              >
                {overdue ? <AlertTriangle size={12} aria-hidden="true" /> : <Clock size={12} aria-hidden="true" />}
                {overdue ? `Venció ${relDays(days)}` : days === 0 ? 'Vence hoy' : days === 1 ? 'Vence mañana' : `Vence en ${days} días`}
              </span>
            ) : null}
          </div>
          <h3 className="mt-1 text-[15px] font-semibold leading-snug text-fg">{ask.title}</h3>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted">{ask.detail}</p>
      {ask.due ? <p className="mt-2 text-xs text-subtle">Para el {fmtDay(ask.due)}</p> : null}
      {blocked.length ? (
        <div className="mt-auto pt-4">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">Destraba</p>
          <div className="flex flex-wrap gap-1.5">
            {blocked.map((i) => (
              <ItemChip key={i.id} item={i} color={colors.get(i.lane) ?? 'var(--brand)'} onOpen={onOpenItem} />
            ))}
          </div>
        </div>
      ) : null}
    </article>
  )
}

// ───────────────────────────── Fases ─────────────────────────────

export function PhasesSection({ plan, today, onOpenItem }: { plan: PlanDoc; today: string; onOpenItem: (id: string) => void }) {
  const cur = currentPhase(plan, today)
  const [open, setOpen] = useState<Set<string>>(() => new Set(cur ? [cur.id] : []))
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const colors = useLaneColors(plan)
  return (
    <section id="fases" aria-labelledby="phases-title" className="pl-section">
      <SectionHeader
        id="phases-title"
        eyebrow="Fases"
        icon={Layers}
        title="El camino, por etapas"
        description="Cada fase deja algo funcionando. Tocá una para ver sus tareas."
      />
      <ol className="space-y-3">
        {plan.phases.map((p, idx) => (
          <li key={p.id}>
            <Reveal delay={Math.min(idx, 6) * 0.04}>
              <PhaseCard
                phase={p}
                items={plan.items.filter((i) => i.phase === p.id)}
                current={cur?.id === p.id}
                past={p.end < today}
                open={open.has(p.id)}
                onToggle={() => toggle(p.id)}
                today={today}
                colors={colors}
                onOpenItem={onOpenItem}
                isLaunch={p.end <= plan.goal.date}
              />
            </Reveal>
          </li>
        ))}
      </ol>
    </section>
  )
}

function PhaseCard({
  phase,
  items,
  current,
  past,
  open,
  onToggle,
  today,
  colors,
  onOpenItem,
  isLaunch,
}: {
  phase: PlanPhase
  items: PlanItem[]
  current: boolean
  past: boolean
  open: boolean
  onToggle: () => void
  today: string
  colors: Map<string, string>
  onOpenItem: (id: string) => void
  isLaunch: boolean
}) {
  const c = ACCENT_HEX[phase.accent]
  const pct = progressOf(items)
  const doneCount = items.filter((i) => i.status === 'hecho').length
  const refYear = today.slice(0, 4)
  const bodyId = `phase-body-${phase.id}`
  return (
    <article
      className={cn('pl-card overflow-hidden rounded-2xl transition-shadow', current && 'ring-1')}
      style={current ? ({ borderColor: `color-mix(in oklab, ${c} 55%, transparent)`, '--tw-ring-color': `color-mix(in oklab, ${c} 30%, transparent)`, boxShadow: `0 24px 60px -34px ${c}` } as CSSProperties) : undefined}
    >
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={bodyId} className="flex w-full flex-col gap-3 p-5 text-left sm:flex-row sm:items-center sm:gap-5">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <span
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[13px] font-bold"
            style={{ background: `color-mix(in oklab, ${c} 18%, transparent)`, color: `color-mix(in oklab, ${c} 75%, var(--fg))` }}
            aria-hidden="true"
          >
            {pct === 100 ? <Check size={18} strokeWidth={2.6} /> : phase.short.replace(/^Fase\s*/i, '')}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-fg">
                {phase.short} · {phase.name}
              </h3>
              {current ? (
                <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: c }}>
                  Ahora
                </span>
              ) : past && pct === 100 ? (
                <span className="rounded-full bg-[color-mix(in_oklab,var(--success)_16%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-success">Terminada</span>
              ) : null}
              {isLaunch ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
                  <Star size={10} fill="currentColor" strokeWidth={0} aria-hidden="true" />
                  Para el arranque
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[13px] text-subtle">{rangeLabel(phase.start, phase.end, refYear)}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 sm:w-64">
          <ProgressBar value={pct} color={c} label={`Avance de ${phase.short}`} className="flex-1" />
          <span className="w-10 text-right text-sm font-semibold tabular-nums text-fg">{pct}%</span>
          <ChevronDown size={18} className={cn('shrink-0 text-subtle transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </div>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={bodyId}
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            className="overflow-hidden"
          >
            <div className="border-t border-line px-5 pb-5 pt-4">
              <p className="max-w-3xl text-sm leading-relaxed text-muted">
                <span className="font-semibold text-fg">Objetivo: </span>
                {phase.objective}
              </p>
              <p className="mt-3 text-xs text-subtle">
                {doneCount} de {items.length} {items.length === 1 ? 'tarea lista' : 'tareas listas'}
              </p>
              <ul className="mt-2 grid grid-cols-1 gap-1.5 md:grid-cols-2">
                {items.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => onOpenItem(i.id)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-surface-2"
                    >
                      <span
                        className={cn(
                          'grid h-5 w-5 shrink-0 place-items-center rounded-md border',
                          i.status === 'hecho' ? 'border-transparent bg-success text-white' : 'border-line-strong',
                        )}
                        aria-hidden="true"
                      >
                        {i.status === 'hecho' ? <Check size={13} strokeWidth={3} /> : null}
                      </span>
                      <LaneDot color={colors.get(i.lane) ?? c} className="h-2 w-2" />
                      <span className={cn('min-w-0 flex-1 truncate text-sm', i.status === 'hecho' ? 'text-muted' : 'text-fg')}>{i.title}</span>
                      {i.status !== 'pendiente' ? <StatusChip status={i.status} progress={i.progress} size="xs" /> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </article>
  )
}

// ───────────────────────────── Dolores → plan ─────────────────────────────

export function PainsSection({ plan, items, onOpenItem }: { plan: PlanDoc; items: ItemLookup; onOpenItem: (id: string) => void }) {
  const colors = useLaneColors(plan)
  if (!plan.pains.length && !plan.facts.length) return null
  return (
    <section id="por-que" aria-labelledby="pains-title" className="pl-section">
      <SectionHeader
        id="pains-title"
        eyebrow="Por qué"
        icon={MessageSquareQuote}
        title="De sus respuestas al plan"
        description="Lo que nos contaron en la pizarra y qué parte del plan lo resuelve."
      />
      {plan.pains.length ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plan.pains.map((p, idx) => {
            const solved = p.solvedBy.map((id) => items.get(id)).filter((x): x is PlanItem => !!x)
            return (
              <li key={`${idx}-${p.title}`}>
                <Reveal delay={Math.min(idx, 6) * 0.04} className="h-full">
                  <article className="pl-card flex h-full flex-col rounded-2xl p-5">
                    <h3 className="text-[15px] font-semibold leading-snug text-fg">{p.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted">{p.detail}</p>
                    {p.source ? <p className="mt-2 text-xs italic text-subtle">— {p.source}</p> : null}
                    {solved.length ? (
                      <div className="mt-auto pt-4">
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">Lo resuelve</p>
                        <div className="flex flex-wrap gap-1.5">
                          {solved.map((i) => (
                            <ItemChip key={i.id} item={i} color={colors.get(i.lane) ?? 'var(--brand)'} onOpen={onOpenItem} />
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </article>
                </Reveal>
              </li>
            )
          })}
        </ul>
      ) : null}

      {plan.facts.length ? (
        <Reveal className="mt-10">
          <h3 className="mb-4 inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-fg">
            <BookOpen size={18} className="text-brand" aria-hidden="true" />
            Lo que sabemos de la operación
          </h3>
          <dl className="grid grid-cols-1 overflow-hidden rounded-2xl border border-line bg-surface-solid sm:grid-cols-2 lg:grid-cols-3">
            {plan.facts.map((f, idx) => (
              <div key={`${idx}-${f.label}`} className="p-4 shadow-[1px_1px_0_0_var(--line)]">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">{f.label}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-fg">{f.value}</dd>
              </div>
            ))}
          </dl>
        </Reveal>
      ) : null}
    </section>
  )
}

// ───────────────────────────── Decisiones y riesgos ─────────────────────────────

const RISK_COLOR = { alto: 'var(--danger)', medio: 'var(--warning)', bajo: 'var(--success)' } as const

export function DecisionsRisksSection({ plan, today }: { plan: PlanDoc; today: string }) {
  if (!plan.decisions.length && !plan.risks.length) return null
  const refYear = today.slice(0, 4)
  const decisions = [...plan.decisions].sort((a, b) => b.date.localeCompare(a.date))
  const order = { alto: 0, medio: 1, bajo: 2 }
  const risks = [...plan.risks].sort((a, b) => order[a.level] - order[b.level])
  return (
    <section id="decisiones" aria-labelledby="decisions-title" className="pl-section">
      <SectionHeader
        id="decisions-title"
        eyebrow="Decisiones y riesgos"
        icon={Gavel}
        title="Lo que definimos y lo que cuidamos"
        description="Las propuestas «a confirmar» esperan el visto bueno de ustedes."
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Reveal>
          <h3 className="mb-3 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.1em] text-muted">
            <Lightbulb size={15} aria-hidden="true" />
            Decisiones
          </h3>
          <ul className="space-y-3">
            {decisions.map((d, idx) => (
              <li key={`${idx}-${d.date}-${d.title}`} className="pl-card rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-2">
                  {d.state === 'tomada' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--success)_15%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-success">
                      <Check size={11} strokeWidth={3} aria-hidden="true" />
                      Tomada
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[color-mix(in_oklab,var(--brand)_55%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-brand">
                      Propuesta · a confirmar
                    </span>
                  )}
                  <span className="text-xs text-subtle">{fmtDay(d.date, { refYear })}</span>
                </div>
                <h4 className="mt-2 text-[15px] font-semibold leading-snug text-fg">{d.title}</h4>
                <p className="mt-1 text-sm leading-relaxed text-muted">{d.detail}</p>
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={0.06}>
          <h3 className="mb-3 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.1em] text-muted">
            <ShieldAlert size={15} aria-hidden="true" />
            Riesgos
          </h3>
          <ul className="space-y-3">
            {risks.map((r, idx) => (
              <li key={`${idx}-${r.title}`} className="pl-card rounded-2xl p-4" style={{ borderLeft: `3px solid ${RISK_COLOR[r.level]}` }}>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    style={{ background: `color-mix(in oklab, ${RISK_COLOR[r.level]} 15%, transparent)`, color: `color-mix(in oklab, ${RISK_COLOR[r.level]} 75%, var(--fg))` }}
                  >
                    Riesgo {RISK_LABEL[r.level].toLowerCase()}
                  </span>
                </div>
                <h4 className="mt-2 text-[15px] font-semibold leading-snug text-fg">{r.title}</h4>
                <p className="mt-1 text-sm leading-relaxed text-muted">{r.detail}</p>
                <p className="mt-2.5 rounded-xl bg-surface-2 px-3 py-2 text-sm leading-relaxed text-fg">
                  <span className="font-semibold">Cómo lo cuidamos: </span>
                  {r.mitigation}
                </p>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  )
}

// ───────────────────────────── Bitácora ─────────────────────────────

const LOG_KIND: Record<PlanLogEntry['kind'], { icon: LucideIcon; color: string; label: string }> = {
  avance: { icon: TrendingUp, color: 'var(--brand)', label: 'Avance' },
  hito: { icon: Flag, color: 'var(--success)', label: 'Hito' },
  decision: { icon: Gavel, color: 'var(--info)', label: 'Decisión' },
  aviso: { icon: AlertTriangle, color: 'var(--warning)', label: 'Aviso' },
}

export function LogSection({ plan, today }: { plan: PlanDoc; today: string }) {
  const [all, setAll] = useState(false)
  if (!plan.log.length) return null
  const refYear = today.slice(0, 4)
  const entries = plan.log.map((e, i) => ({ e, i })).sort((a, b) => b.e.date.localeCompare(a.e.date) || b.i - a.i)
  const LIMIT = 8
  const shown = all ? entries : entries.slice(0, LIMIT)
  return (
    <section id="bitacora" aria-labelledby="log-title" className="pl-section">
      <SectionHeader id="log-title" eyebrow="Bitácora" icon={BookOpen} title="Lo que fue pasando" description="Lo último, arriba." />
      <ol className="relative">
        <span aria-hidden="true" className="pl-log-line absolute bottom-2 left-[17px] top-2 w-px" />
        {shown.map(({ e, i }, idx) => {
          const k = LOG_KIND[e.kind]
          const Icon = k.icon
          return (
            <li key={`${e.date}-${i}`} className="relative flex gap-4 pb-6 last:pb-0">
              <Reveal delay={Math.min(idx, 6) * 0.04} className="flex w-full gap-4">
                <span className="pl-log-icon relative z-[1] grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ '--k': k.color } as CSSProperties}>
                  <Icon size={16} aria-label={k.label} />
                </span>
                <div className="min-w-0 pt-1.5">
                  <p className="text-xs font-medium text-subtle">
                    {fmtDay(e.date, { refYear })} · {relDays(daysBetween(today, e.date))}
                  </p>
                  <h3 className="mt-0.5 text-[15px] font-semibold leading-snug text-fg">{e.title}</h3>
                  {e.body ? <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">{e.body}</p> : null}
                </div>
              </Reveal>
            </li>
          )
        })}
      </ol>
      {entries.length > LIMIT ? (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-fg"
        >
          <ChevronDown size={15} className={cn('transition-transform', all && 'rotate-180')} aria-hidden="true" />
          {all ? 'Ver menos' : `Ver todo (${entries.length})`}
        </button>
      ) : null}
    </section>
  )
}
