/**
 * Atajos de teclado del lienzo. Se ignoran mientras se escribe en un campo
 * (input / textarea / contenteditable), salvo Ctrl/⌘+K y F6.
 * Enter, Espacio, Supr/Retroceso y las flechas tampoco se toman si el foco está en un
 * control (botón, radio, opción…): esas teclas son del control.
 * Copiar/cortar/pegar usan los eventos nativos del portapapeles (no piden permiso).
 */
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import type { NodeKind } from '@shared/types'
import { useBoard } from './BoardContext'
import { useBoardInternals } from './internals'
import { useCanvasUi } from './canvasUi'
import { useCommands } from './useCommands'
import { getInternalClip, parseClip, serializeClip, setInternalClip, writeSystemClipboard } from './clipboard'
import { isControlTarget, isTypingTarget, overlayOpen } from './utils'

const CREATE_KEYS: Record<string, NodeKind> = { s: 'system', n: 'note', m: 'module', p: 'actor', z: 'zone', t: 'text' }

/** Teclas que un control enfocado usa para sí mismo (activar, borrar un chip, moverse en un grupo). */
const CONTROL_KEYS = new Set(['Enter', 'F2', ' ', 'Delete', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

/** Regiones que recorre F6 (⇧F6 al revés), en orden visual. */
const REGIONS = ['.wz-topbar', '.wz-dock', '.react-flow', '.wi-panel', '.wz-history']
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])'

function isVisible(el: HTMLElement): boolean {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
}

function focusRegion(el: HTMLElement): void {
  if (el.classList.contains('react-flow')) {
    // Lienzo: el nodo seleccionado (o el primero); si no hay nodos, el lienzo en sí.
    const node =
      el.querySelector<HTMLElement>('.react-flow__node.selected[tabindex]') ?? el.querySelector<HTMLElement>('.react-flow__node[tabindex]')
    if (node) {
      node.focus({ preventScroll: true })
      return
    }
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1
    el.focus({ preventScroll: true })
    return
  }
  const first = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).find(isVisible)
  ;(first ?? el).focus({ preventScroll: true })
}

/** F6: mueve el foco a la siguiente región (barra superior → dock → lienzo → inspector/historial). */
function cycleRegion(back: boolean): void {
  const regions = REGIONS.map((s) => document.querySelector<HTMLElement>(s)).filter((el): el is HTMLElement => !!el && isVisible(el))
  if (!regions.length) return
  const active = document.activeElement
  const cur = regions.findIndex((r) => r.contains(active))
  const next = cur < 0 ? (back ? regions.length - 1 : 0) : (cur + (back ? -1 : 1) + regions.length) % regions.length
  focusRegion(regions[next]!)
}

/**
 * @param enabled   atajos de edición/navegación activos (no mientras se presenta ni con la pizarra bloqueada)
 * @param allowGlobal ⌘K y F6 (siempre, salvo con la pizarra bloqueada por sesión vencida / eliminada)
 */
