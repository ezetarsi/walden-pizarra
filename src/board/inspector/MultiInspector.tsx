/**
 * Inspector de selección múltiple: resumen, alinear/distribuir (un solo paso de
 * deshacer), color para todos, tipo de conexión para todas, encerrar en zona,
 * duplicar, orden y eliminar.
 */
import { useCallback, type CSSProperties } from 'react'
import { useStore, type InternalNode, type ReactFlowState } from '@xyflow/react'
import { toast } from 'sonner'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  BringToFront,
  Copy,
  Frame,
  Layers,
  Palette,
  SendToBack,
  Spline,
  Trash,
  type LucideIcon,
} from 'lucide-react'
import type { Accent, EdgeData, EdgeKind, NodeKind, WNodeData } from '@shared/types'
import { DEFAULT_NODE_SIZE } from '@shared/defaults'
import { LOCAL_ORIGIN } from '@shared/yboard'
import { ACCENT_HEX, EDGE_KIND_META, KIND_META, KIND_ORDER } from '../catalog'
import { useBoard } from '../BoardContext'
import { maybeKey } from '../nodes/safe'
import type { WFlowNode } from '../flowTypes'
import { Button, IconButton, Tooltip } from '@/ui'
import { plural } from '@/lib/format'
import { AccentPicker } from './AccentPicker'
import { alignBoxes, boundsOf, distributeBoxes, type AlignMode, type Box, type PositionPatch } from './align'
import { EdgeKindPicker } from './EdgeKindPicker'
import { FieldBlock, Section } from './primitives'
import { shallowListEqual, useWaldenStoreApi } from './useSelection'
import { MOD_KEY } from './utils'
import { ViewHeader, ViewShell } from './ViewChrome'

type ItemInfo<K extends string> = { id: string; kind: K | null; accent: Accent | null }

const KIND_PLURAL: Record<NodeKind, [string, string]> = {
  system: ['sistema', 'sistemas'],
  note: ['nota', 'notas'],
  module: ['módulo', 'módulos'],
  actor: ['persona', 'personas'],
  zone: ['zona', 'zonas'],
  text: ['texto', 'textos'],
}

function boxOf(n: InternalNode<WFlowNode>): Box {
  const d = DEFAULT_NODE_SIZE[n.type] ?? DEFAULT_NODE_SIZE.note
  return {
    id: n.id,
    x: n.position.x,
    y: n.position.y,
    w: n.measured.width ?? n.width ?? d.w,
    h: n.measured.height ?? n.height ?? d.h,
  }
}

const ALIGN_H: Array<{ mode: AlignMode; label: string; icon: LucideIcon }> = [
  { mode: 'left', label: 'Alinear a la izquierda', icon: AlignStartVertical },
  { mode: 'center', label: 'Centrar horizontalmente', icon: AlignCenterVertical },
  { mode: 'right', label: 'Alinear a la derecha', icon: AlignEndVertical },
]
const ALIGN_V: Array<{ mode: AlignMode; label: string; icon: LucideIcon }> = [
  { mode: 'top', label: 'Alinear arriba', icon: AlignStartHorizontal },
  { mode: 'middle', label: 'Centrar verticalmente', icon: AlignCenterHorizontal },
  { mode: 'bottom', label: 'Alinear abajo', icon: AlignEndHorizontal },
]

