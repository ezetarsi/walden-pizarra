/**
 * Zona: marco grande translúcido para agrupar ("Hoy", "Mañana", "Fase 1"…).
 * El cuerpo NO captura el puntero (ver styles.css): solo el encabezado (.wz-drag-handle),
 * los controles de tamaño y los badges. Al arrastrarla, el lienzo mueve su contenido.
 */
import { memo, type CSSProperties } from 'react'
import { GripVertical } from 'lucide-react'
import { EditableText } from './EditableText'
import { NodeShell } from './NodeShell'
import { withNodeBoard, type NodeViewProps } from './nodeView'
import { accentHexOf, num, readableOn, str } from './safe'

const ZoneView = memo(function ZoneView({ id, data, selected, isConnectable, edit, board }: NodeViewProps<'zone'>) {
  const accent = accentHexOf(data)
  const title = str(data.title)
  const description = str(data.description)
  const order = num(data.order)

  return (
    <NodeShell
      id={id}
      kind="zone"
      data={data}
      board={board}
      selected={selected}
      isConnectable={isConnectable}
      accent={accent}
      radius={28}
      handles={false}
      resize="xy"
      minWidth={240}
      minHeight={160}
      maxWidth={20000}
      onDoubleClick={() => edit.start('title')}
    >
      <div className="wz-zone" style={{ '--on': readableOn(accent) } as CSSProperties}>
        <div
          className="wz-zone__header wz-drag-handle"
          title="Arrastrá desde acá para mover la zona con todo lo que tiene adentro"
        >
          {order !== undefined ? (
            <span className="wz-zone__order" aria-label={`Orden en la presentación: ${order}`} title="Orden en la presentación">
              {order}
            </span>
          ) : null}
          <div className="wz-zone__titles">
            <EditableText
              value={title}
              editing={edit.field === 'title'}
              onStartEdit={() => edit.start('title')}
              onSave={(v) => edit.save('title', v)}
              onExit={edit.exit}
              placeholder="Nombre de la zona"
              ariaLabel="Nombre de la zona"
              className="wz-zone__title"
              maxLength={120}
            />
            {description ? (
              <div className="wz-zone__desc" title={description}>
                {description}
              </div>
            ) : null}
          </div>
          <GripVertical className="wz-zone__grip" size={18} strokeWidth={2} aria-hidden />
        </div>
      </div>
    </NodeShell>
  )
})

export const ZoneNode = withNodeBoard(ZoneView, 'ZoneNode')
