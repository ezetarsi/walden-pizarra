/**
 * Piezas básicas del inspector: secciones plegables, filas de campo, inputs con
 * borrador (debounce + guardado al perder foco) y un selector segmentado propio.
 */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { Input, Textarea } from '@/ui'
import { cn } from '@/lib/cn'
import { useDraft } from './useDraft'

// ───────────────────────────── Secciones plegables ─────────────────────────────

const SECTIONS_KEY = 'walden:inspector-sections'
const sectionListeners = new Set<() => void>()
let closedSections: Set<string> = loadClosedSections()

function loadClosedSections(): Set<string> {
  try {
    const raw = localStorage.getItem(SECTIONS_KEY)
    const arr: unknown = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

function setSectionClosed(id: string, closed: boolean): void {
  const next = new Set(closedSections)
  if (closed) next.add(id)
  else next.delete(id)
  closedSections = next
  try {
    localStorage.setItem(SECTIONS_KEY, JSON.stringify([...next]))
  } catch {
    /* modo privado: se recuerda solo en memoria */
  }
  sectionListeners.forEach((l) => l())
}

function subscribeSections(cb: () => void): () => void {
  sectionListeners.add(cb)
  return () => sectionListeners.delete(cb)
}

/** Estado abierto/cerrado de una sección, recordado entre selecciones y sesiones. */
function useSectionOpen(id: string): [boolean, () => void] {
  const closed = useSyncExternalStore(
    subscribeSections,
    () => closedSections.has(id),
    () => false,
  )
  const toggle = useCallback(() => setSectionClosed(id, !closedSections.has(id)), [id])
  return [!closed, toggle]
}

export function Section({
  id,
  title,
  icon: Icon,
  aside,
  children,
  className,
}: {
  /** Clave para recordar si está plegada. */
  id: string
  title: string
  icon?: LucideIcon
  /** Contenido a la derecha del título (contador, etc.). */
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  const [open, toggle] = useSectionOpen(id)
  const bodyId = useId()
  return (
    <section className={cn('wi-section', className)}>
      <button type="button" className="wi-section-head" aria-expanded={open} aria-controls={bodyId} onClick={toggle}>
        {Icon ? <Icon size={13} strokeWidth={2.2} aria-hidden="true" /> : null}
        <span>{title}</span>
        {aside ? <span className="normal-case tracking-normal">{aside}</span> : null}
        <ChevronDown size={14} className="wi-chevron" aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={bodyId}
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0.8, 0.3, 1] }}
            style={{ overflow: 'hidden' }}
          >
            <div className="flex flex-col gap-3.5 px-4 pb-4 pt-1">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  )
}

// ───────────────────────────── Campo con etiqueta ─────────────────────────────

export function FieldBlock({
  label,
  htmlFor,
  aside,
  hint,
  children,
  className,
}: {
  label: ReactNode
  htmlFor?: string
  aside?: ReactNode
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <div className="flex min-h-[18px] items-center justify-between gap-2">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="wi-label">
            {label}
          </label>
        ) : (
          <span className="wi-label">{label}</span>
        )}
        {aside ? <div className="flex items-center gap-1 text-[11.5px] text-subtle">{aside}</div> : null}
      </div>
      {children}
      {hint ? <p className="text-[11.5px] leading-snug text-subtle">{hint}</p> : null}
    </div>
  )
}

// ───────────────────────────── Inputs con borrador ─────────────────────────────

type DraftFieldProps = {
  id?: string
  value: string
  onCommit: (v: string) => void
  placeholder?: string
  ariaLabel?: string
  maxLength?: number
  className?: string
}

/** Input de una línea: guarda con debounce y al perder foco. Enter confirma, Esc deshace. */
export function DraftInput({
  id,
  value,
  onCommit,
  placeholder,
  ariaLabel,
  maxLength = 200,
  className,
  type = 'text',
  inputMode,
}: DraftFieldProps & { type?: 'text' | 'url'; inputMode?: 'text' | 'url' }) {
  const d = useDraft(value, onCommit)
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      e.currentTarget.blur()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      d.revert()
      e.currentTarget.blur()
    }
  }
  return (
    <Input
      id={id}
      type={type}
      inputMode={inputMode}
      value={d.value}
      onChange={(e) => d.set(e.target.value)}
      onFocus={d.onFocus}
      onBlur={d.onBlur}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      aria-label={ariaLabel}
      maxLength={maxLength}
      spellCheck={type === 'text'}
      autoComplete="off"
      className={cn('h-9 rounded-[11px] text-[13px]', className)}
    />
  )
}

/**
 * Textarea que crece con el contenido. Re-mide al cambiar el texto y también al
 * cambiar el ancho (ej. si se montó mientras el panel todavía se estaba acomodando).
 */
export function AutoTextarea({ value, maxHeight = 320, ...rest }: Omit<ComponentProps<'textarea'>, 'ref'> & { value: string; maxHeight?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fit = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const h = Math.min(el.scrollHeight + 2, maxHeight)
    el.style.height = `${h}px`
    el.style.overflowY = el.scrollHeight + 2 > maxHeight ? 'auto' : 'hidden'
  }, [maxHeight])
  useLayoutEffect(fit, [fit, value])
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let lastWidth = el.clientWidth
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === lastWidth) return
      lastWidth = el.clientWidth
      fit()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])
  return <Textarea ref={ref} value={value} {...rest} />
}

/** Textarea con borrador que crece con el contenido. Ctrl/⌘+Enter confirma, Esc deshace. */
export function DraftTextarea({
  id,
  value,
  onCommit,
  placeholder,
  ariaLabel,
  maxLength = 4000,
  className,
  rows = 3,
}: DraftFieldProps & { rows?: number }) {
  const d = useDraft(value, onCommit)
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      e.currentTarget.blur()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      d.revert()
      e.currentTarget.blur()
    }
  }
  return (
    <AutoTextarea
      id={id}
      rows={rows}
      value={d.value}
      onChange={(e) => d.set(e.target.value)}
      onFocus={d.onFocus}
      onBlur={d.onBlur}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      aria-label={ariaLabel}
      maxLength={maxLength}
      className={cn('min-h-[64px] rounded-[11px] text-[13px]', className)}
    />
  )
}

// ───────────────────────────── Selector segmentado ─────────────────────────────

export type SegOption<T extends string> = {
  value: T
  label: string
  /** Color del puntito (hex). */
  dot?: string
  icon?: LucideIcon
  /** Contenido gráfico propio (ej. un mini SVG). */
  glyph?: ReactNode
  title?: string
}

export function SegPicker<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  className,
  compact = false,
}: {
  value: T | null
  onChange: (v: T) => void
  options: SegOption<T>[]
  ariaLabel: string
  className?: string
  /** Solo íconos/glyph (sin texto visible). */
  compact?: boolean
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('wi-seg', className)}>
      {options.map((o, i) => {
        const Icon = o.icon
        const active = o.value === value
        const tabbable = active || (i === 0 && !options.some((x) => x.value === value))
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={tabbable ? 0 : -1}
            aria-label={compact ? o.label : undefined}
            title={o.title ?? o.label}
            onClick={() => onChange(o.value)}
            className="wi-seg-btn"
            style={o.dot ? ({ '--c': o.dot } as CSSProperties) : undefined}
          >
            {o.dot ? <span className="wi-dot wi-dot-sm" aria-hidden="true" /> : null}
            {Icon ? <Icon size={14} aria-hidden="true" /> : null}
            {o.glyph ?? null}
            {compact ? null : <span className="truncate">{o.label}</span>}
          </button>
        )
      })}
    </div>
  )
}