export function useShortcuts(enabled: boolean, allowGlobal = true) {
  const cmd = useCommands()
  const ui = useCanvasUi()
  const board = useBoard()
  const { binding } = useBoardInternals()

  // Refs para no re-suscribir listeners en cada render.
  const ref = useRef({ cmd, ui, board, enabled, allowGlobal })
  ref.current = { cmd, ui, board, enabled, allowGlobal }

  useEffect(() => {
    /**
     * Respaldo por si el navegador no dispara los eventos nativos copy/cut/paste
     * (algunos entornos no lo hacen sin texto seleccionado): si el evento nativo no
     * llega enseguida después del Ctrl+C/X/V, lo resolvemos con el portapapeles interno.
     */
    const fallback: Partial<Record<'copy' | 'cut' | 'paste', ReturnType<typeof setTimeout>>> = {}
    const armFallback = (kind: 'copy' | 'cut' | 'paste') => {
      if (fallback[kind]) clearTimeout(fallback[kind])
      fallback[kind] = setTimeout(() => {
        fallback[kind] = undefined
        const { cmd } = ref.current
        if (kind === 'paste') {
          const internal = getInternalClip()
          if (internal) cmd.pasteContent(internal)
          return
        }
        const content = cmd.copyContent()
        if (!content) return
        setInternalClip(content)
        void writeSystemClipboard(serializeClip(content))
        if (kind === 'cut') cmd.deleteSelection()
      }, 80)
    }
    const nativeArrived = (kind: 'copy' | 'cut' | 'paste') => {
      if (fallback[kind]) clearTimeout(fallback[kind])
      fallback[kind] = undefined
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const { cmd, ui, board, enabled, allowGlobal } = ref.current
      if (!allowGlobal) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      // ⌘K funciona siempre (incluso escribiendo).
      if (mod && key === 'k' && !e.altKey) {
        e.preventDefault()
        ui.setPaletteOpen(!ui.paletteOpen)
        return
      }
      // F6 / ⇧F6: saltar entre regiones (también desde un campo).
      if (e.key === 'F6' && !mod && !e.altKey && !overlayOpen()) {
        e.preventDefault()
        cycleRegion(e.shiftKey)
        return
      }
      if (!enabled || e.defaultPrevented) return
      if (isTypingTarget(e.target)) return
      // Enter/Espacio/Supr/flechas sobre un botón, radio, opción… son de ese control.
      if (!mod && CONTROL_KEYS.has(e.key) && isControlTarget(e.target)) return
      if (ui.paletteOpen || ui.shortcutsOpen || ui.importOpen) return
      if (ui.quickAdd && e.key !== 'Escape') return
      if (e.key !== 'Escape' && overlayOpen()) return

      // ── Con modificador ──
      if (mod && !e.altKey) {
        if ((key === 'c' || key === 'x' || key === 'v') && !e.shiftKey) {
          // El trabajo real lo hacen los eventos nativos (onCopy/onCut/onPaste); esto es respaldo.
          const sel = window.getSelection()
          if (sel && !sel.isCollapsed && sel.toString().trim()) return
          if (key === 'v') armFallback('paste')
          else if (binding.getSelectedNodeIds().length) armFallback(key === 'c' ? 'copy' : 'cut')
          return
        }
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault()
          cmd.undo()
        } else if ((key === 'z' && e.shiftKey) || key === 'y') {
          e.preventDefault()
          cmd.redo()
        } else if (key === 'd') {
          e.preventDefault()
          cmd.duplicateSelection()
        } else if (key === 'a') {
          e.preventDefault()
          cmd.selectAll()
        } else if (key === 's') {
          e.preventDefault()
          toast('Se guarda solo ✨', { description: 'Cada cambio se guarda y sincroniza al instante. Si querés, guardá una versión desde el Historial.' })
        }
        return
      }
      if (e.altKey) return

      // ── Sin modificador ──
      if (e.shiftKey && e.code === 'Digit1') {
        e.preventDefault()
        cmd.fitAll()
        return
      }
      if (e.shiftKey && e.code === 'Digit2') {
        e.preventDefault()
        cmd.fitSelection()
        return
      }
      if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) {
        e.preventDefault()
        ui.setShortcutsOpen(true)
        return
      }

      switch (e.key) {
        case 'Delete':
        case 'Backspace':
          e.preventDefault()
          cmd.deleteSelection()
          return
        case 'Enter':
        case 'F2':
          if (cmd.editSelection()) e.preventDefault()
          return
        case 'Escape':
          if (ui.contextMenu || ui.quickAdd) {
            ui.setContextMenu(null)
            ui.setQuickAdd(null)
          } else if (ui.following != null) {
            ui.setFollowing(null)
          } else if (board.editingNodeId) {
            board.setEditingNodeId(null)
          } else {
            cmd.clearSelection()
          }
          return
        case 'ArrowUp':
        case 'ArrowDown':
        case 'ArrowLeft':
        case 'ArrowRight': {
          const step = e.shiftKey ? 10 : 1
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
          if (cmd.moveSelection(dx, dy)) e.preventDefault()
          return
        }
        case '+':
        case '=':
          e.preventDefault()
          cmd.zoomIn()
          return
        case '-':
        case '_':
          e.preventDefault()
          cmd.zoomOut()
          return
        default:
          break
      }

      if (e.shiftKey || e.repeat) return
      if (key === 'v') {
        ui.setTool('seleccion')
        return
      }
      if (key === 'h') {
        ui.setTool('mano')
        return
      }
      const kind = CREATE_KEYS[key]
      if (kind) {
        e.preventDefault()
        // Se crea donde está el puntero (si está sobre el lienzo); si no, en el centro.
        const at = ui.pointerRef.current ?? undefined
        cmd.createNode(kind === 'note' ? { kind, variant: 'idea' } : { kind }, at)
      }
    }

    // ── Portapapeles nativo ──
    const canUseClipboard = (e: ClipboardEvent) => {
      const { enabled, ui } = ref.current
      if (!enabled || isTypingTarget(e.target) || isTypingTarget(document.activeElement)) return false
      if (ui.paletteOpen || ui.importOpen || overlayOpen()) return false
      // Si hay texto seleccionado en la página, dejamos que el navegador copie ese texto.
      const sel = window.getSelection()
      if (sel && !sel.isCollapsed && sel.toString().trim()) return false
      return true
    }

    const onCopy = (e: ClipboardEvent) => {
      nativeArrived('copy')
      if (!canUseClipboard(e)) return
      const content = ref.current.cmd.copyContent()
      if (!content) return
      setInternalClip(content)
      e.clipboardData?.setData('text/plain', serializeClip(content))
      e.preventDefault()
    }

    const onCut = (e: ClipboardEvent) => {
      nativeArrived('cut')
      if (!canUseClipboard(e)) return
      const content = ref.current.cmd.copyContent()
      if (!content) return
      setInternalClip(content)
      e.clipboardData?.setData('text/plain', serializeClip(content))
      e.preventDefault()
      ref.current.cmd.deleteSelection()
    }

    const onPaste = (e: ClipboardEvent) => {
      nativeArrived('paste')
      if (!canUseClipboard(e)) return
      const text = e.clipboardData?.getData('text/plain') ?? ''
      const { cmd, ui } = ref.current
      const parsed = parseClip(text, { userIds: cmd.knownUserIds })
      if (parsed) {
        e.preventDefault()
        cmd.pasteContent(parsed)
        return
      }
      if (text.trim()) {
        // Texto común → una nota nueva (donde está el puntero).
        e.preventDefault()
        cmd.pasteText(text, ui.pointerRef.current ?? undefined)
        return
      }
      const internal = getInternalClip()
      if (internal) {
        e.preventDefault()
        cmd.pasteContent(internal)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCut)
    document.addEventListener('paste', onPaste)
    return () => {
      for (const t of Object.values(fallback)) if (t) clearTimeout(t)
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCut)
      document.removeEventListener('paste', onPaste)
    }
  }, [binding])
}
