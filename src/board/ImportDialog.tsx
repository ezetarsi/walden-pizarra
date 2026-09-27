/**
 * Importar un archivo JSON exportado: agregarlo a la pizarra (con ids nuevos,
 * al costado de lo que ya hay) o reemplazar todo el contenido. Ambas cosas se
 * pueden deshacer.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { toast } from 'sonner'
import { FileUp, Replace, Upload, CopyPlus } from 'lucide-react'
import type { BoardContent } from '@shared/types'
import { LOCAL_ORIGIN, readContent, replaceContent } from '@shared/yboard'
import { plural } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Button, Dialog } from '@/ui'
import { useReactFlow } from '@xyflow/react'
import { useBoard } from './BoardContext'
import { useBoardInternals } from './internals'
import { useCanvasUi } from './canvasUi'
import { parseImport } from './exportImport'
import { cloneWithNewIds, contentBounds, remapIds } from './clipboard'
import { contentByteSize, MAX_CONTENT_BYTES } from './sanitize'
import { fitPadding, motionMs } from './utils'

/** Tope del archivo (el servidor no acepta mensajes de más de 16 MB por el WebSocket). */
const MAX_FILE_BYTES = 8 * 1024 * 1024

type Parsed = { content: BoardContent; name: string | null; fileName: string }

export function ImportDialog() {
  const { importOpen, setImportOpen, clearImportFile } = useCanvasUi()
  return (
    <Dialog
      open={importOpen}
      onOpenChange={(o) => {
        setImportOpen(o)
        if (!o) clearImportFile()
      }}
      icon={FileUp}
      title="Importar archivo"
      description="Elegí un archivo .json exportado desde una pizarra de Walden."
      size="md"
    >
      {importOpen ? <ImportBody onDone={() => setImportOpen(false)} /> : null}
    </Dialog>
  )
}

function ImportBody({ onDone }: { onDone: () => void }) {
  const { actions, me, usersById } = useBoard()
  const { yboard } = useBoardInternals()
  const { importFile, clearImportFile, setFollowing } = useCanvasUi()
  const userIds = useMemo(() => new Set(Object.keys(usersById)), [usersById])
  const rf = useReactFlow()
  const inputRef = useRef<HTMLInputElement>(null)
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [confirmReplace, setConfirmReplace] = useState(false)

  const readFile = async (file: File) => {
    setError(null)
    setParsed(null)
    setConfirmReplace(false)
    if (file.size > MAX_FILE_BYTES) {
      setError('El archivo es demasiado grande (máximo 8 MB).')
      return
    }
    const text = await file.text()
    const res = parseImport(text, { userIds })
    if (!res) {
      setError('No reconocemos este archivo. Tiene que ser un JSON exportado desde la pizarra.')
      return
    }
    if (contentByteSize(res.content) > MAX_CONTENT_BYTES) {
      setError('El contenido del archivo es demasiado grande para una pizarra.')
      return
    }
    setParsed({ ...res, fileName: file.name })
  }

  // Archivo soltado sobre el lienzo: lo tomamos al abrir.
  useEffect(() => {
    if (!importFile) return
    clearImportFile()
    void readFile(importFile)
    // readFile es estable a efectos prácticos (solo usa setters y userIds).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importFile, clearImportFile])

  const fitSoon = () => {
    setFollowing(null)
    setTimeout(() => void rf.fitView({ padding: fitPadding(), duration: motionMs(600), maxZoom: 1 }), 120)
  }

  const addToBoard = () => {
    if (!parsed) return
    const current = readContent(yboard.doc)
    const cb = contentBounds(current)
    const ib = contentBounds(parsed.content)
    // Lo importado va a la derecha de lo que ya hay, alineado arriba.
    const offset = cb && ib ? { x: cb.x + cb.w + 160 - ib.x, y: cb.y - ib.y } : { x: 0, y: 0 }
    const clone = cloneWithNewIds(parsed.content, offset, me.id)
    actions.addContent(clone.nodes, clone.edges)
    toast.success('Contenido importado', { description: `${plural(clone.nodes.length, 'elemento', 'elementos')} agregados.` })
    onDone()
    fitSoon()
  }

  const replaceAll = () => {
    if (!parsed) return
    yboard.undoManager.stopCapturing()
    // Ids nuevos: los del archivo no se usan tal cual en el documento compartido.
    replaceContent(yboard.doc, remapIds(parsed.content), LOCAL_ORIGIN)
    yboard.undoManager.stopCapturing()
    toast.success('Pizarra reemplazada', { description: 'Si te arrepentís, deshacelo con Ctrl+Z.' })
    onDone()
    fitSoon()
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const f = e.dataTransfer.files[0]
    if (f) void readFile(f)
  }

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={cn('wz-dropzone', dragOver && 'is-over')}
      >
        <Upload size={22} className="text-brand" />
        <span className="text-sm font-medium text-fg">{parsed ? parsed.fileName : 'Elegí un archivo o soltalo acá'}</span>
        <span className="text-xs text-muted">
          {parsed
            ? `${plural(parsed.content.nodes.length, 'elemento', 'elementos')} · ${plural(parsed.content.edges.length, 'conexión', 'conexiones')}${parsed.name ? ` · “${parsed.name}”` : ''}`
            : 'Formato .json'}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void readFile(f)
          e.target.value = ''
        }}
      />
      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {parsed ? (
        confirmReplace ? (
          <div className="rounded-xl border border-[color-mix(in_oklab,var(--danger)_40%,transparent)] bg-[color-mix(in_oklab,var(--danger)_8%,transparent)] p-3">
            <p className="text-sm text-fg">Se va a borrar todo lo que hay ahora en la pizarra y quedará lo del archivo.</p>
            <p className="mt-1 text-xs text-muted">Se puede deshacer con Ctrl+Z.</p>
            <div className="mt-3 flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmReplace(false)}>
                Cancelar
              </Button>
              <Button size="sm" variant="danger" icon={Replace} onClick={replaceAll}>
                Sí, reemplazar todo
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="primary" icon={CopyPlus} onClick={addToBoard}>
              Agregar a la pizarra
            </Button>
            <Button variant="outline" icon={Replace} onClick={() => setConfirmReplace(true)}>
              Reemplazar todo
            </Button>
          </div>
        )
      ) : null}
    </div>
  )
}
