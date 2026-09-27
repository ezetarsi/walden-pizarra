import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { makeEdge, makeNode, nodeSize, resolveAccent } from './defaults'
import type { StoredNode, WNodeData } from './types'
import {
  addEdges,
  addNodeComment,
  addNodes,
  computePreview,
  edgesMap,
  LOCAL_ORIGIN,
  nodesMap,
  patchEdge,
  patchEdgeData,
  patchNode,
  patchNodeData,
  readContent,
  readEdges,
  readNode,
  removeNodeComment,
  removeNodes,
  toggleNodeVote,
  yToNode,
} from './yboard'

/** Dos réplicas que se sincronizan a mano: primero editan "a la vez", después intercambian updates. */
function pair(): { a: Y.Doc; b: Y.Doc; sync: () => void } {
  const a = new Y.Doc()
  const b = new Y.Doc()
  const sync = () => {
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)))
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)))
  }
  return { a, b, sync }
}

/** Nodo crudo en el doc, escrito "a mano" como lo haría un cliente modificado. */
function rawNode(doc: Y.Doc, id: string, fields: Record<string, unknown>): void {
  doc.transact(() => {
    const y = new Y.Map<unknown>()
    for (const [k, v] of Object.entries(fields)) y.set(k, v)
    nodesMap(doc).set(id, y)
  })
}

describe('nodos corruptos en el documento', () => {
  it('tipo desconocido o heredado de Object → se ignora (no rompe miniatura ni lectura)', () => {
    const doc = new Y.Doc()
    addNodes(doc, [makeNode('note', { x: 0, y: 0 }, { id: 'ok' })])
    for (const type of ['foo', 'image', 'constructor', 'valueOf', 'default', 'input']) {
      rawNode(doc, `bad-${type}`, { id: `bad-${type}`, type, position: { x: 1, y: 1 }, data: { kind: type, title: 'x' } })
    }
    const content = readContent(doc)
    expect(content.nodes.map((n) => n.id)).toEqual(['ok'])
    expect(() => computePreview(content)).not.toThrow()
  })

  it('ids con formato inválido (nodos y extremos de aristas) → se ignoran', () => {
    const doc = new Y.Doc()
    addNodes(doc, [makeNode('note', { x: 0, y: 0 }, { id: 'ok' })])
    for (const id of ['__proto__', 'a b', 'x'.repeat(65), 'n:1', '']) {
      rawNode(doc, id, { id, type: 'note', position: { x: 1, y: 1 }, data: { kind: 'note', title: 'x' } })
    }
    doc.transact(() => {
      edgesMap(doc).set('e ok?', { id: 'e ok?', source: 'ok', target: 'ok', data: { kind: 'datos' } } as never)
      edgesMap(doc).set('e2', { id: 'e2', source: 'ok', target: '__proto__', data: { kind: 'datos' } } as never)
    })
    expect(readContent(doc).nodes.map((n) => n.id)).toEqual(['ok'])
    expect(readEdges(doc)).toEqual([])
  })

  it('data.kind distinto de type → se corrige a type (identidad estable entre lecturas)', () => {
    const doc = new Y.Doc()
    rawNode(doc, 'n', { id: 'n', type: 'note', position: { x: 0, y: 0 }, data: { kind: 'system', title: 'x', variant: 'idea' } })
    const first = readNode(doc, 'n')!
    expect(first.data.kind).toBe('note')
    expect(readNode(doc, 'n')!.data).toBe(first.data)
  })

  it('geometría no finita o absurda → se corrige; posición sin números → se ignora el nodo', () => {
    const doc = new Y.Doc()
    rawNode(doc, 'nan', { id: 'nan', type: 'note', position: { x: NaN, y: Infinity }, width: NaN, zIndex: -Infinity, data: { kind: 'note', title: 'a' } })
    rawNode(doc, 'huge', { id: 'huge', type: 'zone', position: { x: 1e12, y: -1e12 }, width: 1e9, height: -5, data: { kind: 'zone', title: 'z' } })
    rawNode(doc, 'nopos', { id: 'nopos', type: 'note', position: { x: '1', y: 2 }, data: { kind: 'note', title: 'b' } })
    const nan = readNode(doc, 'nan')!
    expect(nan.position).toEqual({ x: 0, y: 0 })
    expect(nan.width).toBeUndefined()
    expect(nan.zIndex).toBeUndefined()
    // Misma posición corregida en cada lectura (el lienzo compara por identidad).
    expect(readNode(doc, 'nan')!.position).toBe(nan.position)
    const huge = readNode(doc, 'huge')!
    expect(huge.position).toEqual({ x: 1_000_000, y: -1_000_000 })
    expect(huge.width).toBe(20_000)
    expect(huge.height).toBe(20)
    expect(readNode(doc, 'nopos')).toBeNull()
  })

  it('patchNode ignora posiciones no finitas y acota tamaños', () => {
    const doc = new Y.Doc()
    addNodes(doc, [makeNode('note', { x: 10, y: 20 }, { id: 'n' })])
    patchNode(doc, 'n', { position: { x: NaN, y: 5 }, width: 1e9 })
    const n = readNode(doc, 'n')!
    expect(n.position).toEqual({ x: 10, y: 20 })
    expect(n.width).toBe(20_000)
  })

  it('makeNode no propaga NaN', () => {
    const n = makeNode('note', { x: NaN, y: Infinity })
    expect(n.position).toEqual({ x: 0, y: 0 })
  })

  it('nodeSize / resolveAccent / computePreview toleran datos corruptos (versiones viejas en JSON)', () => {
    const weird = { id: 'w', type: 'foo', position: { x: 1, y: 2 }, data: { kind: 'foo', accent: 'x'.repeat(10_000) } } as unknown as StoredNode
    expect(nodeSize(weird)).toEqual({ w: 220, h: 140 })
    expect(resolveAccent({ kind: 'note', title: 't', variant: 'zzz', accent: 'nope' } as unknown as WNodeData)).toBe('yellow')
    expect(resolveAccent(undefined as unknown as WNodeData)).toBe('yellow')
    const ok = makeNode('system', { x: 5, y: 6 }, { data: { accent: 'x'.repeat(100) as never } })
    const shapes = computePreview({ nodes: [weird, ok, { position: {} } as unknown as StoredNode], edges: [] })
    expect(shapes).toEqual([{ x: 5, y: 6, w: 260, h: 150, kind: 'system', accent: 'violet' }])
  })
})

