/**
 * Historial de versiones (drawer derecho): guardar versión con nombre, listar
 * versiones (automáticas y manuales) con miniatura, y restaurar (deshacible).
 */
import { WidgetErrorBoundary } from '@/components/ErrorBoundary'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { ArchiveRestore, RotateCcwClock, Save, X } from 'lucide-react'
import type { PreviewShape, SnapshotMeta } from '@shared/types'
import { computePreview, LOCAL_ORIGIN, replaceContent } from '@shared/yboard'
import { api } from '@/lib/api'
import { formatDateTime, plural, timeAgo } from '@/lib/format'
import { Avatar, Badge, Button, ConfirmDialog, IconButton, Input, Spinner } from '@/ui'
import { useBoard } from './BoardContext'
import { useBoardInternals } from './internals'
import { useCanvasUi } from './canvasUi'
import { BoardMiniPreview } from './BoardMiniPreview'

/**
 * Miniaturas ya calculadas (solo las formas, no el contenido completo de cada versión).
 * Tope chico y por pizarra: no crece sin límite mientras la pestaña sigue abierta.
 */
const PREVIEW_CACHE_MAX = 120
const previewCache = new Map<string, PreviewShape[]>()

function cacheKey(boardId: string, id: string): string {
  return `${boardId}:${id}`
}

function getCachedPreview(boardId: string, id: string): PreviewShape[] | undefined {
  const key = cacheKey(boardId, id)
  const hit = previewCache.get(key)
  if (hit) {
    // LRU: lo más usado queda al final.
    previewCache.delete(key)
    previewCache.set(key, hit)
  }
  return hit
}

function setCachedPreview(boardId: string, id: string, shapes: PreviewShape[]): void {
  previewCache.set(cacheKey(boardId, id), shapes)
  while (previewCache.size > PREVIEW_CACHE_MAX) {
    const oldest = previewCache.keys().next().value
    if (oldest === undefined) break
    previewCache.delete(oldest)
  }
}

/** Si el servidor ya manda la miniatura en la lista, la usamos sin descargar la versión entera. */
function serverPreview(snap: SnapshotMeta): PreviewShape[] | null {
  return Array.isArray(snap.preview) ? snap.preview : null
}

async function loadPreview(boardId: string, id: string): Promise<PreviewShape[]> {
  const hit = getCachedPreview(boardId, id)
  if (hit) return hit
  const r = await api.getSnapshot(boardId, id)
  const shapes = computePreview(r.content, 200)
  setCachedPreview(boardId, id, shapes)
  return shapes
}

export function HistoryPanel() {
  const { historyOpen, setHistoryOpen } = useCanvasUi()
  return (
    <AnimatePresence>
      {historyOpen ? (
        <motion.aside
          key="history"
          className="wz-history glass"
          aria-label="Historial de versiones"
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <HistoryBody onClose={() => setHistoryOpen(false)} />
        </motion.aside>
      ) : null}
    </AnimatePresence>
  )
}

