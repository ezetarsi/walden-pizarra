/**
 * Texto libre sobre el lienzo (títulos, subtítulos, aclaraciones). Sin caja: solo tipografía
 * con los tamaños de TEXT_SIZE_META. Ancho automático hasta que se redimensiona.
 */
import { memo, type CSSProperties } from 'react'
import { TEXT_SIZE_META } from '../catalog'
import { cn } from '@/lib/cn'
import { EditableText } from './EditableText'
import { NodeShell } from './NodeShell'
import { withNodeBoard, type NodeViewProps } from './nodeView'
import { accentHexOf, hasExplicitAccent, pickKey, str } from './safe'

const TextView = memo(function TextView({ id, data, selected, isConnectable, edit, board }: NodeViewProps<'text'>) {
  const accent = accentHexOf(data)
  const size = pickKey(TEXT_SIZE_META, data.size, 'lg')
  const meta = TEXT_SIZE_META[size]
  const big = size === 'lg' || size === 'xl'
  const style = {
    fontSize: `${meta.px}px`,
    fontWeight: meta.weight,
    lineHeight: big ? 1.12 : 1.35,
    letterSpacing: big ? '-0.025em' : '-0.01em',
  } as CSSProperties

  return (
    <NodeShell
      id={id}
      kind="text"
      data={data}
      board={board}
      selected={selected}
      isConnectable={isConnectable}
      accent={accent}
      radius={10}
      resize="x"
      minWidth={60}
      maxWidth={2400}
      onDoubleClick={() => edit.start('title')}
    >
      <div className={cn('wz-textnode', `is-${size}`, hasExplicitAccent(data) && 'has-accent')} style={style}>
        <EditableText
          value={str(data.title)}
          editing={edit.field === 'title'}
          onStartEdit={() => edit.start('title')}
          onSave={(v) => edit.save('title', v)}
          onExit={edit.exit}
          multiline
          placeholder="Escribí algo…"
          ariaLabel="Texto"
          className="wz-textnode__text"
          maxLength={2000}
        />
      </div>
    </NodeShell>
  )
})

export const TextNode = withNodeBoard(TextView, 'TextNode')
