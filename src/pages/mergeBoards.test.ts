/**
 * mergeBoards: el refresco periódico del dashboard conserva la identidad de lo que no cambió.
 */
import { describe, expect, it } from 'vitest'
import type { BoardSummary, PreviewShape } from '@shared/types'
import { mergeBoards } from './mergeBoards'

const shape = (x: number): PreviewShape => ({ x, y: 0, w: 200, h: 100, kind: 'system', accent: 'violet' })

function board(id: string, patch: Partial<BoardSummary> = {}): BoardSummary {
  return {
    id,
    name: `Pizarra ${id}`,
    emoji: '🗺️',
    description: '',
    createdBy: 'u1',
    createdAt: 1,
    updatedAt: 10,
    updatedBy: 'u1',
    nodeCount: 2,
    edgeCount: 1,
    preview: [shape(0), shape(300)],
    activeUsers: [],
    ...patch,
  }
}

/** Simula lo que llega del servidor: objetos nuevos con los mismos valores. */
const fresh = (b: BoardSummary): BoardSummary => JSON.parse(JSON.stringify(b)) as BoardSummary

describe('mergeBoards', () => {
  it('devuelve la misma lista si nada cambió', () => {
    const prev = [board('a'), board('b')]
    expect(mergeBoards(prev, prev.map(fresh))).toBe(prev)
  })

  it('reutiliza las pizarras sin cambios y reemplaza solo la que cambió', () => {
    const prev = [board('a'), board('b')]
    const next = [fresh(prev[0]), { ...fresh(prev[1]), name: 'Renombrada' }]
    const merged = mergeBoards(prev, next)
    expect(merged).not.toBe(prev)
    expect(merged[0]).toBe(prev[0])
    expect(merged[1]).not.toBe(prev[1])
    expect(merged[1].name).toBe('Renombrada')
    // La miniatura no cambió: se conserva el mismo array (BoardPreview no re-renderiza).
    expect(merged[1].preview).toBe(prev[1].preview)
  })

  it('conserva la miniatura cuando solo cambia quién está conectado', () => {
    const prev = [board('a')]
    const merged = mergeBoards(prev, [{ ...fresh(prev[0]), activeUsers: ['u2'] }])
    expect(merged[0]).not.toBe(prev[0])
    expect(merged[0].activeUsers).toEqual(['u2'])
    expect(merged[0].preview).toBe(prev[0].preview)
  })

  it('toma la miniatura nueva si cambió alguna forma', () => {
    const prev = [board('a')]
    const next = { ...fresh(prev[0]), updatedAt: 20, preview: [shape(0), shape(320)] }
    const merged = mergeBoards(prev, [next])
    expect(merged[0].preview).not.toBe(prev[0].preview)
    expect(merged[0].preview[1].x).toBe(320)
  })

  it('detecta altas, bajas y cambios de orden', () => {
    const prev = [board('a'), board('b')]
    const added = mergeBoards(prev, [...prev.map(fresh), board('c')])
    expect(added).toHaveLength(3)
    expect(added[0]).toBe(prev[0])

    const removed = mergeBoards(prev, [fresh(prev[1])])
    expect(removed).toEqual([prev[1]])
    expect(removed[0]).toBe(prev[1])

    const reordered = mergeBoards(prev, [fresh(prev[1]), fresh(prev[0])])
    expect(reordered).not.toBe(prev)
    expect(reordered[0]).toBe(prev[1])
    expect(reordered[1]).toBe(prev[0])
  })
})
