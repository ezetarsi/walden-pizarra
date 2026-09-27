/**
 * Controles de zoom abajo a la izquierda (debajo del minimapa).
 */
import { Panel, useStore, type ReactFlowState } from '@xyflow/react'
import { Map as MapIcon, Maximize, Minus, Plus } from 'lucide-react'
import { IconButton, Tooltip } from '@/ui'
import { useCanvasUi } from './canvasUi'
import { useCommands } from './useCommands'

const zoomSelector = (s: ReactFlowState) => Math.round(s.transform[2] * 100)

export function ZoomControls() {
  const zoom = useStore(zoomSelector)
  const cmd = useCommands()
  const { showMinimap } = useCanvasUi()

  return (
    <Panel position="bottom-left" className="wz-zoom glass" aria-label="Controles de zoom">
      <IconButton icon={Minus} label="Alejar" shortcut="−" size="sm" onClick={cmd.zoomOut} />
      <Tooltip content="Volver al 100%">
        <button type="button" className="wz-zoom-value" onClick={cmd.zoomReset} aria-label={`Zoom ${zoom}%. Volver al 100%`}>
          {zoom}%
        </button>
      </Tooltip>
      <IconButton icon={Plus} label="Acercar" shortcut="+" size="sm" onClick={cmd.zoomIn} />
      <span className="wz-zoom-sep" aria-hidden="true" />
      <IconButton icon={Maximize} label="Ajustar a la pantalla" shortcut="⇧1" size="sm" onClick={cmd.fitAll} />
      <IconButton
        icon={MapIcon}
        label={showMinimap ? 'Ocultar minimapa' : 'Mostrar minimapa'}
        size="sm"
        active={showMinimap}
        onClick={cmd.toggleMinimap}
      />
    </Panel>
  )
}
