/**
 * Nota tipo post-it: idea, pregunta, problema, decisión o dato. Tinte del acento de la
 * variante, ícono + etiqueta de variante, prioridad, descripción con viñetas y responsable.
 */
import { memo } from 'react'
import { PRIORITY_META, VARIANT_META } from '../catalog'
import { EditableText } from './EditableText'
import { NodeShell } from './NodeShell'
import { withNodeBoard, type NodeViewProps } from './nodeView'
import { GhostAdd, MetaRow, PriorityPill, RichText } from './parts'
import { accentHexOf, maybeKey, pickKey, str } from './safe'

const renderRich = (v: string) => <RichText text={v} />

const TITLE_PLACEHOLDER: Record<keyof typeof VARIANT_META, string> = {
  idea: '¿Cuál es la idea?',
  pregunta: '¿Qué queremos saber?',
  problema: '¿Qué duele hoy?',
  decision: '¿Qué decidimos?',
  dato: '¿Qué dato es?',
}

const NoteView = memo(function NoteView({ id, data, selected, isConnectable, edit, board }: NodeViewProps<'note'>) {
  const accent = accentHexOf(data)
  const variant = pickKey(VARIANT_META, data.variant, 'idea')
  const vmeta = VARIANT_META[variant]
  const VariantIcon = vmeta.icon
  const priority = maybeKey(PRIORITY_META, data.priority)
  const title = str(data.title)
  const description = str(data.description)
  const editingDesc = edit.field === 'description'

  return (
    <NodeShell
      id={id}
      kind="note"
      data={data}
      board={board}
      selected={selected}
      isConnectable={isConnectable}
      accent={accent}
      radius={16}
      resize="x"
      minWidth={160}
      maxWidth={560}
      onDoubleClick={() => edit.start('title')}
    >
      <div className={`wz-card wz-note is-${variant}`}>
        <div className="wz-note__head">
          <VariantIcon size={13} strokeWidth={2.4} aria-hidden />
          <span>{vmeta.label}</span>
          <span className="wz-spacer" />
          {priority ? <PriorityPill priority={priority} /> : null}
        </div>

        <EditableText
          value={title}
          editing={edit.field === 'title'}
          onStartEdit={() => edit.start('title')}
          onSave={(v) => edit.save('title', v)}
          onExit={edit.exit}
          onTab={() => edit.switchTo('description')}
          placeholder={TITLE_PLACEHOLDER[variant]}
          ariaLabel={`Título de la nota (${vmeta.label.toLowerCase()})`}
          className="wz-note__title"
          maxLength={200}
        />

        {description || editingDesc ? (
          <EditableText
            value={description}
            editing={editingDesc}
            onStartEdit={() => edit.start('description')}
            onSave={(v) => edit.save('description', v || undefined)}
            onExit={edit.exit}
            onTab={() => edit.switchTo('title')}
            multiline
            allowEmpty
            selectAll={false}
            placeholder="Detalle… (“- ” al principio = viñeta)"
            ariaLabel="Detalle de la nota"
            className="wz-note__desc"
            render={renderRich}
            maxLength={4000}
          />
        ) : selected ? (
          <GhostAdd label="Agregar detalle" onClick={() => edit.start('description')} />
        ) : null}

        <MetaRow
          tags={data.tags}
          owner={data.owner}
          link={data.link}
          usersById={board.usersById}
          showPriority={false}
        />
      </div>
    </NodeShell>
  )
})

export const NoteNode = withNodeBoard(NoteView, 'NoteNode')
