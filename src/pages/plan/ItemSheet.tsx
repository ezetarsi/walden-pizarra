import * as D from '@radix-ui/react-dialog'
import { CalendarDays, Hand, Layers, Quote, Star, Target, Users, X, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { daysBetween, type PlanAsk, type PlanDoc, type PlanItem } from '@shared/plan'
import type { PublicUser } from '@shared/types'
import { ACCENT_HEX } from '@/lib/accents'
import { OWNER_LABEL, PRIORITY_LABEL, rangeLabel, relDays } from './model'
import { LaneDot, ProgressBar, StatusChip, WhoAvatars, whoName } from './parts'

/** Detalle de una tarea: hoja lateral (escritorio) o inferior (celular). */
export function ItemSheet({
  plan,
  item,
  today,
  users,
  onClose,
}: {
  plan: PlanDoc
  item: PlanItem | null
  today: string
  users: PublicUser[]
  onClose: () => void
}) {
  return (
    <D.Root open={item !== null} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[900] animate-fade-in bg-black/40 backdrop-blur-[2px]" />
        <D.Content className="pl-sheet focus:outline-none" aria-describedby={undefined}>
          {item ? <SheetBody plan={plan} item={item} today={today} users={users} /> : null}
          <D.Close
            className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-xl text-subtle transition-colors hover:bg-surface-2 hover:text-fg"
            aria-label="Cerrar"
          >
            <X size={18} />
          </D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

function SheetBody({ plan, item, today, users }: { plan: PlanDoc; item: PlanItem; today: string; users: PublicUser[] }) {
  const lane = plan.lanes.find((l) => l.id === item.lane)
  const phase = plan.phases.find((p) => p.id === item.phase)
  const color = lane ? ACCENT_HEX[lane.accent] : 'var(--brand)'
  const refYear = today.slice(0, 4)
  const asks: PlanAsk[] = plan.asks.filter((a) => a.status === 'pendiente' && a.blocks.includes(item.id))
  const pains = plan.pains.filter((p) => p.solvedBy.includes(item.id))
  const startsIn = daysBetween(today, item.start)
  const endsIn = daysBetween(today, item.end)
  const when =
    item.status === 'hecho'
      ? null
      : startsIn > 0
        ? `Empieza ${relDays(startsIn)}`
        : endsIn >= 0
          ? `Termina ${relDays(endsIn)}`
          : `Tenía que terminar ${relDays(endsIn)}`

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-6 pb-8 sm:p-7">
      <div className="mb-2 flex flex-wrap items-center gap-2 pr-10 text-xs font-medium text-muted">
        {phase ? (
          <span className="inline-flex items-center gap-1.5">
            <LaneDot color={ACCENT_HEX[phase.accent]} className="h-2 w-2" />
            {phase.short} · {phase.name}
          </span>
        ) : null}
      </div>
      <D.Title className="pr-10 text-xl font-semibold leading-snug tracking-tight text-fg">{item.title}</D.Title>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <StatusChip status={item.status} progress={item.progress} />
        {item.priority === 'imprescindible' ? (
          <span className="inline-flex h-6 items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--warning)_14%,transparent)] px-2 text-xs font-semibold text-warning-fg">
            <Star size={11} fill="currentColor" strokeWidth={0} aria-hidden="true" />
            Imprescindible para el arranque
          </span>
        ) : (
          <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2 text-xs font-medium text-muted">{PRIORITY_LABEL[item.priority]}</span>
        )}
      </div>

      {item.status === 'en_curso' ? (
        <div className="mt-4">
          <ProgressBar value={item.progress ?? 50} color={color} label={`Avance de ${item.title}`} />
        </div>
      ) : null}

      <dl className="mt-5 grid grid-cols-1 gap-3 rounded-2xl border border-line bg-surface-2/60 p-4 text-sm">
        <Info icon={CalendarDays} label="Cuándo">
          <span className="text-fg">{rangeLabel(item.start, item.end, refYear)}</span>
          {when ? <span className="block text-xs text-subtle">{when}</span> : null}
        </Info>
        {lane ? (
          <Info icon={Layers} label="Frente">
            <span className="inline-flex items-center gap-2 text-fg">
              <LaneDot color={color} className="h-2 w-2" />
              {lane.label}
            </span>
          </Info>
        ) : null}
        <Info icon={Users} label="Lo empuja">
          <span className="text-fg">{OWNER_LABEL[item.owner]}</span>
          <span className="block text-xs text-subtle">
            {item.owner === 'sebigus' ? 'Desarrollo (Ezequiel)' : item.owner === 'walden' ? 'El equipo de Walden' : 'Sebigus y Walden, juntos'}
          </span>
        </Info>
      </dl>

      <p className="mt-5 text-[15px] leading-relaxed text-fg">{item.detail}</p>

      {item.why ? (
        <figure className="pl-quote mt-5 rounded-r-2xl px-4 py-3.5">
          <Quote size={16} className="mb-1.5 text-brand" aria-hidden="true" />
          <blockquote className="text-[14px] italic leading-relaxed text-fg">{item.why}</blockquote>
          <figcaption className="mt-2 text-xs font-medium text-subtle">Por qué lo hacemos</figcaption>
        </figure>
      ) : null}

      {asks.length ? (
        <section className="mt-6" aria-labelledby="sheet-asks">
          <h3 id="sheet-asks" className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-fg">
            <Hand size={15} className="text-warning" aria-hidden="true" />
            Necesitamos de ustedes
          </h3>
          <ul className="space-y-2">
            {asks.map((a) => {
              const overdue = a.due ? daysBetween(today, a.due) < 0 : false
              return (
                <li key={a.id} className="flex items-start gap-3 rounded-xl border border-[color-mix(in_oklab,var(--warning)_30%,var(--line))] bg-[color-mix(in_oklab,var(--warning)_7%,transparent)] p-3">
                  <WhoAvatars who={a.who} users={users} size="sm" />
                  <div className="min-w-0 text-sm">
                    <p className="font-medium text-fg">{a.title}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {whoName(a.who)}
                      {a.due ? (
                        <span className={overdue ? 'font-semibold text-warning-fg' : undefined}>
                          {' '}
                          · {overdue ? `venció ${relDays(daysBetween(today, a.due))}` : `vence ${relDays(daysBetween(today, a.due))}`}
                        </span>
                      ) : null}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {pains.length ? (
        <section className="mt-6" aria-labelledby="sheet-pains">
          <h3 id="sheet-pains" className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-fg">
            <Target size={15} className="text-brand" aria-hidden="true" />
            Resuelve
          </h3>
          <ul className="space-y-1.5">
            {pains.map((p) => (
              <li key={p.title} className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-fg">
                {p.title}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function Info({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-3 text-subtle">
        <Icon size={14} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">{label}</dt>
        <dd className="mt-0.5">{children}</dd>
      </div>
    </div>
  )
}
