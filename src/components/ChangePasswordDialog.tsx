import { useRef, useState, type FormEvent } from 'react'
import { CircleAlert, Eye, EyeOff, KeyRound } from 'lucide-react'
import { toast } from 'sonner'
import { api, ApiError } from '@/lib/api'
import { submitOnEnter } from '@/lib/forms'
import { useFocusOnMount } from '@/lib/useFocusOnMount'
import { cn } from '@/lib/cn'
import { Button, Dialog, Field, Input } from '@/ui'

const MIN_LENGTH = 8

type FieldKey = 'current' | 'next' | 'repeat'

/** Puntaje 0–4 aproximado (largo + variedad de caracteres). */
function strength(pw: string): 0 | 1 | 2 | 3 | 4 {
  if (!pw) return 0
  let score = 0
  if (pw.length >= MIN_LENGTH) score++
  if (pw.length >= 12) score++
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length
  if (kinds >= 2) score++
  if (kinds >= 3 && pw.length >= 10) score++
  return Math.min(4, score) as 0 | 1 | 2 | 3 | 4
}

const STRENGTH_META = [
  { label: '', color: 'var(--line-strong)' },
  { label: 'Débil', color: 'var(--danger)' },
  { label: 'Aceptable', color: 'var(--warning)' },
  { label: 'Buena', color: 'var(--info)' },
  { label: 'Excelente', color: 'var(--success)' },
] as const

export function ChangePasswordDialog({
  open,
  onOpenChange,
  username,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Usuario actual (campo oculto para que el gestor de contraseñas lo asocie). */
  username: string
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Cambiar contraseña"
      description="Por seguridad, al cambiarla se cierran tus sesiones abiertas en otros dispositivos."
      icon={KeyRound}
      size="sm"
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
    >
      <ChangePasswordForm username={username} onDone={() => onOpenChange(false)} />
    </Dialog>
  )
}

function ChangePasswordForm({ username, onDone }: { username: string; onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const currentRef = useRef<HTMLInputElement>(null)
  useFocusOnMount(currentRef)

  const score = strength(next)
  const meta = STRENGTH_META[score]

  const validate = (): Partial<Record<FieldKey, string>> => {
    const e: Partial<Record<FieldKey, string>> = {}
    if (!current) e.current = 'Escribí tu contraseña actual.'
    if (next.length < MIN_LENGTH) e.next = `Tiene que tener al menos ${MIN_LENGTH} caracteres.`
    else if (next === current) e.next = 'Tiene que ser distinta de la actual.'
    if (!e.next && repeat !== next) e.repeat = 'Las contraseñas no coinciden.'
    return e
  }

  const focusField = (k: FieldKey) => document.getElementById(`pw-${k}`)?.focus()

  const onSubmit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault()
    if (busy) return
    const e = validate()
    setErrors(e)
    setFormError(null)
    const first = (['current', 'next', 'repeat'] as const).find((k) => e[k])
    if (first) {
      focusField(first)
      return
    }
    setBusy(true)
    try {
      await api.changePassword(current, next)
      toast.success('Contraseña actualizada', { description: 'Cerramos tus otras sesiones abiertas.' })
      onDone()
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'No pudimos cambiar la contraseña. Probá de nuevo.'
      if (err instanceof ApiError && err.status === 400) {
        setErrors({ current: msg })
        focusField('current')
      } else {
        setFormError(msg)
      }
      setBusy(false)
    }
  }

  const clear = (k: FieldKey) => {
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: undefined }))
  }

  const type = show ? 'text' : 'password'

  return (
    <form onSubmit={onSubmit} onKeyDown={submitOnEnter} noValidate className="flex flex-col gap-4">
      {/* Campo oculto para que el gestor de contraseñas asocie el usuario. */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <Field label="Contraseña actual" htmlFor="pw-current" error={errors.current}>
        <Input
          ref={currentRef}
          id="pw-current"
          type={type}
          autoComplete="current-password"
          value={current}
          onChange={(e) => {
            setCurrent(e.target.value)
            clear('current')
          }}
          invalid={!!errors.current}
          disabled={busy}
        />
      </Field>
      <Field label="Nueva contraseña" htmlFor="pw-next" error={errors.next}>
        <Input
          id="pw-next"
          type={type}
          autoComplete="new-password"
          value={next}
          onChange={(e) => {
            setNext(e.target.value)
            clear('next')
          }}
          invalid={!!errors.next}
          disabled={busy}
          aria-describedby="pw-strength"
        />
        <div id="pw-strength" className="flex items-center gap-2" aria-live="polite">
          <div className="flex flex-1 gap-1" aria-hidden="true">
            {[1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="h-1 flex-1 rounded-full transition-colors duration-300"
                style={{ background: i <= score ? meta.color : 'var(--surface-3)' }}
              />
            ))}
          </div>
          <span className={cn('w-16 text-right text-[11px] font-medium', !meta.label && 'text-subtle')} style={{ color: meta.label ? meta.color : undefined }}>
            {meta.label || `Mín. ${MIN_LENGTH}`}
          </span>
        </div>
      </Field>
      <Field label="Repetí la nueva" htmlFor="pw-repeat" error={errors.repeat}>
        <Input
          id="pw-repeat"
          type={type}
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => {
            setRepeat(e.target.value)
            clear('repeat')
          }}
          invalid={!!errors.repeat}
          disabled={busy}
        />
      </Field>

      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-pressed={show}
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-xs font-medium text-muted transition-colors hover:text-fg"
      >
        {show ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
        {show ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
      </button>

      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[color-mix(in_oklab,var(--danger)_35%,transparent)] bg-[color-mix(in_oklab,var(--danger)_10%,transparent)] px-3 py-2.5 text-[13px] text-[color-mix(in_oklab,var(--danger)_75%,var(--fg))]"
        >
          <CircleAlert size={16} className="mt-px shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" loading={busy}>
          Guardar contraseña
        </Button>
      </div>
    </form>
  )
}