describe('votos y comentarios concurrentes', () => {
  it('dos votos a la vez sobre el mismo nodo → cuentan los dos', () => {
    const { a, b, sync } = pair()
    addNodes(a, [makeNode('note', { x: 0, y: 0 }, { id: 'n' })])
    sync()
    toggleNodeVote(a, 'n', 'brian')
    toggleNodeVote(b, 'n', 'valentin')
    sync()
    expect(readNode(a, 'n')!.data.votes).toEqual(['brian', 'valentin'])
    expect(readNode(b, 'n')!.data.votes).toEqual(['brian', 'valentin'])
  })

  it('el camino viejo (patchNodeData con votes) también suma en vez de pisar', () => {
    const { a, b, sync } = pair()
    addNodes(a, [makeNode('note', { x: 0, y: 0 }, { id: 'n' })])
    sync()
    patchNodeData(a, 'n', { votes: ['brian'] }, { userId: 'brian' })
    patchNodeData(b, 'n', { votes: ['valentin'] }, { userId: 'valentin' })
    sync()
    expect(readNode(a, 'n')!.data.votes).toEqual(['brian', 'valentin'])
    // Quitar el propio voto no toca el de los demás.
    patchNodeData(a, 'n', { votes: ['valentin'] }, { userId: 'brian' })
    sync()
    expect(readNode(b, 'n')!.data.votes).toEqual(['valentin'])
  })

  it('un comentario no pisa una edición de título simultánea (y viceversa)', () => {
    const { a, b, sync } = pair()
    addNodes(a, [makeNode('note', { x: 0, y: 0 }, { id: 'n', data: { title: 'Antes' } })])
    sync()
    addNodeComment(a, 'n', { id: 'c1', userId: 'brian', text: '¿Y el stock?', createdAt: 1 })
    patchNodeData(b, 'n', { title: 'Después' }, { userId: 'valentin' })
    sync()
    for (const doc of [a, b]) {
      const n = readNode(doc, 'n')!
      expect(n.data.title).toBe('Después')
      expect(n.data.comments?.map((c) => c.text)).toEqual(['¿Y el stock?'])
    }
    removeNodeComment(b, 'n', 'c1')
    sync()
    expect(readNode(a, 'n')!.data.comments).toBeUndefined()
  })

  it('votos/comentarios viejos dentro de data se leen, se pueden quitar y conviven con los nuevos', () => {
    const doc = new Y.Doc()
    rawNode(doc, 'n', {
      id: 'n',
      type: 'note',
      position: { x: 0, y: 0 },
      data: {
        kind: 'note',
        title: 'Viejo',
        variant: 'idea',
        votes: ['ezequiel', 'brian'],
        comments: [{ id: 'old', userId: 'brian', text: 'viejo', createdAt: 5 }],
      },
    })
    expect(readNode(doc, 'n')!.data.votes).toEqual(['ezequiel', 'brian'])
    toggleNodeVote(doc, 'n', 'brian')
    toggleNodeVote(doc, 'n', 'valentin')
    expect(readNode(doc, 'n')!.data.votes).toEqual(['ezequiel', 'valentin'])
    addNodeComment(doc, 'n', { id: 'new', userId: 'ezequiel', text: 'nuevo', createdAt: 1 })
    expect(readNode(doc, 'n')!.data.comments?.map((c) => c.id)).toEqual(['new', 'old'])
    removeNodeComment(doc, 'n', 'old')
    expect(readNode(doc, 'n')!.data.comments?.map((c) => c.id)).toEqual(['new'])
    // Editar el título no resucita nada.
    patchNodeData(doc, 'n', { title: 'Nuevo' })
    expect(readNode(doc, 'n')!.data).toMatchObject({ title: 'Nuevo', votes: ['ezequiel', 'valentin'] })
  })

  it('la data combinada es el mismo objeto mientras nada cambie', () => {
    const doc = new Y.Doc()
    addNodes(doc, [makeNode('note', { x: 0, y: 0 }, { id: 'n' })])
    toggleNodeVote(doc, 'n', 'brian')
    const first = readNode(doc, 'n')!.data
    patchNode(doc, 'n', { position: { x: 5, y: 5 } })
    expect(readNode(doc, 'n')!.data).toBe(first)
    toggleNodeVote(doc, 'n', 'valentin')
    expect(readNode(doc, 'n')!.data).not.toBe(first)
  })

  it('addNodes con votos/comentarios (duplicar, restaurar) los guarda como claves', () => {
    const doc = new Y.Doc()
    const node = makeNode('note', { x: 0, y: 0 }, { id: 'n', data: { votes: ['brian'], comments: [{ id: 'c', userId: 'brian', text: 'hola', createdAt: 1 }] } })
    addNodes(doc, [node])
    const y = nodesMap(doc).get('n')!
    expect((y.get('data') as WNodeData).votes).toBeUndefined()
    expect(readNode(doc, 'n')!.data).toMatchObject({ votes: ['brian'], comments: [{ id: 'c', text: 'hola' }] })
  })

  it('deshacer un voto no deshace una edición ajena de data', () => {
    const { a, b, sync } = pair()
    addNodes(a, [makeNode('note', { x: 0, y: 0 }, { id: 'n', data: { title: 'T' } })])
    sync()
    const undo = new Y.UndoManager([nodesMap(a), edgesMap(a)], { trackedOrigins: new Set([LOCAL_ORIGIN]) })
    toggleNodeVote(a, 'n', 'brian')
    patchNodeData(b, 'n', { title: 'Remoto' })
    sync()
    undo.undo()
    expect(readNode(a, 'n')!.data.votes).toBeUndefined()
    expect(readNode(a, 'n')!.data.title).toBe('Remoto')
  })
})

