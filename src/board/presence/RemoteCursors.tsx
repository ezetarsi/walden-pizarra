/**
 * Cursores de las otras personas, en una capa sobre el lienzo.
 *
 * La capa usa el transform del viewport (flow → pantalla) y cada cursor se
 * posiciona en coordenadas de lienzo con una transición corta (suavizado). La
 * flecha se contra-escala para mantener su tamaño con cualquier zoom.
 * Los cursores inactivos por más de 20 s se desvanecen.
 */
import { memo, useEffect, useState, useSyncExternalStore } from 'react'
import { useStore, type ReactFlowState } from '@xyflow/react'
import { readableOn } from '../nodes/safe'
import type { PresenceStore, RemoteCursor } from './PresenceStore'

const IDLE_MS = 20_000

const transformSelector = (s: ReactFlowState) => s.transform

export function RemoteCursors({ presence }: { presence: PresenceStore }) {
  const cursors = useSyncExternalStore(presence.subscribeCursors, presence.getCursors)
  const peers = useSyncExternalStore(presence.subscribePeers, presence.getPeers)
  const [tx, ty, zoom] = useStore(transformSelector)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 2000)
    return () => clearInterval(t)
  }, [])

  if (!cursors.length) return null
  const editing = new Set(peers.filter((p) => p.editing).map((p) => p.clientId))

  return (
    <div className="wz-cursors" aria-hidden="true">
      <div className="wz-cursors-layer" style={{ transform: `translate(${tx}px, ${ty}px) scale(${zoom})` }}>
        {cursors.map((c) => (
          <CursorView key={c.clientId} cursor={c} zoom={zoom} idle={now - c.at > IDLE_MS} typing={editing.has(c.clientId)} />
        ))}
      </div>
    </div>
  )
}

const CursorView = memo(function CursorView({
  cursor,
  zoom,
  idle,
  typing,
}: {
  cursor: RemoteCursor
  zoom: number
  idle: boolean
  typing: boolean
}) {
  return (
    <div
      className="wz-cursor"
      data-idle={idle || undefined}
      style={{
        transform: `translate(${cursor.x}px, ${cursor.y}px)`,
        ['--c' as string]: cursor.user.color,
        ['--on' as string]: readableOn(cursor.user.color),
      }}
    >
      <div className="wz-cursor-inner" style={{ transform: `scale(${1 / zoom})` }}>
        <svg width="22" height="22" viewBox="0 0 24 24" className="wz-cursor-arrow">
          <path
            d="M4.5 2.8 19.6 11c.9.5.8 1.8-.2 2.1l-6.1 1.8-2.9 5.7c-.5.9-1.8.8-2.1-.2L3 4.3c-.3-1 .7-1.9 1.5-1.5Z"
            fill="var(--c)"
            stroke="white"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
        <span className="wz-cursor-label">
          {cursor.user.name}
          {typing ? <span className="wz-cursor-typing"> · escribiendo…</span> : null}
        </span>
      </div>
    </div>
  )
})
