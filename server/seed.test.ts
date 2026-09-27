/**
 * Semilla con las plantillas completas (se simulan acá para no depender del estado de shared/templates.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BoardContent, TemplateId } from '../shared/types'
import { makeEdge, makeNode } from '../shared/defaults'
import { listBoards, loadBoardContent } from './boards'
import { getMeta, migrate, openDb, type Db } from './db'
import { silentLogger } from './log'
import { seedBoards } from './seed'
import { seedUsers } from './users'

vi.mock('../shared/templates', () => {
  const build = (): BoardContent => {
    const a = makeNode('system', { x: 0, y: 0 }, { data: { title: 'ECOMAP', status: 'reemplazar' } })
    const b = makeNode('system', { x: 400, y: 0 }, { data: { title: 'ERP Walden', status: 'nuevo' } })
    const z = makeNode('zone', { x: -40, y: -60 }, { data: { title: 'Hoy' } })
    return { nodes: [z, a, b], edges: [makeEdge(a.id, b.id, { data: { kind: 'reemplaza' } })] }
  }
  const TEMPLATES = (['blank', 'ecosistema', 'roadmap', 'brainstorm'] as TemplateId[]).map((id) => ({
    id,
    name: id,
    emoji: '✨',
    description: `Plantilla ${id}`,
    build: id === 'blank' ? () => ({ nodes: [], edges: [] }) : build,
  }))
  return {
    TEMPLATES,
    getTemplate: (id: TemplateId) => TEMPLATES.find((t) => t.id === id),
    templateMetas: () => TEMPLATES.map(({ id, name, emoji, description }) => ({ id, name, emoji, description })),
  }
})

describe('seedBoards con plantillas', () => {
  let db: Db | null = null
  afterEach(() => {
    db?.close()
    db = null
  })

  it('crea Ecosistema, Roadmap e Ideas (en ese orden en el dashboard) una sola vez', async () => {
    db = openDb(':memory:')
    migrate(db)
    await seedUsers(db, { dataDir: ':memory:', initialPasswords: { ezequiel: 'x', brian: 'x', valentin: 'x' } }, silentLogger)
    const created = seedBoards(db, silentLogger)
    expect(created.map((b) => [b.name, b.emoji])).toEqual([
      ['Ecosistema Walden', '🌐'],
      ['Roadmap del proyecto', '🗺️'],
      ['Ideas y preguntas', '💡'],
    ])
    const listed = listBoards(db)
    expect(listed.map((b) => b.name)).toEqual(['Ecosistema Walden', 'Roadmap del proyecto', 'Ideas y preguntas'])
    for (const b of listed) {
      expect(b).toMatchObject({ createdBy: 'ezequiel', updatedBy: 'ezequiel', nodeCount: 3, edgeCount: 1 })
      expect(b.description).toMatch(/^Plantilla /)
      // Zonas primero en la miniatura.
      expect(JSON.parse(b.previewJson)[0].kind).toBe('zone')
      expect(loadBoardContent(db, b.id).nodes).toHaveLength(3)
    }
    expect(getMeta(db, 'seed_version')).toBe('1')
    expect(seedBoards(db, silentLogger)).toEqual([])
    expect(listBoards(db)).toHaveLength(3)
  })
})
