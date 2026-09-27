/**
 * Inspector de una conexión: tipo (con vista previa del trazo), etiqueta, nota,
 * trazado, color, invertir sentido y eliminar.
 */
import { useId, useState, type CSSProperties } from 'react'
import { toast } from 'sonner'
import { ArrowLeftRight, ArrowRight, Minus, Palette, Repeat2, Spline, TextCursorInput, Trash, Waypoints } from 'lucide-react'
import type { EdgeKind } from '@shared/types'
import { ACCENT_HEX, EDGE_KIND_META, KIND_META } from '../catalog'
import { useBoard } from '../BoardContext'
import { Button, Tooltip } from '@/ui'
import { AccentPicker } from './AccentPicker'
import { EdgeKindPicker, EdgeLinePreview, PathPicker } from './EdgeKindPicker'
import { DraftInput, DraftTextarea, FieldBlock, Section } from './primitives'
import { useEdgeRecord, useNodeLabel, type EdgeRecord } from './useSelection'
import { userOrGhost } from './utils'
import { MetaInfo, ViewHeader, ViewShell } from './ViewChrome'

export function EdgeInspector({ id }: { id: string }) {
  const live = useEdgeRecord(id)
  const [last, setLast] = useState(live)
  if (live && live !== last) setLast(live)
  const edge = live ?? last
  if (!edge) return null
  return <EdgeInspectorBody id={id} edge={edge} />
}

function EdgeInspectorBody({ id, edge }: { id: string; edge: EdgeRecord }) {
  const { actions, usersById, me } = useBoard()
  const { data } = edge
  const meta = EDGE_KIND_META[data.kind]
  const accent = data.accent ?? meta.accent
  const hex = ACCENT_HEX[accent]
  const labelId = useId()
  const noteId = useId()
  const whoName = (uid: string | undefined) => (uid ? (uid === me.id ? 'vos' : userOrGhost(usersById, uid).displayName) : null)

  const setKind = (kind: EdgeKind) => actions.updateEdgeData(id, { kind })
  const invert = () =>
    actions.updateEdge(id, {
      source: edge.target,
      target: edge.source,
      sourceHandle: edge.targetHandle,
      targetHandle: edge.sourceHandle,
    })
  const remove = () => {
    actions.removeEdges([id])
    toast('Conexión eliminada', { action: { label: 'Deshacer', onClick: () => actions.undo() } })
  }

  return (
    <ViewShell
      accent={hex}
      header={
        <ViewHeader icon={Waypoints} eyebrow="Conexión" title={data.label?.trim() || meta.label}>
          <Endpoints edge={edge} hex={hex} />
        </ViewHeader>
      }
      footer={
        <>
          <Button
            variant="ghost"
            size="sm"
            icon={Repeat2}
            onClick={invert}
            title="Cambia origen por destino"
          >
            Invertir sentido
          </Button>
          <span className="flex-1" />
          <Button
            variant="ghost"
            size="sm"
            icon={Trash}
            onClick={remove}
            className="text-danger hover:bg-[color-mix(in_oklab,var(--danger)_12%,transparent)] hover:text-danger"
          >
            Eliminar
          </Button>
        </>
      }
    >
      <Section id="edge-tipo" title="Tipo de conexión" icon={Spline}>
        <EdgeKindPicker value={data.kind} onChange={setKind} />
      </Section>

      <Section id="edge-texto" title="Texto" icon={TextCursorInput}>
        <FieldBlock label="Etiqueta" htmlFor={labelId} hint="Se ve sobre la línea. Ej.: «pedidos», «stock cada 5 min».">
          <DraftInput
            id={labelId}
            value={data.label ?? ''}
            onCommit={(v) => actions.updateEdgeData(id, { label: v || undefined })}
            placeholder="¿Qué viaja por acá?"
            maxLength={80}
          />
        </FieldBlock>
        <FieldBlock label="Nota" htmlFor={noteId}>
          <DraftTextarea
            id={noteId}
            value={data.note ?? ''}
            onCommit={(v) => actions.updateEdgeData(id, { note: v || undefined })}
            placeholder="Detalles de la integración, frecuencia, dudas…"
          />
        </FieldBlock>
      </Section>

      <Section id="edge-estilo" title="Estilo" icon={Palette}>
        <FieldBlock label="Trazado">
          <PathPicker value={data.path ?? 'curva'} onChange={(path) => actions.updateEdgeData(id, { path })} />
        </FieldBlock>
        <FieldBlock label="Color">
          <AccentPicker
            value={data.accent}
            autoAccent={meta.accent}
            onChange={(a) => actions.updateEdgeData(id, { accent: a })}
          />
        </FieldBlock>
      </Section>

      <MetaInfo
        rows={[
          { label: 'Creada', who: whoName(data.createdBy), when: data.createdAt },
          { label: 'Editada', who: whoName(data.updatedBy), when: data.updatedAt },
        ]}
      />
    </ViewShell>
  )
}

/** "Origen → Destino" con los títulos de los nodos (clic = centrar en el lienzo). */
function Endpoints({ edge, hex }: { edge: EdgeRecord; hex: string }) {
  const meta = EDGE_KIND_META[edge.data.kind]
  const Arrow = !meta.arrow ? Minus : meta.bidirectional ? ArrowLeftRight : ArrowRight
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-[color-mix(in_oklab,var(--surface-2)_70%,transparent)] p-2">
      <div className="flex items-center gap-1.5">
        <EndpointPill nodeId={edge.source} role="Origen" />
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
          style={{ background: hex } as CSSProperties}
          aria-label={!meta.arrow ? 'relacionado con' : meta.bidirectional ? 'en ambos sentidos con' : 'hacia'}
          role="img"
        >
          <Arrow size={13} strokeWidth={2.5} aria-hidden="true" />
        </span>
        <EndpointPill nodeId={edge.target} role="Destino" />
      </div>
      <div className="flex items-center gap-2 px-1 text-[11px] text-subtle">
        <EdgeLinePreview kind={edge.data.kind} color={hex} width={44} height={12} />
        <span className="truncate">{meta.hint}</span>
      </div>
    </div>
  )
}

function EndpointPill({ nodeId, role }: { nodeId: string; role: 'Origen' | 'Destino' }) {
  const { actions } = useBoard()
  const label = useNodeLabel(nodeId)
  const Icon = label ? KIND_META[label.kind].icon : Waypoints
  const title = label?.title.trim() || 'Sin título'
  return (
    <Tooltip content={`${role}: ${title} · clic para centrar`}>
      <button
        type="button"
        onClick={() => actions.focusNodes([nodeId])}
        aria-label={`${role}: ${title}. Centrar en el lienzo`}
        className="flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-line bg-surface-solid/60 px-2 text-left transition-colors hover:border-line-strong hover:bg-surface-3"
      >
        <Icon size={13} className="shrink-0 text-muted" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-[9.5px] font-semibold uppercase leading-none tracking-[0.1em] text-subtle">{role}</span>
          <span className="mt-0.5 block truncate text-[12px] font-medium leading-tight text-fg">{title}</span>
        </span>
      </button>
    </Tooltip>
  )
}
