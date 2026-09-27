/**
 * Inspector de un nodo: contenido, campos por tipo, apariencia, organización,
 * votos/comentarios, metadatos y acciones.
 */
import { useCallback, useId, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { toast } from 'sonner'
import {
  Boxes,
  BringToFront,
  CircleDot,
  ClipboardList,
  Copy,
  ExternalLink,
  LocateFixed,
  MessageSquare,
  Minus,
  Palette,
  PencilLine,
  Plus,
  Presentation,
  Puzzle,
  SendToBack,
  StickyNote,
  Trash,
  TrendingUp,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import {
  NOTE_VARIANTS,
  PRIORITIES,
  TEXT_SIZES,
  type ActorData,
  type ModuleData,
  type NodeKind,
  type NoteData,
  type Priority,
  type SystemData,
  type TextSize,
  type WNodeData,
  type ZoneData,
} from '@shared/types'
import { DEFAULT_TITLES, NOTE_VARIANT_ACCENT, resolveAccent } from '@shared/defaults'
import {
  ACCENT_HEX,
  ICONS,
  KIND_META,
  PRIORITY_META,
  STATUS_META,
  TEXT_SIZE_META,
  VARIANT_META,
} from '../catalog'
import { useBoard } from '../BoardContext'
import { own, ownList } from '../nodes/safe'
import { Button, IconButton, Tooltip } from '@/ui'
import { cn } from '@/lib/cn'
import { AccentPicker } from './AccentPicker'
import { Comments, Votes } from './Conversation'
import { IconPicker } from './IconPicker'
import { DraftInput, DraftTextarea, FieldBlock, Section, SegPicker, type SegOption } from './primitives'
import { StatusPicker } from './StatusPicker'
import { TagInput } from './TagInput'
import { useDraft } from './useDraft'
import { UserSelect } from './UserSelect'
import { collectStrings, useNodeData, useWaldenStoreApi, useZonePosition } from './useSelection'
import { MOD_KEY, safeHref, truncate, userOrGhost } from './utils'
import { MetaInfo, PresenceStrip, ViewHeader, ViewShell } from './ViewChrome'

type Patch = Partial<Record<string, unknown>>

const TITLE_COPY: Record<NodeKind, { label: string; placeholder: string }> = {
  system: { label: 'Nombre del sistema', placeholder: 'Ej.: ECOMAP, Mercado Libre…' },
  note: { label: 'Título', placeholder: '¿Qué querés anotar?' },
  module: { label: 'Nombre del módulo', placeholder: 'Ej.: Facturación electrónica' },
  actor: { label: 'Nombre', placeholder: 'Ej.: Depósito, Clientes mayoristas' },
  zone: { label: 'Título de la zona', placeholder: 'Ej.: Hoy, Fase 1, Mañana…' },
  text: { label: 'Texto', placeholder: 'Escribí un título…' },
}

/** Mantiene el último valor definido (para que el panel no quede vacío mientras se anima su salida). */
function useLastDefined<T>(value: T | undefined): T | undefined {
  const [last, setLast] = useState(value)
  if (value !== undefined && value !== last) setLast(value)
  return value ?? last
}

function headerIcon(data: WNodeData): LucideIcon {
  switch (data.kind) {
    case 'system':
      return ICONS[data.icon ?? 'Boxes']
    case 'module':
      return ICONS[data.icon ?? 'Puzzle']
    case 'note':
      return VARIANT_META[data.variant].icon
    default:
      return KIND_META[data.kind].icon
  }
}

export function NodeInspector({ id }: { id: string }) {
  const live = useNodeData(id)
  const data = useLastDefined(live)
  if (!data) return null
  return <NodeInspectorBody id={id} data={data} />
}

function NodeInspectorBody({ id, data }: { id: string; data: WNodeData }) {
  const { actions, usersById, me, remoteSelections, remoteEditing } = useBoard()
  const accent = resolveAccent(data)
  const autoAccent = resolveAccent({ ...data, accent: undefined })
  const hex = ACCENT_HEX[accent]
  const kind = data.kind
  const patch = useCallback((p: Patch) => actions.updateNodeData(id, p), [actions, id])
  const titleId = useId()
  const descId = useId()

  const whoName = (uid: string | undefined) => (uid ? (uid === me.id ? 'vos' : userOrGhost(usersById, uid).displayName) : null)

  // duplicateNodes deja seleccionada la copia (el inspector pasa a mostrarla).
  const duplicate = () => void actions.duplicateNodes([id])
  const remove = () => {
    const title = data.title.trim()
    actions.removeNodes([id])
    toast(title ? `Eliminaste «${truncate(title, 36)}»` : 'Elemento eliminado', {
      action: { label: 'Deshacer', onClick: () => actions.undo() },
    })
  }

  const eyebrow = (
    <>
      <span>{KIND_META[kind].label}</span>
      {data.kind === 'system' ? (
        <StatusChip status={data.status} />
      ) : data.kind === 'note' ? (
        <span className="text-subtle">· {VARIANT_META[data.variant].label}</span>
      ) : data.kind === 'module' && data.progress !== undefined ? (
        <span className="tabular-nums text-subtle">· {data.progress}%</span>
      ) : null}
    </>
  )

  const commentCount = data.comments?.length ?? 0
  const voteCount = data.votes?.length ?? 0

  return (
    <ViewShell
      accent={hex}
      header={
        <ViewHeader
          icon={headerIcon(data)}
          eyebrow={eyebrow}
          title={data.title.trim() || <span className="text-subtle">Sin título</span>}
          actions={
            <IconButton icon={LocateFixed} label="Centrar en pantalla" tooltipSide="bottom" onClick={() => actions.focusNodes([id])} />
          }
        >
          <PresenceStrip viewers={ownList(remoteSelections, id) ?? []} editors={ownList(remoteEditing, id) ?? []} />
        </ViewHeader>
      }
      footer={
        <>
          <IconButton icon={Copy} label="Duplicar" shortcut={`${MOD_KEY}+D`} onClick={duplicate} />
          <IconButton icon={BringToFront} label="Traer al frente" onClick={() => actions.bringToFront([id])} />
          <IconButton icon={SendToBack} label="Enviar atrás" onClick={() => actions.sendToBack([id])} />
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
      <Section id="contenido" title="Contenido" icon={PencilLine}>
        <FieldBlock label={TITLE_COPY[kind].label} htmlFor={titleId}>
          <DraftInput
            id={titleId}
            value={data.title}
            onCommit={(v) => patch({ title: v })}
            placeholder={TITLE_COPY[kind].placeholder}
          />
        </FieldBlock>
        {data.kind === 'text' ? (
          <FieldBlock label="Tamaño">
            <SegPicker<TextSize>
              ariaLabel="Tamaño del texto"
              value={data.size}
              onChange={(size) => patch({ size })}
              options={TEXT_SIZES.map((s) => ({ value: s, label: TEXT_SIZE_META[s].label }))}
            />
          </FieldBlock>
        ) : (
          <FieldBlock
            label="Descripción"
            htmlFor={descId}
            hint={<>Empezá una línea con «- » para hacer una lista.</>}
          >
            <DraftTextarea
              id={descId}
              value={data.description ?? ''}
              onCommit={(v) => patch({ description: v || undefined })}
              placeholder="Contá un poco más…"
            />
          </FieldBlock>
        )}
      </Section>

      {data.kind === 'system' ? <SystemSections data={data} hex={hex} patch={patch} /> : null}
      {data.kind === 'note' ? <NoteSection data={data} patch={patch} /> : null}
      {data.kind === 'module' ? <ModuleSection data={data} hex={hex} patch={patch} /> : null}
      {data.kind === 'actor' ? <ActorSection data={data} patch={patch} /> : null}
      {data.kind === 'zone' ? <ZoneSection id={id} data={data} patch={patch} /> : null}

      <Section id="apariencia" title="Color" icon={Palette}>
        <AccentPicker value={data.accent} autoAccent={autoAccent} onChange={(a) => patch({ accent: a })} />
      </Section>

      {kind !== 'text' ? <OrganizationSection data={data} hex={hex} patch={patch} /> : null}

      {kind !== 'text' ? (
        <Section
          id="conversacion"
          title="Votos y comentarios"
          icon={MessageSquare}
          aside={
            voteCount || commentCount ? (
              <span className="rounded-full bg-surface-3 px-1.5 py-px text-[10.5px] font-semibold tabular-nums text-muted">
                {voteCount ? `👍 ${voteCount}` : ''}
                {voteCount && commentCount ? ' · ' : ''}
                {commentCount ? `💬 ${commentCount}` : ''}
              </span>
            ) : null
          }
        >
          <Votes nodeId={id} votes={data.votes ?? []} color={hex} />
          <Comments nodeId={id} comments={data.comments ?? []} />
        </Section>
      ) : null}

      <MetaInfo
        rows={[
          { label: 'Creado', who: whoName(data.createdBy), when: data.createdAt },
          { label: 'Editado', who: whoName(data.updatedBy), when: data.updatedAt },
        ]}
      />
    </ViewShell>
  )
}

function StatusChip({ status }: { status: SystemData['status'] }) {
  const m = STATUS_META[status]
  return (
    <span
      className="inline-flex items-center gap-1 normal-case tracking-normal text-muted"
      style={{ '--c': ACCENT_HEX[m.accent] } as CSSProperties}
    >
      <span className={cn('wi-dot wi-dot-sm', m.dashed && 'wi-dot-dashed')} aria-hidden="true" />
      <span className="text-[11px] font-medium">{m.label}</span>
    </span>
  )
}

// ───────────────────────────── Sistema ─────────────────────────────

function SystemSections({ data, hex, patch }: { data: SystemData; hex: string; patch: (p: Patch) => void }) {
  const store = useWaldenStoreApi()
  const suggest = useCallback(
    () => collectStrings(store.getState().nodes, (d) => (d.kind === 'system' ? d.capabilities : undefined)),
    [store],
  )
  return (
    <>
      <Section id="estado" title="Estado" icon={CircleDot}>
        <StatusPicker value={data.status} onChange={(status) => patch({ status })} />
      </Section>
      <Section id="sistema" title="Ícono y capacidades" icon={Boxes}>
        <FieldBlock label="Ícono">
          <IconPicker value={data.icon} fallback="Boxes" color={hex} onChange={(icon) => patch({ icon })} />
        </FieldBlock>
        <FieldBlock
          label="Capacidades"
          aside={data.capabilities?.length ? <span className="tabular-nums">{data.capabilities.length}</span> : null}
          hint="Qué hace este sistema: pedidos, stock, facturación…"
        >
          <TagInput
            value={data.capabilities ?? []}
            onChange={(capabilities) => patch({ capabilities })}
            color={hex}
            ariaLabel="Agregar capacidad"
            placeholder="Ej.: Stock, Pedidos, Facturación"
            getSuggestions={suggest}
          />
        </FieldBlock>
      </Section>
    </>
  )
}

// ───────────────────────────── Nota ─────────────────────────────

function NoteSection({ data, patch }: { data: NoteData; patch: (p: Patch) => void }) {
  return (
    <Section id="nota" title="Tipo de nota" icon={StickyNote}>
      <div role="radiogroup" aria-label="Tipo de nota" className="flex flex-wrap gap-1.5">
        {NOTE_VARIANTS.map((v) => {
          const m = VARIANT_META[v]
          const Icon = m.icon
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={data.variant === v}
              tabIndex={data.variant === v ? 0 : -1}
              onClick={() => patch({ variant: v })}
              className="wi-option h-9 flex-auto justify-center"
              style={{ '--c': ACCENT_HEX[NOTE_VARIANT_ACCENT[v]] } as CSSProperties}
            >
              <Icon size={14} className="shrink-0 text-[var(--c)]" aria-hidden="true" />
              <span className="whitespace-nowrap text-[12.5px] font-medium">{m.label}</span>
            </button>
          )
        })}
      </div>
      {data.accent ? (
        <p className="text-[11.5px] leading-snug text-subtle">
          Esta nota tiene un color elegido a mano. Poné el color en «Automático» para que siga al tipo.
        </p>
      ) : null}
    </Section>
  )
}

// ───────────────────────────── Módulo ─────────────────────────────

function ModuleSection({ data, hex, patch }: { data: ModuleData; hex: string; patch: (p: Patch) => void }) {
  return (
    <Section id="modulo" title="Módulo" icon={Puzzle}>
      <FieldBlock label="Ícono">
        <IconPicker value={data.icon} fallback="Puzzle" color={hex} onChange={(icon) => patch({ icon })} />
      </FieldBlock>
      <ProgressField value={data.progress} color={hex} onChange={(progress) => patch({ progress })} />
    </Section>
  )
}

function ProgressField({
  value,
  color,
  onChange,
}: {
  value: number | undefined
  color: string
  onChange: (v: number | undefined) => void
}) {
  const d = useDraft<number>(value ?? 0, (v) => onChange(v), 120)
  const inputId = useId()
  if (value === undefined) {
    return (
      <FieldBlock label="Avance">
        <button
          type="button"
          onClick={() => onChange(0)}
          className="flex h-10 items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong text-[12.5px] font-medium text-muted transition-colors hover:border-[color-mix(in_oklab,var(--wi-accent)_60%,transparent)] hover:bg-surface-2 hover:text-fg"
        >
          <TrendingUp size={14} aria-hidden="true" />
          Seguir el avance
        </button>
      </FieldBlock>
    )
  }
  const pct = Math.max(0, Math.min(100, Math.round(d.value)))
  return (
    <FieldBlock
      label="Avance"
      htmlFor={inputId}
      aside={
        <>
          <span className="text-[12.5px] font-semibold tabular-nums text-fg">{pct}%</span>
          <IconButton icon={X} label="Quitar avance" size="xs" tooltipSide="left" onClick={() => onChange(undefined)} />
        </>
      }
    >
      <input
        id={inputId}
        type="range"
        min={0}
        max={100}
        step={5}
        value={pct}
        onChange={(e) => d.set(Number(e.target.value))}
        onFocus={d.onFocus}
        onBlur={d.onBlur}
        onPointerUp={d.flush}
        aria-valuetext={`${pct} por ciento`}
        className="wi-range"
        style={{ '--c': color, '--p': `${pct}%` } as CSSProperties}
      />
      <div className="flex justify-between text-[10.5px] text-subtle" aria-hidden="true">
        <span>Sin empezar</span>
        <span>A mitad</span>
        <span>Listo</span>
      </div>
    </FieldBlock>
  )
}

// ───────────────────────────── Persona ─────────────────────────────

function ActorSection({ data, patch }: { data: ActorData; patch: (p: Patch) => void }) {
  const { users, usersById } = useBoard()
  const roleId = useId()
  // Al vincular, nombre y rol siguen al usuario si estaban vacíos, por defecto o eran los del usuario anterior.
  const linkUser = (uid: string | undefined) => {
    const p: Patch = { userId: uid }
    const u = own(usersById, uid)
    const prev = own(usersById, data.userId)
    if (u) {
      const t = data.title.trim()
      if (!t || t === DEFAULT_TITLES.actor || (prev && t === prev.displayName)) p.title = u.displayName
      const r = data.role?.trim() ?? ''
      if (u.role && (!r || (prev && r === prev.role))) p.role = u.role
    }
    patch(p)
  }
  return (
    <Section id="persona" title="Persona" icon={UserRound}>
      <FieldBlock label="Rol" htmlFor={roleId}>
        <DraftInput
          id={roleId}
          value={data.role ?? ''}
          onCommit={(v) => patch({ role: v || undefined })}
          placeholder="Ej.: Depósito, Compras, Cliente mayorista"
        />
      </FieldBlock>
      <FieldBlock label="Usuario de la pizarra" hint="Vinculala a una persona real para usar su avatar y su color.">
        <UserSelect
          users={users}
          value={data.userId}
          onChange={linkUser}
          placeholder="Sin vincular"
          noneLabel="Desvincular"
          ariaLabel="Usuario vinculado"
        />
      </FieldBlock>
    </Section>
  )
}

// ───────────────────────────── Zona ─────────────────────────────

function ZoneSection({ id, data, patch }: { id: string; data: ZoneData; patch: (p: Patch) => void }) {
  const position = useZonePosition(id)
  const inputId = useId()
  const order = data.order
  const setOrder = (n: number | undefined) => patch({ order: n === undefined ? undefined : Math.max(1, Math.min(999, n)) })
  const d = useDraft(order === undefined ? '' : String(order), (s) => {
    const n = Number.parseInt(s, 10)
    setOrder(Number.isFinite(n) && n > 0 ? n : undefined)
  })
  const base = order ?? (position ? position.index + 1 : 1)
  const step = (delta: number) => {
    d.flush()
    setOrder(base + delta)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.currentTarget.blur()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      d.revert()
      e.currentTarget.blur()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      step(e.key === 'ArrowUp' ? 1 : -1)
    }
  }
  return (
    <Section id="presentacion" title="Presentación" icon={Presentation}>
      <FieldBlock
        label="Orden en la presentación"
        htmlFor={inputId}
        hint={
          position
            ? `Se muestra ${position.index + 1}.ª de ${position.total} ${position.total === 1 ? 'zona' : 'zonas'}. Las que no tienen número van al final, por posición.`
            : 'Las zonas se presentan de menor a mayor número.'
        }
      >
        <div className="flex items-center gap-2">
          <div className="wi-seg items-center">
            <button
              type="button"
              className="wi-seg-btn wi-seg-icon"
              aria-label="Presentar antes"
              disabled={base <= 1}
              onClick={() => step(-1)}
            >
              <Minus size={14} aria-hidden="true" />
            </button>
            <input
              id={inputId}
              type="text"
              inputMode="numeric"
              value={d.value}
              onChange={(e) => d.set(e.target.value.replace(/\D/g, '').slice(0, 3))}
              onFocus={d.onFocus}
              onBlur={d.onBlur}
              onKeyDown={onKeyDown}
              placeholder="Auto"
              autoComplete="off"
              className="h-[30px] w-14 rounded-lg bg-transparent text-center text-[13px] font-semibold tabular-nums text-fg placeholder:font-medium placeholder:text-subtle"
            />
            <button type="button" className="wi-seg-btn wi-seg-icon" aria-label="Presentar después" onClick={() => step(1)}>
              <Plus size={14} aria-hidden="true" />
            </button>
          </div>
          {order !== undefined ? (
            <Button variant="ghost" size="sm" onClick={() => setOrder(undefined)}>
              Automático
            </Button>
          ) : null}
        </div>
      </FieldBlock>
    </Section>
  )
}

// ───────────────────────────── Organización ─────────────────────────────

const PRIORITY_OPTIONS: SegOption<Priority | 'none'>[] = [
  { value: 'none', label: 'Ninguna', title: 'Sin prioridad' },
  ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label, dot: ACCENT_HEX[PRIORITY_META[p].accent] })),
]

