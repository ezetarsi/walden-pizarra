/**
 * Sistema: el "globo" protagonista del mapa (ECOMAP, Mercado Libre, Tienda Nube, ERP, WMS…).
 * Disco grande con el ícono en degradé del acento, título, estado, descripción corta y
 * capacidades como chips. Cada estado tiene su tratamiento visual (ver nodes.css).
 */
import { memo, type CSSProperties } from 'react'
import { Boxes } from 'lucide-react'
import { ACCENT_HEX, ICONS, STATUS_META } from '../catalog'
import { EditableText } from './EditableText'
import { NodeShell } from './NodeShell'
import { withNodeBoard, type NodeViewProps } from './nodeView'
import { Chips, GhostAdd, MetaRow, StatusBadge, inlineBullets } from './parts'
import { accentHexOf, maybeKey, pickKey, str, strArr } from './safe'

const SystemView = memo(function SystemView({ id, data, selected, isConnectable, edit, board }: NodeViewProps<'system'>) {
  const accent = accentHexOf(data)
  const status = pickKey(STATUS_META, data.status, 'actual')
  const iconKey = maybeKey(ICONS, data.icon)
  const Icon = iconKey ? ICONS[iconKey] : Boxes
  const title = str(data.title)
  const description = str(data.description)
  const capabilities = strArr(data.capabilities)
  const editingDesc = edit.field === 'description'

  return (
    <NodeShell
      id={id}
      kind="system"
      data={data}
      board={board}
      selected={selected}
      isConnectable={isConnectable}
      accent={accent}
      radius={22}
      resize="x"
      minWidth={200}
      maxWidth={640}
      onDoubleClick={() => edit.start('title')}
    >
      <div
        className={`wz-card wz-sys is-${status}`}
        style={{ '--status': ACCENT_HEX[STATUS_META[status].accent] } as CSSProperties}
      >
        {status === 'construccion' ? <span className="wz-sys__tape" aria-hidden /> : null}
        <div className="wz-sys__head">
          <div className="wz-sys__disc" aria-hidden>
            <Icon size={24} strokeWidth={2} />
          </div>
          <div className="wz-sys__titles">
            <EditableText
              value={title}
              editing={edit.field === 'title'}
              onStartEdit={() => edit.start('title')}
              onSave={(v) => edit.save('title', v)}
              onExit={edit.exit}
              onTab={() => edit.switchTo('description')}
              placeholder="Nombre del sistema"
              ariaLabel="Nombre del sistema"
              className="wz-sys__title"
              maxLength={160}
            />
            <StatusBadge status={status} />
          </div>
        </div>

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
            placeholder="¿Qué hace? (“- ” al principio = viñeta)"
            ariaLabel="Descripción del sistema"
            className="wz-sys__desc"
            displayClassName="wz-clamp-3"
            render={inlineBullets}
            title={description.length > 140 ? description : undefined}
            maxLength={2000}
          />
        ) : selected ? (
          <GhostAdd label="Agregar descripción" onClick={() => edit.start('description')} className="wz-sys__ghost" />
        ) : null}

        <Chips items={capabilities} max={6} label="Capacidades" />
        <MetaRow
          priority={data.priority}
          tags={data.tags}
          owner={data.owner}
          link={data.link}
          usersById={board.usersById}
        />
      </div>
    </NodeShell>
  )
})

export const SystemNode = withNodeBoard(SystemView, 'SystemNode')
