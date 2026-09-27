/**
 * Estado de la interfaz del lienzo (herramienta activa, paneles abiertos, menús,
 * seguir a alguien, presentación…). Es local a este navegador: no va a Yjs.
 */
import { createContext, useContext, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { NodeKind, NoteVariant, XY } from '@shared/types'
import { lsGet, lsSet } from './utils'

/** Tipo MIME del arrastre desde el dock al lienzo. */
export const DND_MIME = 'application/x-walden-node'

export type Tool = 'mano' | 'seleccion'

export type QuickAddState = {
  /** Punto en pantalla (clientX/Y) donde mostrar el menú. */
  screen: XY
  /** Punto en coordenadas de lienzo donde crear el nodo. */
  flow: XY
  /** Si viene de soltar una conexión en el vacío: desde qué nodo/handle. */
  from: { nodeId: string; handleId: string | null } | null
}

export type ContextMenuTarget =
  | { kind: 'node'; id: string }
  | { kind: 'edge'; id: string }
  | { kind: 'selection' }
  | { kind: 'pane'; flow: XY }

export type ContextMenuState = { screen: XY; target: ContextMenuTarget }

/** Qué crear (tipo + variante opcional de nota). */
export type CreateSpec = { kind: NodeKind; variant?: NoteVariant }

export type CanvasUi = {
  tool: Tool
  setTool: (t: Tool) => void
  showMinimap: boolean
  setShowMinimap: (v: boolean) => void
  snapToGrid: boolean
  setSnapToGrid: (v: boolean) => void
  paletteOpen: boolean
  setPaletteOpen: (v: boolean) => void
  historyOpen: boolean
  setHistoryOpen: (v: boolean) => void
  shortcutsOpen: boolean
  setShortcutsOpen: (v: boolean) => void
  importOpen: boolean
  setImportOpen: (v: boolean) => void
  /** Archivo soltado sobre el lienzo, para que el diálogo de importar lo tome al abrirse. */
  importFile: File | null
  /** Abre el diálogo de importar con este archivo ya elegido. */
  importFromFile: (f: File) => void
  clearImportFile: () => void
  /** clientId de awareness de la persona que estoy siguiendo. */
  following: number | null
  setFollowing: (id: number | null) => void
  /** Índice de la zona actual si estoy presentando. */
  presenting: number | null
  setPresenting: (i: number | null) => void
  quickAdd: QuickAddState | null
  setQuickAdd: (q: QuickAddState | null) => void
  contextMenu: ContextMenuState | null
  setContextMenu: (c: ContextMenuState | null) => void
  /** Última posición del puntero sobre el lienzo (coordenadas de lienzo) o null si está afuera. */
  pointerRef: RefObject<XY | null>
}

const CanvasUiContext = createContext<CanvasUi | null>(null)

const MINIMAP_KEY = 'walden:board:minimap'
const SNAP_KEY = 'walden:board:snap'
const TOOL_KEY = 'walden:board:tool'

export function CanvasUiProvider({ children }: { children: ReactNode }) {
  const [tool, setToolState] = useState<Tool>(() => (lsGet(TOOL_KEY) === 'seleccion' ? 'seleccion' : 'mano'))
  const [showMinimap, setShowMinimapState] = useState(() => lsGet(MINIMAP_KEY) !== '0')
  const [snapToGrid, setSnapState] = useState(() => lsGet(SNAP_KEY) === '1')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [following, setFollowing] = useState<number | null>(null)
  const [presenting, setPresenting] = useState<number | null>(null)
  const [quickAdd, setQuickAdd] = useState<QuickAddState | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const pointerRef = useRef<XY | null>(null)

  const value = useMemo<CanvasUi>(
    () => ({
      tool,
      setTool: (t) => {
        setToolState(t)
        lsSet(TOOL_KEY, t)
      },
      showMinimap,
      setShowMinimap: (v) => {
        setShowMinimapState(v)
        lsSet(MINIMAP_KEY, v ? '1' : '0')
      },
      snapToGrid,
      setSnapToGrid: (v) => {
        setSnapState(v)
        lsSet(SNAP_KEY, v ? '1' : '0')
      },
      paletteOpen,
      setPaletteOpen,
      historyOpen,
      setHistoryOpen,
      shortcutsOpen,
      setShortcutsOpen,
      importOpen,
      setImportOpen,
      importFile,
      importFromFile: (f) => {
        setImportFile(f)
        setImportOpen(true)
      },
      clearImportFile: () => setImportFile(null),
      following,
      setFollowing,
      presenting,
      setPresenting,
      quickAdd,
      setQuickAdd,
      contextMenu,
      setContextMenu,
      pointerRef,
    }),
    [tool, showMinimap, snapToGrid, paletteOpen, historyOpen, shortcutsOpen, importOpen, importFile, following, presenting, quickAdd, contextMenu],
  )

  return <CanvasUiContext.Provider value={value}>{children}</CanvasUiContext.Provider>
}

export function useCanvasUi(): CanvasUi {
  const ctx = useContext(CanvasUiContext)
  if (!ctx) throw new Error('useCanvasUi() debe usarse dentro de <CanvasUiProvider>')
  return ctx
}