function HistoryBody({ onClose }: { onClose: () => void }) {
  const { boardId, usersById, actions } = useBoard()
  const { yboard } = useBoardInternals()
  const [list, setList] = useState<SnapshotMeta[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [saving, setSaving] = useState(false)
  const [restoring, setRestoring] = useState<SnapshotMeta | null>(null)

  const refresh = useCallback(async () => {
    try {
      const r = await api.listSnapshots(boardId)
      setList(r.snapshots)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el historial')
    }
  }, [boardId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const save = async () => {
    setSaving(true)
    try {
      await api.createSnapshot(boardId, label.trim() || undefined)
      setLabel('')
      toast.success('Versión guardada')
      await refresh()
    } catch (err) {
      toast.error('No se pudo guardar la versión', { description: err instanceof Error ? err.message : undefined })
    } finally {
      setSaving(false)
    }
  }

  const restore = async (snap: SnapshotMeta) => {
    try {
      // El contenido completo se descarga solo para restaurar (no se guarda en memoria).
      const { content } = await api.getSnapshot(boardId, snap.id)
      await api.createSnapshot(boardId, 'Antes de restaurar')
      actions.selectNodes([])
      replaceContent(yboard.doc, content, LOCAL_ORIGIN)
      yboard.undoManager.stopCapturing()
      toast.success('Versión restaurada', { description: 'Si te arrepentís, deshacelo con Ctrl+Z.' })
      void refresh()
    } catch (err) {
      toast.error('No se pudo restaurar', { description: err instanceof Error ? err.message : undefined })
      throw err
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_16%,transparent)] text-brand">
          <RotateCcwClock size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold tracking-tight text-fg">Historial</h2>
          <p className="text-xs text-muted">Guardamos una versión automática cada tanto.</p>
        </div>
        <IconButton icon={X} label="Cerrar historial" onClick={onClose} />
      </div>

      <form
        className="flex gap-2 border-b border-line p-3"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={80}
          placeholder="Nombre (ej. Antes de la reunión)"
          aria-label="Nombre de la versión"
          className="h-9"
        />
        <Button type="submit" variant="primary" size="sm" icon={Save} loading={saving} className="h-9 shrink-0">
          Guardar
        </Button>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {/* Encabezado, "Guardar" y la confirmación de restaurar quedan afuera del límite. */}
        <WidgetErrorBoundary label="el historial" resetKey={list} className="m-2">
        {error ? (
          <div className="p-4 text-center text-sm text-muted">
            <p>{error}</p>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => void refresh()}>
              Reintentar
            </Button>
          </div>
        ) : !list ? (
          <div className="flex justify-center p-8 text-muted">
            <Spinner size={20} />
          </div>
        ) : !list.length ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm font-medium text-fg">Todavía no hay versiones</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Guardá una antes de hacer cambios grandes. Igual, cada tanto guardamos una automática.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {list.map((s) => (
              <SnapshotRow
                key={s.id}
                boardId={boardId}
                snap={s}
                author={s.createdBy ? usersById[s.createdBy] : undefined}
                onRestore={() => setRestoring(s)}
              />
            ))}
          </ul>
        )}
        </WidgetErrorBoundary>
      </div>

      <ConfirmDialog
        open={!!restoring}
        onOpenChange={(o) => !o && setRestoring(null)}
        icon={ArchiveRestore}
        title="¿Restaurar esta versión?"
        description={
          restoring
            ? `Vamos a volver a “${restoring.label}” (${formatDateTime(restoring.createdAt)}). Antes guardamos el estado actual como “Antes de restaurar”, y además podés deshacer con Ctrl+Z.`
            : undefined
        }
        confirmLabel="Restaurar"
        onConfirm={async () => {
          if (restoring) await restore(restoring)
        }}
      />
    </>
  )
}

function SnapshotRow({
  boardId,
  snap,
  author,
  onRestore,
}: {
  boardId: string
  snap: SnapshotMeta
  author?: { displayName: string; color: string; initials: string }
  onRestore: () => void
}) {
  const ref = useRef<HTMLLIElement>(null)
  const [shapes, setShapes] = useState<PreviewShape[] | null>(() => serverPreview(snap) ?? getCachedPreview(boardId, snap.id) ?? null)

  // Miniatura perezosa: se descarga cuando la fila entra en pantalla.
  useEffect(() => {
    if (shapes || !ref.current) return
    const el = ref.current
    let cancelled = false
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      io.disconnect()
      loadPreview(boardId, snap.id)
        .then((p) => {
          if (!cancelled) setShapes(p)
        })
        .catch(() => {
          if (!cancelled) setShapes([])
        })
    })
    io.observe(el)
    return () => {
      cancelled = true
      io.disconnect()
    }
  }, [boardId, snap.id, shapes])

  return (
    <li ref={ref} className="wz-snap group">
      <div className="wz-snap-thumb">{shapes ? <BoardMiniPreview shapes={shapes} width={96} height={60} /> : <span className="wz-skeleton" />}</div>
      <div className="min-w-0 flex-1">
        {/* El nombre puede ocupar dos líneas; la etiqueta Auto/Manual va con los datos de abajo. */}
        <span className="line-clamp-2 break-words text-[13px] font-medium leading-snug text-fg" title={snap.label}>
          {snap.label}
        </span>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted">
          {snap.auto ? (
            <Badge size="xs" accent="slate">
              Auto
            </Badge>
          ) : (
            <Badge size="xs" accent="violet">
              Manual
            </Badge>
          )}
          {author ? <Avatar user={author} size="xs" /> : null}
          <span className="truncate" title={formatDateTime(snap.createdAt)}>
            {author ? `${author.displayName} · ` : ''}
            {timeAgo(snap.createdAt)}
          </span>
        </div>
        <div className="mt-0.5 text-[11px] text-subtle">
          {plural(snap.nodeCount, 'elemento', 'elementos')} · {plural(snap.edgeCount, 'conexión', 'conexiones')}
        </div>
      </div>
      <Button size="sm" variant="secondary" onClick={onRestore} className="wz-snap-restore shrink-0" aria-label={`Restaurar versión ${snap.label}`}>
        Restaurar
      </Button>
    </li>
  )
}
