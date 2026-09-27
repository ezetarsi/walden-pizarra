import { useLayoutEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

const BASE =
  'w-full rounded-xl border border-line bg-surface-2 text-sm text-fg placeholder:text-subtle transition-colors ' +
  'hover:border-line-strong focus:border-[color-mix(in_oklab,var(--brand)_60%,transparent)] focus:outline-none ' +
  'focus:ring-4 focus:ring-[color-mix(in_oklab,var(--brand)_15%,transparent)] disabled:opacity-60'

export type InputProps = ComponentProps<'input'> & { icon?: LucideIcon; invalid?: boolean }

export function Input({ icon: Icon, invalid, className, ...rest }: InputProps) {
  if (!Icon) {
    return <input className={cn(BASE, 'h-10 px-3', invalid && 'border-danger', className)} aria-invalid={invalid || undefined} {...rest} />
  }
  return (
    <div className="relative">
      <Icon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
      <input className={cn(BASE, 'h-10 pl-9 pr-3', invalid && 'border-danger', className)} aria-invalid={invalid || undefined} {...rest} />
    </div>
  )
}

export type TextareaProps = ComponentProps<'textarea'> & { autoResize?: boolean; invalid?: boolean }

export function Textarea({ autoResize = false, invalid, className, value, ...rest }: TextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    if (!autoResize || !ref.current) return
    const el = ref.current
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [autoResize, value])
  return (
    <textarea
      ref={ref}
      value={value}
      className={cn(BASE, 'min-h-[72px] resize-none px-3 py-2 leading-relaxed', invalid && 'border-danger', className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  )
}

/** Etiqueta + control + ayuda/error. */
export function Field({
  label,
  hint,
  error,
  children,
  className,
  htmlFor,
}: {
  label?: ReactNode
  hint?: ReactNode
  error?: ReactNode
  children: ReactNode
  className?: string
  htmlFor?: string
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label ? (
        <label htmlFor={htmlFor} className="text-xs font-medium uppercase tracking-wide text-subtle">
          {label}
        </label>
      ) : null}
      {children}
      {error ? <p className="text-xs text-danger">{error}</p> : hint ? <p className="text-xs text-subtle">{hint}</p> : null}
    </div>
  )
}