export function MultiInspector({ nodeIds, edgeIds }: { nodeIds: string[]; edgeIds: string[] }) {
  const { actions, doc } = useBoard()
  const store = useWaldenStoreApi()

  const nodes = useStore(
    useCallback(
      (s: ReactFlowState): ItemInfo<NodeKind>[] =>
        nodeIds.map((id) => {
          const d = s.nodeLookup.get(id)?.data as Partial<WNodeData> | undefined
          // Datos crudos del documento: solo claves válidas del catálogo.
          return { id, kind: maybeKey(KIND_META, d?.kind) ?? null, accent: maybeKey(ACCENT_HEX, d?.accent) ?? null }
        }),
      [nodeIds],
    ),
    shallowListEqual,
  )
  const edges = useStore(
    useCallback(
      (s: ReactFlowState): ItemInfo<EdgeKind>[] =>
        edgeIds.map((id) => {
          const d = s.edgeLookup.get(id)?.data as Partial<EdgeData> | undefined
          return { id, kind: maybeKey(EDGE_KIND_META, d?.kind) ?? null, accent: maybeKey(ACCENT_HEX, d?.accent) ?? null }
        }),
      [edgeIds],
    ),
    shallowListEqual,
  )

  const total = nodes.length + edges.length
  const zoneCount = nodes.filter((n) => n.kind === 'zone').length
  const nonZoneCount = nodes.length - zoneCount
  // Si hay al menos 2 nodos comunes, las zonas no se alinean (moverían su marco sin el contenido).
  const alignableCount = nonZoneCount >= 2 ? nonZoneCount : nodes.length
  const zonesExcluded = nonZoneCount >= 2 && zoneCount > 0

  // Color común (o "mixed").
  const accents = [...nodes, ...edges].map((i) => i.accent)
  const firstAccent = accents[0] ?? null
  const accentValue: Accent | undefined | 'mixed' = accents.every((a) => a === firstAccent)
    ? (firstAccent ?? undefined)
    : 'mixed'
  const edgeKinds = new Set(edges.map((e) => e.kind))
  const commonEdgeKind = edgeKinds.size === 1 ? [...edgeKinds][0] ?? null : null

  const alignableBoxes = (): Box[] => {
    const { nodeLookup } = store.getState()
    const all = nodeIds.map((id) => nodeLookup.get(id)).filter((n): n is InternalNode<WFlowNode> => !!n)
    const regular = all.filter((n) => n.type !== 'zone')
    return (regular.length >= 2 ? regular : all).map(boxOf)
  }
  const apply = (patches: PositionPatch[]) => {
    if (!patches.length) return
    actions.updateNodes(patches.map((p) => ({ id: p.id, patch: { position: { x: p.x, y: p.y } } })))
  }

  // Una sola transacción → un solo paso de deshacer para todo el cambio.
  const setAccent = (accent: Accent | undefined) => {
    doc.transact(() => {
      for (const n of nodes) actions.updateNodeData(n.id, { accent })
      for (const e of edges) actions.updateEdgeData(e.id, { accent })
    }, LOCAL_ORIGIN)
  }
  const setEdgeKind = (kind: EdgeKind) => {
    doc.transact(() => {
      for (const e of edges) actions.updateEdgeData(e.id, { kind })
    }, LOCAL_ORIGIN)
  }
  // duplicateNodes deja seleccionadas las copias.
  const duplicate = () => void actions.duplicateNodes(nodeIds)
  const wrapInZone = () => {
    const { nodeLookup } = store.getState()
    const boxes = nodeIds
      .map((id) => nodeLookup.get(id))
      .filter((n): n is InternalNode<WFlowNode> => !!n && n.type !== 'zone')
      .map(boxOf)
    const b = boundsOf(boxes)
    if (!b) return
    const PAD = 44
    const HEAD = 64
    actions.addNode(
      'zone',
      { x: b.x - PAD, y: b.y - PAD - HEAD },
      { width: Math.round(b.w + PAD * 2), height: Math.round(b.h + PAD * 2 + HEAD) },
    )
  }
  const removeAll = () => {
    const n = total
    // removeNodes ya borra las conexiones de esos nodos: solo hace falta borrar aparte las "sueltas".
    const nodeSet = new Set(nodeIds)
    const { edgeLookup } = store.getState()
    const loose = edgeIds.filter((eid) => {
      const e = edgeLookup.get(eid)
      return !!e && !nodeSet.has(e.source) && !nodeSet.has(e.target)
    })
    actions.removeElements(nodeIds, loose)
    toast(`Eliminaste ${plural(n, 'elemento', 'elementos')}`, {
      action: {
        label: 'Deshacer',
        onClick: () => actions.undo(),
      },
    })
  }

  // Resumen por tipo: "2 sistemas · 1 nota · 3 conexiones"
  const byKind = KIND_ORDER.map((k) => ({ k, n: nodes.filter((x) => x.kind === k).length })).filter((x) => x.n > 0)

  return (
    <ViewShell
      accent={firstAccent && accentValue !== 'mixed' ? ACCENT_HEX[firstAccent] : 'var(--brand)'}
      header={
        <ViewHeader
          icon={Layers}
          tileClassName="wi-kind-tile-brand"
          eyebrow="Selección múltiple"
          title={plural(total, 'elemento seleccionado', 'elementos seleccionados')}
        >
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Resumen de la selección">
            {byKind.map(({ k, n }) => {
              const Icon = KIND_META[k].icon
              return (
                <li
                  key={k}
                  className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2 text-[11.5px] font-medium text-muted"
                >
                  <Icon size={12} aria-hidden="true" />
                  {n} {KIND_PLURAL[k][n === 1 ? 0 : 1]}
                </li>
              )
            })}
            {edges.length ? (
              <li className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2 text-[11.5px] font-medium text-muted">
                <Spline size={12} aria-hidden="true" />
                {plural(edges.length, 'conexión', 'conexiones')}
              </li>
            ) : null}
          </ul>
        </ViewHeader>
      }
      footer={
        <>
          {nodes.length ? (
            <>
              <IconButton icon={Copy} label="Duplicar" shortcut={`${MOD_KEY}+D`} onClick={duplicate} />
              <IconButton icon={BringToFront} label="Traer al frente" onClick={() => actions.bringToFront(nodeIds)} />
              <IconButton icon={SendToBack} label="Enviar atrás" onClick={() => actions.sendToBack(nodeIds)} />
            </>
          ) : null}
          <span className="flex-1" />
          <Button
            variant="ghost"
            size="sm"
            icon={Trash}
            onClick={removeAll}
            className="text-danger hover:bg-[color-mix(in_oklab,var(--danger)_12%,transparent)] hover:text-danger"
          >
            {total > 1 ? 'Eliminar todo' : 'Eliminar'}
          </Button>
        </>
      }
    >
      {nodes.length >= 2 ? (
        <Section id="multi-alinear" title="Alinear y distribuir" icon={AlignCenterVertical}>
          <FieldBlock label="Alinear">
            <div className="flex gap-2">
              <ActionGroup
                label="Alinear horizontalmente"
                items={ALIGN_H.map((a) => ({ ...a, onClick: () => apply(alignBoxes(alignableBoxes(), a.mode)) }))}
              />
              <ActionGroup
                label="Alinear verticalmente"
                items={ALIGN_V.map((a) => ({ ...a, onClick: () => apply(alignBoxes(alignableBoxes(), a.mode)) }))}
              />
            </div>
          </FieldBlock>
          <FieldBlock
            label="Distribuir"
            hint={
              alignableCount < 3
                ? 'Elegí 3 o más elementos para repartir el espacio.'
                : zonesExcluded
                  ? 'Las zonas se quedan quietas: solo se acomoda lo de adentro.'
                  : 'Deja el mismo espacio entre cada elemento.'
            }
          >
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={AlignHorizontalSpaceAround}
                disabled={alignableCount < 3}
                onClick={() => apply(distributeBoxes(alignableBoxes(), 'h'))}
              >
                Horizontal
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon={AlignVerticalSpaceAround}
                disabled={alignableCount < 3}
                onClick={() => apply(distributeBoxes(alignableBoxes(), 'v'))}
              >
                Vertical
              </Button>
            </div>
          </FieldBlock>
        </Section>
      ) : null}

      <Section id="multi-color" title={total > 1 ? 'Color para todos' : 'Color'} icon={Palette}>
        <AccentPicker value={accentValue} autoAccent="violet" onChange={setAccent} />
      </Section>

      {edges.length ? (
        <Section id="multi-conexiones" title="Tipo de conexión" icon={Spline}>
          <EdgeKindPicker compact value={commonEdgeKind} onChange={setEdgeKind} />
          {commonEdgeKind === null && edges.length > 1 ? (
            <p className="text-[11.5px] text-subtle">Hay conexiones de distintos tipos. Elegí uno para todas.</p>
          ) : null}
        </Section>
      ) : null}

      {nonZoneCount >= 1 ? (
        <Section id="multi-agrupar" title="Agrupar" icon={Frame}>
          <button
            type="button"
            onClick={wrapInZone}
            className="group flex items-center gap-3 rounded-xl border border-dashed border-line-strong p-3 text-left transition-colors hover:border-[color-mix(in_oklab,var(--brand)_55%,transparent)] hover:bg-surface-2"
          >
            <span
              className="wi-kind-tile wi-kind-tile-sm transition-transform group-hover:scale-105"
              style={{ '--c': ACCENT_HEX.slate } as CSSProperties}
            >
              <Frame size={16} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-fg">Encerrar en una zona</span>
              <span className="block text-[11.5px] leading-snug text-subtle">
                Crea un marco alrededor para agruparlos y presentarlos juntos.
              </span>
            </span>
          </button>
        </Section>
      ) : null}
    </ViewShell>
  )
}

function ActionGroup({
  label,
  items,
}: {
  label: string
  items: Array<{ mode: string; label: string; icon: LucideIcon; onClick: () => void }>
}) {
  return (
    <div role="group" aria-label={label} className="wi-seg flex-1">
      {items.map(({ mode, label: l, icon: Icon, onClick }) => (
        <Tooltip key={mode} content={l}>
          <button type="button" aria-label={l} onClick={onClick} className="wi-seg-btn">
            <Icon size={16} aria-hidden="true" />
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