function OrganizationSection({ data, hex, patch }: { data: WNodeData; hex: string; patch: (p: Patch) => void }) {
  const { users } = useBoard()
  const store = useWaldenStoreApi()
  const linkId = useId()
  const suggestTags = useCallback(() => collectStrings(store.getState().nodes, (d) => d.tags), [store])
  const href = safeHref(data.link)
  return (
    <Section id="organizacion" title="Organización" icon={ClipboardList}>
      <FieldBlock label="Etiquetas">
        <TagInput
          value={data.tags ?? []}
          onChange={(tags) => patch({ tags: tags.length ? tags : undefined })}
          color={hex}
          ariaLabel="Agregar etiqueta"
          placeholder="Ej.: fase 1, urgente…"
          getSuggestions={suggestTags}
        />
      </FieldBlock>
      <FieldBlock label="Prioridad">
        <SegPicker<Priority | 'none'>
          ariaLabel="Prioridad"
          value={data.priority ?? 'none'}
          onChange={(p) => patch({ priority: p === 'none' ? undefined : p })}
          options={PRIORITY_OPTIONS}
        />
      </FieldBlock>
      <FieldBlock label="Responsable">
        <UserSelect
          users={users}
          value={data.owner}
          onChange={(owner) => patch({ owner })}
          placeholder="Sin responsable"
          noneLabel="Quitar responsable"
          ariaLabel="Responsable"
        />
      </FieldBlock>
      <FieldBlock
        label="Link"
        htmlFor={linkId}
        hint={href ? <span className="truncate">Se abre {new URL(href).hostname}</span> : 'Documento, planilla, ticket…'}
      >
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <DraftInput
              id={linkId}
              type="url"
              inputMode="url"
              value={data.link ?? ''}
              onCommit={(v) => patch({ link: v.trim() || undefined })}
              placeholder="https://…"
              maxLength={2000}
            />
          </div>
          {href ? (
            <Tooltip content="Abrir en una pestaña nueva">
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Abrir link en una pestaña nueva"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-line bg-surface-2 text-muted transition-colors hover:border-line-strong hover:bg-surface-3 hover:text-fg"
              >
                <ExternalLink size={15} aria-hidden="true" />
              </a>
            </Tooltip>
          ) : null}
        </div>
      </FieldBlock>
    </Section>
  )
}