describe('aristas', () => {
  it('reconectar y cambiar la etiqueta a la vez → se conservan las dos cosas', () => {
    const { a, b, sync } = pair()
    addNodes(a, ['n1', 'n2', 'n3'].map((id) => makeNode('note', { x: 0, y: 0 }, { id })))
    addEdges(a, [makeEdge('n1', 'n2', { id: 'e' })])
    sync()
    patchEdge(a, 'e', { target: 'n3', targetHandle: 'l' })
    patchEdgeData(b, 'e', { label: 'sincroniza' })
    sync()
    for (const doc of [a, b]) {
      const e = readEdges(doc)[0]
      expect(e).toMatchObject({ source: 'n1', target: 'n3', targetHandle: 'l' })
      expect(e.data.label).toBe('sincroniza')
    }
  })

  it('aristas viejas (objeto plano) se leen y se convierten al modificarlas', () => {
    const doc = new Y.Doc()
    addNodes(doc, ['n1', 'n2'].map((id) => makeNode('note', { x: 0, y: 0 }, { id })))
    doc.transact(() => edgesMap(doc).set('old', { ...makeEdge('n1', 'n2', { id: 'old' }), data: { kind: 'zzz' as never, path: 'x' as never, label: 7 as never } }))
    const read = readEdges(doc)[0]
    expect(read.data).toMatchObject({ kind: 'relacion' })
    expect(read.data.path).toBeUndefined()
    expect(read.data.label).toBeUndefined()
    expect(readEdges(doc)[0].data).toBe(read.data)
    patchEdgeData(doc, 'old', { label: 'ok' })
    expect(edgesMap(doc).get('old')).toBeInstanceOf(Y.Map)
    expect(readEdges(doc)[0]).toMatchObject({ source: 'n1', target: 'n2', data: { kind: 'relacion', label: 'ok' } })
    // Borrar un nodo arrastra sus aristas (formato nuevo y viejo).
    removeNodes(doc, ['n1'])
    expect(readEdges(doc)).toEqual([])
  })

  it('una arista con data inválida o extremos no string se ignora', () => {
    const doc = new Y.Doc()
    doc.transact(() => {
      edgesMap(doc).set('a', { id: 'a', source: 1, target: 'x', data: { kind: 'datos' } } as never)
      edgesMap(doc).set('b', { id: 'b', source: 'x', target: 'y', data: null } as never)
    })
    expect(readEdges(doc)).toEqual([])
  })
})

describe('yToNode', () => {
  it('rechaza valores que no son Y.Map', () => {
    expect(yToNode('x', { get: () => 'note' } as never)).toBeNull()
  })
})
