/**
 * Persona o rol: avatar circular grande + nombre + rol. Si está vinculado a un usuario real
 * (`data.userId`) usa su color e iniciales, y muestra una marca de "usuario verificado".
 */
import { memo, type CSSProperties } from 'react'
import { BadgeCheck } from 'lucide-react'
import { EditableText } from './EditableText'
import { NodeShell } from './NodeShell'
import { withNodeBoard, type NodeViewProps } from './nodeView'
import { GhostAdd } from './parts'
import { accentHexOf, hasExplicitAccent, initialsOf, own, str } from './safe'

const ActorView = memo(function ActorView({ id, data, selected, isConnectable, edit, board }: NodeViewProps<'actor'>) {
  const user = own(board.usersById, data.userId)
  const accent = accentHexOf(data)
  // Usuario real: su color manda (salvo que se haya elegido un acento a mano).
  const who = user && !hasExplicitAccent(data) ? user.color : accent
  const title = str(data.title)
  const role = str(data.role)
  const shownRole = role || user?.role || ''
  const initials = user?.initials || initialsOf(title || user?.displayName || '')
  const editingRole = edit.field === 'role'

  return (
    <NodeShell
      id={id}
      kind="actor"
      data={data}
      board={board}
      selected={selected}
      isConnectable={isConnectable}
      accent={who}
      radius={24}
      resize="x"
      minWidth={120}
      maxWidth={360}
      onDoubleClick={() => edit.start('title')}
    >
      <div className="wz-card wz-actor" style={{ '--who': who } as CSSProperties}>
        <div className="wz-actor__avatar" aria-hidden>
          <span>{initials}</span>
          {user ? (
            <span className="wz-actor__linked" title={`Usuario: ${user.displayName}`}>
              <BadgeCheck size={14} strokeWidth={2.4} />
            </span>
          ) : null}
        </div>

        <EditableText
          value={title}
          editing={edit.field === 'title'}
          onStartEdit={() => edit.start('title')}
          onSave={(v) => edit.save('title', v)}
          onExit={edit.exit}
          onTab={() => edit.switchTo('role')}
          placeholder="Nombre o área"
          ariaLabel="Nombre de la persona o rol"
          className="wz-actor__name"
          maxLength={120}
        />

        {shownRole || editingRole ? (
          <EditableText
            value={editingRole ? role : shownRole}
            editing={editingRole}
            onStartEdit={() => edit.start('role')}
            onSave={(v) => edit.save('role', v || undefined)}
            onExit={edit.exit}
            onTab={() => edit.switchTo('title')}
            allowEmpty
            placeholder={user?.role || 'Rol o función'}
            ariaLabel="Rol"
            className="wz-actor__role"
            maxLength={120}
          />
        ) : selected ? (
          <GhostAdd label="Agregar rol" onClick={() => edit.start('role')} className="wz-actor__ghost" />
        ) : null}
      </div>
    </NodeShell>
  )
})

export const ActorNode = withNodeBoard(ActorView, 'ActorNode')
