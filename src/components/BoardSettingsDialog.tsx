import { useRef, useState, type FormEvent } from 'react'
import { CircleAlert, PencilLine } from 'lucide-react'
import type { BoardSummary, UpdateBoardRequest } from '@shared/types'
import { api, ApiError } from '@/lib/api'
import { submitOnEnter } from '@/lib/forms'
import { useFocusOnMount } from '@/lib/useFocusOnMount'
import { Button, Dialog, Field, Input, Textarea } from '@/ui'
import { EmojiPicker } from './EmojiPicker'
import { BOARD_DESCRIPTION_MAX, BOARD_NAME_MAX } from './NewBoardDialog'

/** Renombrar / cambiar emoji y descripción de una pizarra. */
export function BoardSettingsDialog({
  board,
  onOpenChange,
  onSaved,
}: {
  /** Pizarra a editar (null = cerrado). */
  board: BoardSummary | null
  onOpenChange: (open: boolean) => void
  onSaved: (board: BoardSummary) => void
}) {
  return (
    <Dialog
      open={board !== null}
      onOpenChange={onOpenChange}
      title="Editar pizarra"
      description="El nombre y el emoji se actualizan para todo el equipo."
      icon={PencilLine}
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
    >
      {board ? <SettingsForm key={board.id} board={board} onCancel={() => onOpenChange(false)} onSaved={onSaved} /> : null}
    </Dialog>
  )
}

function SettingsForm({
  board,
  onCancel,
  onSaved,
}: {
  board: BoardSummary
  onCancel: () => void
  onSaved: (board: BoardSummary) => void
}) {
  const [name, setName] = useState(board.name)
  const [emoji, setEmoji] = useState(board.emoji)
  const [description, setDescription] = useState(board.description)
  const [error, setError] = useState<string | null>(null)
  const [nameInvalid, setNameInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  useFocusOnMount(nameRef, { select: true })

  const patch: UpdateBoardRequest = {}
  if (name.trim() !== board.name) patch.name = name.trim()
  if (emoji !== board.emoji) patch.emoji = emoji
  if (description.trim() !== board.description) patch.description = description.trim()
  const dirty = Object.keys(patch).length > 0

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) {
      setNameInvalid(true)
      setError('La pizarra necesita un nombre.')
      nameRef.current?.focus()
      return
    }
    if (!dirty) {
      onCancel()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { board: updated } = await api.updateBoard(board.id, patch)
      onSaved(updated)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No pudimos guardar los cambios. Probá de nuevo.')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} onKeyDown={submitOnEnter} noValidate className="flex flex-col gap-5">
      <Field label="Nombre" htmlFor="board-settings-name">
        <div className="flex items-center gap-2.5">
          <EmojiPicker value={emoji} onChange={setEmoji} disabled={busy} />
          <Input
            ref={nameRef}
            id="board-settings-name"
            autoComplete="off"
            maxLength={BOARD_NAME_MAX}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              if (nameInvalid) {
                setNameInvalid(false)
                setError(null)
              }
            }}
            invalid={nameInvalid}
            aria-describedby={error ? 'board-settings-error' : undefined}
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
        htmlFor="board-settings-description"
      >
        <Textarea
          id="board-settings-description"
          rows={3}
          maxLength={BOARD_DESCRIPTION_MAX}
          placeholder="¿De qué se trata esta pizarra?"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={busy}
        />
      </Field>

      {error ? (
        <div
          id="board-settings-error"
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
        <Button type="submit" variant="primary" loading={busy} disabled={!dirty && !busy}>
          Guardar cambios
        </Button>
      </div>
    </form>
  )
}
