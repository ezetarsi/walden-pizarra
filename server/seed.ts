/**
 * Semilla de pizarras de ejemplo en el primer arranque (guardada con meta.seed_version).
 */
import type { TemplateId } from '../shared/types'
import { getTemplate } from '../shared/templates'
import { getMeta, setMeta, tx, type Db } from './db'
import { createBoard, type BoardRow } from './boards'
import type { Logger } from './log'

export const SEED_VERSION = '1'

type SeedBoard = { template: TemplateId; name: string; emoji: string }

/** En este orden; la primera queda arriba de todo en el dashboard. */
const SEED_BOARDS: SeedBoard[] = [
  { template: 'ecosistema', name: 'Ecosistema Walden', emoji: '🌐' },
  { template: 'roadmap', name: 'Roadmap del proyecto', emoji: '🗺️' },
  { template: 'brainstorm', name: 'Ideas y preguntas', emoji: '💡' },
]

const SEED_OWNER = 'ezequiel'

/**
 * Crea las pizarras de ejemplo si nunca se sembró esta base. Devuelve las creadas
 * (vacío si ya estaba sembrada).
 */
export function seedBoards(db: Db, log: Logger, now = Date.now()): BoardRow[] {
  if (getMeta(db, 'seed_version') !== null) return []
  const owner = db.prepare('SELECT id FROM users WHERE id = ?').get(SEED_OWNER) ? SEED_OWNER : null

  return tx(db, () => {
    const created: BoardRow[] = []
    // Timestamps escalonados (1 min) para que el dashboard (orden por updated_at desc)
    // muestre las pizarras en el orden de la lista.
    let offset = 0
    for (const seed of SEED_BOARDS) {
      const template = getTemplate(seed.template)
      if (!template) continue
      created.push(
        createBoard(db, {
          name: seed.name,
          emoji: seed.emoji,
          description: template.description,
          createdBy: owner,
          content: template.build(),
          now: now - offset,
        }),
      )
      offset += 60_000
    }
    if (created.length === 0) {
      created.push(
        createBoard(db, {
          name: 'Primera pizarra',
          emoji: '✨',
          description: 'Un lienzo en blanco para empezar a dibujar el nuevo ecosistema.',
          createdBy: owner,
          content: getTemplate('blank')?.build() ?? { nodes: [], edges: [] },
          now,
        }),
      )
    }
    setMeta(db, 'seed_version', SEED_VERSION)
    log.info(`🌱 Pizarras de ejemplo creadas: ${created.map((b) => `${b.emoji} ${b.name}`).join(', ')}`)
    return created
  })
}
