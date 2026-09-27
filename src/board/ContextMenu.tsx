/**
 * Menú contextual (clic derecho) para nodos, conexiones, selección múltiple y lienzo.
 * Usa Radix DropdownMenu anclado a un "disparador" invisible en la posición del puntero.
 */
import type { ReactNode } from 'react'
import * as DM from '@radix-ui/react-dropdown-menu'
import {
  ArrowLeftRight,
  BringToFront,
  ChevronRight,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Focus,
  Maximize,
  PenLine,
  Scissors,
  SendToBack,
  SquareDashed,
  Trash,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react'
import type { EdgeKind } from '@shared/types'
import { KIND_DEFAULT_ACCENT, NOTE_VARIANT_ACCENT } from '@shared/defaults'
import { cn } from '@/lib/cn'
import { Kbd } from '@/ui'
import { ACCENT_HEX, EDGE_KIND_META, EDGE_KIND_ORDER, KIND_META, VARIANT_META } from './catalog'
import { useBoard } from './BoardContext'
import { useBoardInternals } from './internals'
import { useCanvasUi, type ContextMenuTarget, type CreateSpec } from './canvasUi'
import { useCommands } from './useCommands'
import { EdgeKindPreview } from './Toolbar'
import { MOD } from './utils'
import { maybeKey } from './nodes/safe'

const ITEM =
  'flex h-9 cursor-default select-none items-center gap-2.5 rounded-lg px-2.5 text-sm outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-40'

function Item({
  icon: Icon,
  children,
  shortcut,
  danger,
  disabled,
  onSelect,
}: {
  icon?: LucideIcon
  children: ReactNode
  shortcut?: string
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <DM.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        ITEM,
        danger ? 'text-danger data-[highlighted]:bg-[color-mix(in_oklab,var(--danger)_14%,transparent)]' : 'text-fg data-[highlighted]:bg-surface-2',
      )}
    >
      {Icon ? <Icon size={15} className={danger ? '' : 'text-muted'} /> : null}
      <span className="flex-1 truncate">{children}</span>
      {shortcut ? <Kbd>{shortcut}</Kbd> : null}
    </DM.Item>
  )
}

function Sep() {
  return <DM.Separator className="-mx-1.5 my-1.5 h-px bg-line" />
}

function Label({ children }: { children: ReactNode }) {
  return <DM.Label className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-subtle">{children}</DM.Label>
}

function Sub({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <DM.Sub>
      <DM.SubTrigger className={cn(ITEM, 'text-fg data-[highlighted]:bg-surface-2 data-[state=open]:bg-surface-2')}>
        <Icon size={15} className="text-muted" />
        <span className="flex-1">{label}</span>
        <ChevronRight size={14} className="text-subtle" />
      </DM.SubTrigger>
      <DM.Portal>
        <DM.SubContent sideOffset={6} collisionPadding={8} className="glass z-[1001] min-w-[220px] animate-pop-in rounded-xl p-1.5">
          {children}
        </DM.SubContent>
      </DM.Portal>
    </DM.Sub>
  )
}

const CREATE_SPECS: Array<{ spec: CreateSpec; label: string; icon: LucideIcon; color: string }> = [
  { spec: { kind: 'system' }, label: 'Sistema', icon: KIND_META.system.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.system] },
  { spec: { kind: 'note', variant: 'idea' }, label: 'Idea', icon: VARIANT_META.idea.icon, color: ACCENT_HEX[NOTE_VARIANT_ACCENT.idea] },
  { spec: { kind: 'note', variant: 'pregunta' }, label: 'Pregunta', icon: VARIANT_META.pregunta.icon, color: ACCENT_HEX[NOTE_VARIANT_ACCENT.pregunta] },
  { spec: { kind: 'note', variant: 'problema' }, label: 'Problema', icon: VARIANT_META.problema.icon, color: ACCENT_HEX[NOTE_VARIANT_ACCENT.problema] },
  { spec: { kind: 'note', variant: 'decision' }, label: 'Decisión', icon: VARIANT_META.decision.icon, color: ACCENT_HEX[NOTE_VARIANT_ACCENT.decision] },
  { spec: { kind: 'module' }, label: 'Módulo', icon: KIND_META.module.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.module] },
  { spec: { kind: 'actor' }, label: 'Persona', icon: KIND_META.actor.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.actor] },
  { spec: { kind: 'zone' }, label: 'Zona', icon: KIND_META.zone.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.zone] },
  { spec: { kind: 'text' }, label: 'Texto', icon: KIND_META.text.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.text] },
]

export function ContextMenu() {
  const { contextMenu, setContextMenu } = useCanvasUi()
  if (!contextMenu) return null
  return (
    <DM.Root
      key={`${contextMenu.screen.x}:${contextMenu.screen.y}`}
      open
      modal={false}
      onOpenChange={(o) => {
        if (!o) setContextMenu(null)
      }}
    >
      <DM.Trigger asChild>
        <span
          aria-hidden="true"
          style={{ position: 'fixed', left: contextMenu.screen.x, top: contextMenu.screen.y, width: 1, height: 1, pointerEvents: 'none' }}
        />
      </DM.Trigger>
      <DM.Portal>
        <DM.Content
          align="start"
          side="bottom"
          sideOffset={2}
          collisionPadding={10}
          onContextMenu={(e) => e.preventDefault()}
          className="glass z-[1000] min-w-[230px] animate-pop-in rounded-xl p-1.5 text-sm"
        >
          <MenuBody target={contextMenu.target} />
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  )
}

