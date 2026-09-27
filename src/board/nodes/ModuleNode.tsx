/**
 * Módulo / funcionalidad: píldora compacta con ícono, título, descripción corta opcional
 * y barra de avance opcional.
 */
import { memo } from 'react'
import { Puzzle } from 'lucide-react'
import { ICONS } from '../catalog'
import { EditableText } from './EditableText'
import { NodeShell } from './NodeShell'
import { withNodeBoard, type NodeViewProps } from './nodeView'
import { OwnerAvatar, Progress, inlineBullets } from './parts'
import { accentHexOf, maybeKey, num, own, str } from './safe'

const ModuleView = memo(function ModuleView({ id, data, selected, isConnectable, edit, board }: NodeViewProps<'module'>) {
  const accent = accentHexOf(data)
  const iconKey = maybeKey(ICONS, data.icon)
  const Icon = iconKey ? ICONS[iconKey] : Puzzle
  const title = str(data.title)
  const description = str(data.description)
  const progress = num(data.progress)
  const owner = own(board.usersById, data.owner)
  const editingDesc = edit.field === 'description'

  return (
    <NodeShell
      id={id}
      kind="module"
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
      <div className="wz-card wz-mod">
        <div className="wz-mod__icon" aria-hidden>
          <Icon size={17} strokeWidth={2.1} />
        </div>
        <div className="wz-mod__main">
          <EditableText
            value={title}
            editing={edit.field === 'title'}
            onStartEdit={() => edit.start('title')}
            onSave={(v) => edit.save('title', v)}
            onExit={edit.exit}
            onTab={() => edit.switchTo('description')}
            placeholder="Nombre del módulo"
            ariaLabel="Nombre del módulo"
            className="wz-mod__title"
            maxLength={160}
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
              placeholder="Descripción corta"
              ariaLabel="Descripción del módulo"
              className="wz-mod__desc"
              displayClassName="wz-clamp-2"
              render={inlineBullets}
              title={description.length > 80 ? description : undefined}
              maxLength={1000}
            />
          ) : null}
          {progress !== undefined ? <Progress value={progress} /> : null}
        </div>
        {owner ? <OwnerAvatar user={owner} /> : null}
      </div>
    </NodeShell>
  )
})

export const ModuleNode = withNodeBoard(ModuleView, 'ModuleNode')
