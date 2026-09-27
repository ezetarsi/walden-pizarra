import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Ban, Check, Flag, Rocket, Snowflake, Star } from 'lucide-react'
import { daysBetween, type PlanDoc, type PlanItem, type PlanMilestone } from '@shared/plan'
import { ACCENT_HEX } from '@/lib/accents'
import { readableOn } from '@/lib/color'
import { Tooltip } from '@/ui'
import { type MeasureText, layoutLanes, layoutMarkers, layoutMonths, layoutWeeks, rangeDays, xOf, type BarLayout, type GanttRange, type MarkerLayout } from './ganttLayout'
import { addDays, fmtDay, fmtMonth, freezeRanges, maxDate, minDate, OWNER_LABEL, rangeLabel, STATUS_LABEL } from './model'
import { LaneDot } from './parts'

const LANE_W = 196
const SUB_H = 34
const BAR_H = 26
const MARK_H = 24

type Props = {
  plan: PlanDoc
  range: GanttRange
  /** true: el rango entra en el ancho disponible (con un mínimo por día); false: escala fija con scroll. */
  fit: boolean
  today: string
  onOpenItem: (id: string) => void
}

/** Timeline por filas (frentes de trabajo) con fases, hitos, congelamiento y la línea de "Hoy". */
export function Gantt({ plan, range, fit, today, onOpenItem }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [cw, setCw] = useState(0)
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    setCw(el.clientWidth)
    const ro = new ResizeObserver(() => setCw(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const days = rangeDays(range)
  const avail = cw ? (cw - LANE_W) / days : 0
  const dayW = Math.floor((fit ? Math.min(28, Math.max(14, avail)) : Math.max(8, avail)) * 100) / 100
  const W = days * dayW
  const measure = useMeasureText()
  const refYear = today.slice(0, 4)

  const lanes = useMemo(() => layoutLanes(plan, range, dayW, measure), [plan, range, dayW, measure])
  const markers = useMemo(() => layoutMarkers(plan, range, dayW, measure), [plan, range, dayW, measure])
  const months = useMemo(() => layoutMonths(range, dayW, fmtMonth), [range, dayW])
  const weeks = useMemo(() => layoutWeeks(range, dayW), [range, dayW])
  const freezes = useMemo(
    () =>
      freezeRanges(plan)
        .map((f) => ({ start: maxDate(f.start, range.start), end: minDate(f.end ?? range.end, range.end) }))
        .filter((f) => f.start <= f.end),
    [plan, range],
  )

  const todayIn = today >= range.start && today <= range.end
  const todayX = xOf(range, today, dayW) + dayW / 2
  const launchIn = plan.goal.date >= range.start && plan.goal.date <= range.end
  const launchX = xOf(range, plan.goal.date, dayW)
  const curMonday = weeks.find((w) => w.date <= today && today <= addDays(w.date, 6))?.date

  // Que "Hoy" quede a la vista (a un cuarto del ancho visible).
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const visible = el.clientWidth - LANE_W
    const target = todayIn ? todayX - visible * 0.25 : 0
    el.scrollLeft = Math.max(0, Math.min(target, el.scrollWidth - el.clientWidth))
  }, [todayIn, todayX, W])

  const phases = plan.phases
    .filter((p) => p.start <= range.end && p.end >= range.start)
    .map((p) => {
      const s = maxDate(p.start, range.start)
      const e = minDate(p.end, range.end)
      return { phase: p, left: xOf(range, s, dayW), width: (daysBetween(s, e) + 1) * dayW }
    })

  const markersH = markers.rows * MARK_H + 10
  const headerTop = 28 // alto de la fila de meses

  return (
    <div ref={scrollRef} className="pl-scroll relative overflow-x-auto overscroll-x-contain" tabIndex={-1}>
      <div className="relative" style={{ width: LANE_W + W, minWidth: '100%' }}>
        {/* Capa de fondo: grilla semanal, meses y congelamiento */}
        <div aria-hidden="true" className="pointer-events-none absolute bottom-0 top-0" style={{ left: LANE_W, width: W }}>
          <div className="pl-weekgrid absolute inset-0" style={{ '--wk': `${dayW * 7}px` } as CSSProperties} />
          {curMonday ? (
            <div className="pl-curweek absolute bottom-0 top-0" style={{ left: xOf(range, curMonday, dayW), width: dayW * 7 }} />
          ) : null}
          {months.slice(1).map((m) => (
            <div key={m.key} className="pl-monthline absolute bottom-0 top-0" style={{ left: m.left }} />
          ))}
          {freezes.map((f) => (
            <div
              key={f.start}
              className="pl-freeze absolute bottom-0"
              style={{ top: headerTop, left: xOf(range, f.start, dayW), width: (daysBetween(f.start, f.end) + 1) * dayW }}
            />
          ))}
        </div>

        {/* Meses */}
        <Row h={28} label={<span className="sr-only">Meses</span>} className="pl-row-head">
          {months.map((m, i) => (
            <div key={m.key} className="absolute top-0 flex h-full items-center overflow-hidden px-2" style={{ left: m.left, width: m.width }}>
              <span className="truncate text-[12px] font-semibold capitalize text-fg">
                {m.width > 110 ? m.label : m.short}
                {i === 0 || m.key.endsWith('-01') ? <span className="ml-1 font-normal text-subtle">{m.year}</span> : null}
              </span>
            </div>
          ))}
        </Row>

        {/* Semanas */}
        <Row h={24} label={<span className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-subtle">Semanas</span>} className="pl-row-head">
          {weeks.map((w) => (
            <div key={w.date} className="absolute top-0 flex h-full items-center" style={{ left: w.left }}>
              <span className={w.date === curMonday ? 'pl-weektick pl-weektick-now' : 'pl-weektick'}>
                {dayW >= 12 ? `lun ${w.day}` : w.day}
              </span>
            </div>
          ))}
        </Row>

        {/* Fases */}
        <Row h={36} label={<RowTitle>Fases</RowTitle>}>
          {phases.map(({ phase, left, width }) => {
            const c = ACCENT_HEX[phase.accent]
            return (
              <Tooltip key={phase.id} content={<span className="max-w-72 whitespace-normal">{phase.objective}</span>}>
                <div
                  tabIndex={0}
                  role="img"
                  className="pl-phase-seg absolute top-1.5 flex h-6 items-center overflow-hidden px-2"
                  style={{ left: left + 1, width: width - 2, '--a': c } as CSSProperties}
                  aria-label={`${phase.short} · ${phase.name}: ${rangeLabel(phase.start, phase.end, refYear)}`}
                >
                  <span className="truncate text-[11.5px] font-semibold">
                    {phase.short} · <span className="font-medium">{phase.name}</span>
                  </span>
                </div>
              </Tooltip>
            )
          })}
        </Row>

        {/* Hitos */}
        <Row h={markersH} label={<RowTitle>Hitos</RowTitle>}>
          {markers.markers.map((m) => (
            <Marker key={m.type === 'milestone' ? m.milestone.id : `freeze-${m.start}`} m={m} refYear={refYear} />
          ))}
        </Row>

        {/* Filas de trabajo */}
        {lanes.map(({ lane, bars, rows }) => {
          const c = ACCENT_HEX[lane.accent]
          return (
            <Row
              key={lane.id}
              h={rows * SUB_H + 8}
              label={
                <span className="flex min-w-0 items-center gap-2">
                  <LaneDot color={c} />
                  <span className="truncate text-[13px] font-medium text-fg">{lane.label}</span>
                </span>
              }
              className="pl-row-lane"
            >
              {bars.map((b) => (
                <Bar key={b.item.id} b={b} color={c} refYear={refYear} onOpen={onOpenItem} />
              ))}
            </Row>
          )
        })}

        {/* Capa de arriba: arranque y "Hoy" */}
        <div aria-hidden="true" className="pointer-events-none absolute bottom-0 top-0 z-[4]" style={{ left: LANE_W, width: W }}>
          {launchIn ? <div className="pl-launchline absolute bottom-0" style={{ left: launchX, top: headerTop + 24 }} /> : null}
          {todayIn ? (
            <div className="absolute bottom-0" style={{ left: todayX, top: headerTop }}>
              <div className="pl-todayline absolute bottom-0 top-0" />
              <span className="pl-todaypill">Hoy</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** Mide textos con la tipografía real (canvas). Se renueva cuando terminan de cargar las fuentes. */
export function useMeasureText(): MeasureText {
  const [fontsTick, setFontsTick] = useState(0)
  useEffect(() => {
    let alive = true
    document.fonts?.ready.then(() => alive && setFontsTick((t) => t + 1))
    return () => {
      alive = false
    }
  }, [])
  return useMemo<MeasureText>(() => {
    void fontsTick
    const ctx = document.createElement('canvas').getContext('2d')
    const family = getComputedStyle(document.body).fontFamily || 'sans-serif'
    const cache = new Map<string, number>()
    return (text, px) => {
      const key = `${px}|${text}`
      let w = cache.get(key)
      if (w === undefined) {
        if (ctx) {
          ctx.font = `${px === 12 ? 550 : 600} ${px}px ${family}`
          w = ctx.measureText(text).width
        } else {
          w = text.length * px * 0.54
        }
        cache.set(key, w)
      }
      return w
    }
  }, [fontsTick])
}

function Row({ h, label, children, className }: { h: number; label: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`pl-row flex ${className ?? ''}`} style={{ height: h }}>
      <div className="pl-lane-cell sticky left-0 z-[5] flex shrink-0 items-center px-4" style={{ width: LANE_W }}>
        {label}
      </div>
      <div className="relative shrink-0 grow">{children}</div>
    </div>
  )
}

function RowTitle({ children }: { children: ReactNode }) {
  return <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-subtle">{children}</span>
}

function Bar({ b, color, refYear, onOpen }: { b: BarLayout; color: string; refYear: string; onOpen: (id: string) => void }) {
  const { item } = b
  const top = 4 + b.row * SUB_H + (SUB_H - BAR_H) / 2
  const progress = item.status === 'en_curso' ? (item.progress ?? 50) : item.status === 'hecho' ? 100 : 0
  const Icon = item.status === 'hecho' ? Check : item.status === 'bloqueado' ? Ban : null
  const label = (
    <span className={b.label === 'inside' ? 'pl-bar-text' : b.label === 'right' ? 'pl-bar-out pl-bar-out-r' : 'pl-bar-out pl-bar-out-l'}>
      {item.title}
    </span>
  )
  return (
    <Tooltip content={<BarTip item={item} refYear={refYear} />}>
      <button
        type="button"
        className="pl-bar"
        data-status={item.status}
        data-clip-start={b.clippedStart ? 'true' : undefined}
        data-clip-end={b.clippedEnd ? 'true' : undefined}
        style={
          {
            left: b.left + 1,
            width: b.width - 2,
            top,
            height: BAR_H,
            '--a': color,
            '--on-a': readableOn(color),
            '--p': `${progress}%`,
          } as CSSProperties
        }
        onClick={() => onOpen(item.id)}
        aria-label={`${item.title}. ${STATUS_LABEL[item.status]}. ${rangeLabel(item.start, item.end, refYear)}.${item.priority === 'imprescindible' ? ' Imprescindible.' : ''} Ver detalle`}
      >
        {item.status === 'en_curso' ? <span className="pl-bar-fill" aria-hidden="true" /> : null}
        {item.priority === 'imprescindible' && b.width >= 18 ? (
          <Star size={10} className="pl-bar-star" fill="currentColor" strokeWidth={0} aria-hidden="true" />
        ) : null}
        {Icon && b.width >= 34 ? <Icon size={13} strokeWidth={2.6} className="relative shrink-0" aria-hidden="true" /> : null}
        {label}
      </button>
    </Tooltip>
  )
}

function BarTip({ item, refYear }: { item: PlanItem; refYear: string }) {
  return (
    <span className="flex max-w-72 flex-col gap-0.5 whitespace-normal py-0.5">
      <span className="font-semibold">{item.title}</span>
      <span className="font-normal text-white/75">{rangeLabel(item.start, item.end, refYear)}</span>
      <span className="font-normal text-white/75">
        {STATUS_LABEL[item.status]}
        {item.status === 'en_curso' ? ` · ${item.progress ?? 50}%` : ''} · {OWNER_LABEL[item.owner]}
        {item.priority === 'imprescindible' ? ' · Imprescindible' : ''}
      </span>
    </span>
  )
}

function Marker({ m, refYear }: { m: MarkerLayout; refYear: string }) {
  const top = 5 + m.row * MARK_H
  if (m.type === 'freeze') {
    const tip = `${m.label}: ${fmtDay(m.start, { refYear })}${m.end ? ` al ${fmtDay(m.end, { refYear })}` : ''} · solo correcciones`
    return (
      <Tooltip content={tip}>
        <span tabIndex={0} role="img" aria-label={tip} className="pl-marker pl-marker-freeze" data-left={m.labelLeft ? 'true' : undefined} style={{ left: m.x, top }}>
          <Snowflake size={12} aria-hidden="true" className="shrink-0" />
          <span className="pl-marker-text">{m.label}</span>
        </span>
      </Tooltip>
    )
  }
  const ms: PlanMilestone = m.milestone
  const kind = ms.kind
  const tip = (
    <span className="flex max-w-72 flex-col gap-0.5 whitespace-normal py-0.5">
      <span className="font-semibold">
        {ms.title}
        {ms.status === 'hecho' ? ' ✓' : ''}
      </span>
      <span className="font-normal text-white/75">{fmtDay(ms.date, { refYear })}</span>
      {ms.detail ? <span className="font-normal text-white/75">{ms.detail}</span> : null}
    </span>
  )
  const aria = `${kind === 'evento' ? 'Evento' : 'Hito'}: ${ms.title}, ${fmtDay(ms.date, { refYear })}${ms.status === 'hecho' ? ', cumplido' : ''}`
  return (
    <Tooltip content={tip}>
      <span
        tabIndex={0}
        role="img"
        aria-label={aria}
        className="pl-marker"
        data-kind={kind}
        data-done={ms.status === 'hecho' ? 'true' : undefined}
        data-left={m.labelLeft ? 'true' : undefined}
        style={{ left: m.x, top }}
      >
        {kind === 'arranque' ? (
          <span className="pl-rocket">
            <Rocket size={12} aria-hidden="true" />
          </span>
        ) : kind === 'evento' ? (
          <Flag size={12} aria-hidden="true" className="shrink-0" />
        ) : (
          <span className="pl-diamond" aria-hidden="true" />
        )}
        <span className="pl-marker-text">{kind === 'arranque' ? 'Arranque' : ms.title}</span>
      </span>
    </Tooltip>
  )
}