function MenuBody({ target }: { target: ContextMenuTarget }) {
  const cmd = useCommands()
  const { actions, setEditingNodeId } = useBoard()
  const { binding } = useBoardInternals()

  if (target.kind === 'pane') {
    return (
      <>
        <Label>Crear acá</Label>
        {CREATE_SPECS.map((c) => {
          const Icon = c.icon
          return (
            <DM.Item
              key={`${c.spec.kind}-${c.spec.variant ?? ''}`}
              onSelect={() => cmd.createNode(c.spec, target.flow)}
              className={cn(ITEM, 'text-fg data-[highlighted]:bg-surface-2')}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-md" style={{ color: c.color, background: `color-mix(in oklab, ${c.color} 18%, transparent)` }}>
                <Icon size={13} />
              </span>
              <span className="flex-1">{c.label}</span>
            </DM.Item>
          )
        })}
        <Sep />
        <Item icon={ClipboardPaste} shortcut={`${MOD}+V`} onSelect={() => void cmd.pasteFromClipboard(target.flow)}>
          Pegar
        </Item>
        <Item icon={SquareDashed} shortcut={`${MOD}+A`} onSelect={cmd.selectAll}>
          Seleccionar todo
        </Item>
        <Item icon={Maximize} shortcut="⇧1" onSelect={cmd.fitAll}>
          Ajustar a la pantalla
        </Item>
        <Item icon={WandSparkles} onSelect={cmd.autoLayout}>
          Auto-ordenar
        </Item>
      </>
    )
  }

  if (target.kind === 'edge') {
    const edge = binding.getEdges().find((e) => e.id === target.id)
    if (!edge) return <Label>La conexión ya no existe</Label>
    const current: EdgeKind = edge.data?.kind ?? 'relacion'
    return (
      <>
        <Label>Conexión</Label>
        <Sub icon={ArrowLeftRight} label="Tipo de conexión">
          {EDGE_KIND_ORDER.map((k) => (
            <DM.CheckboxItem
              key={k}
              checked={k === current}
              onSelect={() => actions.updateEdgeData(edge.id, { kind: k })}
              className={cn(ITEM, 'h-10 text-fg data-[highlighted]:bg-surface-2 data-[state=checked]:bg-[color-mix(in_oklab,var(--brand)_12%,transparent)]')}
            >
              <EdgeKindPreview kind={k} width={36} />
              <span className="flex-1">{EDGE_KIND_META[k].label}</span>
            </DM.CheckboxItem>
          ))}
        </Sub>
        <Item
          icon={ArrowLeftRight}
          onSelect={() =>
            actions.updateEdge(edge.id, {
              source: edge.target,
              target: edge.source,
              sourceHandle: edge.targetHandle ?? null,
              targetHandle: edge.sourceHandle ?? null,
            })
          }
        >
          Invertir sentido
        </Item>
        <Sep />
        <Item icon={Trash} danger shortcut="Supr" onSelect={() => actions.removeEdges([edge.id])}>
          Eliminar conexión
        </Item>
      </>
    )
  }

  if (target.kind === 'selection') {
    const ids = binding.getSelectedNodeIds()
    return (
      <>
        <Label>{ids.length} elementos</Label>
        <Item icon={CopyPlus} shortcut={`${MOD}+D`} onSelect={cmd.duplicateSelection}>
          Duplicar
        </Item>
        <Item icon={Copy} shortcut={`${MOD}+C`} onSelect={() => void cmd.copySelection()}>
          Copiar
        </Item>
        <Item icon={Scissors} shortcut={`${MOD}+X`} onSelect={() => void cmd.cutSelection()}>
          Cortar
        </Item>
        <Sep />
        <Item icon={WandSparkles} onSelect={cmd.autoLayout}>
          Auto-ordenar selección
        </Item>
        <Item icon={Focus} shortcut="⇧2" onSelect={cmd.fitSelection}>
          Enfocar selección
        </Item>
        <Item icon={BringToFront} onSelect={() => actions.bringToFront(ids)}>
          Traer al frente
        </Item>
        <Item icon={SendToBack} onSelect={() => actions.sendToBack(ids)}>
          Enviar atrás
        </Item>
        <Sep />
        <Item icon={Trash} danger shortcut="Supr" onSelect={cmd.deleteSelection}>
          Eliminar {ids.length} elementos
        </Item>
      </>
    )
  }

  const node = binding.getNodes().find((n) => n.id === target.id)
  if (!node) return <Label>El elemento ya no existe</Label>
  const meta = KIND_META[maybeKey(KIND_META, node.type) ?? 'note']
  return (
    <>
      <Label>{meta.label}</Label>
      <Item icon={PenLine} shortcut="Enter" onSelect={() => setEditingNodeId(node.id)}>
        Editar texto
      </Item>
      <Item icon={CopyPlus} shortcut={`${MOD}+D`} onSelect={() => actions.duplicateNodes([node.id])}>
        Duplicar
      </Item>
      <Item icon={Copy} shortcut={`${MOD}+C`} onSelect={() => void cmd.copySelection()}>
        Copiar
      </Item>
      <Item icon={Focus} shortcut="⇧2" onSelect={() => actions.focusNodes([node.id])}>
        Enfocar
      </Item>
      <Sep />
      <Item icon={BringToFront} onSelect={() => actions.bringToFront([node.id])}>
        Traer al frente
      </Item>
      <Item icon={SendToBack} onSelect={() => actions.sendToBack([node.id])}>
        Enviar atrás
      </Item>
      <Sep />
      <Item icon={Trash} danger shortcut="Supr" onSelect={() => actions.removeNodes([node.id])}>
        Eliminar
      </Item>
    </>
  )
}
