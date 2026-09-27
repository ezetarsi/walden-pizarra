import { useRef, useState, type FormEvent } from 'react'
import { CircleAlert, Sparkles } from 'lucide-react'
import type { BoardSummary, TemplateId, TemplateMeta } from '@shared/types'
import { api, ApiError } from '@/lib/api'
import { submitOnEnter } from '@/lib/forms'
import { useFocusOnMount } from '@/lib/useFocusOnMount'
import { Button, Dialog, Field, Input, Textarea } from '@/ui'
import { DEFAULT_BOARD_EMOJI, EmojiPicker } from './EmojiPicker'
import { TemplatePicker, useTemplates } from './TemplatePicker'

export const BOARD_NAME_MAX = 80
export const BOARD_DESCRIPTION_MAX = 280

/**
 * Crear pizarra: nombre + emoji, descripción opcional y plantilla de partida.
 * El formulario vive dentro del Dialog, así que se reinicia cada vez que se abre.
 */
export function NewBoardDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (board: BoardSummary) => void
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Nueva pizarra"
      description="Elegí un nombre y un punto de partida. Después podés cambiar todo."
      icon={Sparkles}
      size="lg"
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
    >
      <NewBoardForm onCancel={() => onOpenChange(false)} onCreated={onCreated} />
    </Dialog>
  )
}

function NewBoardForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (board: BoardSummary) => void }) {
  const templates = useTemplates(true)
  const [name, setName] = useState('')
  /** true mientras el nombre lo completa la plantilla (o está vacío). */
  const [nameAuto, setNameAuto] = useState(true)
  const [emoji, setEmoji] = useState<string>(DEFAULT_BOARD_EMOJI)
  const [emojiTouched, setEmojiTouched] = useState(false)
  const [description, setDescription] = useState('')
  const [template, setTemplate] = useState<TemplateId>('blank')
  const [error, setError] = useState<string | null>(null)
  const [nameInvalid, setNameInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  useFocusOnMount(nameRef)

  const onTemplate = (t: TemplateMeta) => {
    setTemplate(t.id)
    if (nameAuto) setName(t.id === 'blank' ? '' : t.name)
    if (!emojiTouched) setEmoji(t.id === 'blank' ? DEFAULT_BOARD_EMOJI : t.emoji)
  }

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return
    const n = name.trim()
    if (!n) {
      setNameInvalid(true)
      setError('Poné un nombre para la pizarra.')
      nameRef.current?.focus()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { board } = await api.createBoard({
        name: n.slice(0, BOARD_NAME_MAX),
        emoji,
        description: description.trim() ? description.trim().slice(0, BOARD_DESCRIPTION_MAX) : undefined,
        template,
      })
      onCreated(board)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No pudimos crear la pizarra. Probá de nuevo.')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} onKeyDown={submitOnEnter} noValidate className="flex flex-col gap-5">
      <Field label="Nombre" htmlFor="new-board-name">
        <div className="flex items-center gap-2.5">
          <EmojiPicker
            value={emoji}
            onChange={(v) => {
              setEmoji(v)
              setEmojiTouched(true)
            }}
            disabled={busy}
          />
          <Input
            ref={nameRef}
            id="new-board-name"
            autoComplete="off"
            maxLength={BOARD_NAME_MAX}
            placeholder="Ej: Flujo de pedidos mayoristas"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setNameAuto(e.target.value.trim() === '')
              if (nameInvalid) {
                setNameInvalid(false)
                setError(null)
              }
            }}
            invalid={nameInvalid}
            aria-describedby={error ? 'new-board-error' : undefined}
            className="h-11 text-[15px]"
            disabled={busy}
          />
        </div>
      </Field>

      <Field
        label={
          <span className="flex items-center justify-between">
            <span>Descripción</span>
            <span className="normal-case tracking-normal text-subtle/80">
              {description.length ? `${description.length}/${BOARD_DESCRIPTION_MAX}` : 'Opcional'}
            </span>
          </span>
        }
        htmlFor="new-board-description"
      >
        <Textarea
          id="new-board-description"
          rows={2}
          maxLength={BOARD_DESCRIPTION_MAX}
          placeholder="¿Para qué es esta pizarra? Ej: ordenar cómo viaja un pedido desde el catálogo hasta el depósito."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="min-h-[64px]"
          disabled={busy}
        />
      </Field>

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-subtle">Punto de partida</p>
        <TemplatePicker state={templates} value={template} onChange={onTemplate} disabled={busy} />
      </div>

      {error ? (
        <div
          id="new-board-error"
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[color-mix(in_oklab,var(--danger)_35%,transparent)] bg-[color-mix(in_oklab,var(--danger)_10%,transparent)] px-3 py-2.5 text-[13px] text-[color-mix(in_oklab,var(--danger)_75%,var(--fg))]"
        >
          <CircleAlert size={16} className="mt-px shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" loading={busy} icon={Sparkles}>
          {busy ? 'Creando…' : 'Crear pizarra'}
        </Button>
      </div>
    </form>
  )
}
