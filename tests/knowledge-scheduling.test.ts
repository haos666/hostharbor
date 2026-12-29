import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolve } from 'node:path'
import { IndexCoordinator } from '../src/core/knowledge/coordinator'
import type { Task } from '../src/core/knowledge/runtime'
import type { Source } from '../src/core/knowledge/relations'

const coordinators: IndexCoordinator[] = []
const engine = () => {
  const coordinator = new IndexCoordinator(
    process.env.HOSTHARBOR_TEST_WORKER === '1' ? resolve('work/knowledge-runtime/worker.cjs') : undefined,
  )
  coordinators.push(coordinator)
  return coordinator
}
afterEach(() => {
  for (const c of coordinators.splice(0)) c.invalidate()
})
function task(scope: string, key = scope): Task {
  return {
    key, scope,
    input: { moduleId: scope, query: 'EXAMPLE_KEY', mode: 'lexical', limit: 5, maxChars: 900, includeRelated: false },
    options: { model: 'off', relations: false },
  }
}
function source(id: string): Source {
  return {
    path: 'topic.md',
    doc: {
      id, moduleId: id, kind: 'document', title: 'Synthetic topic', filename: 'topic.md', parentId: null,
      summary: '', keywords: [], markdown: '## Sample\nEXAMPLE_KEY ' + id, archived: false,
      revision: 1, createdAt: 1, updatedAt: 1, updatedBy: 'fixture', reason: 'fixture',
    },
  }
}
const load = (id: string) => async () => ({ sources: [source(id)] })
const verify = () => {}
function barrier() {
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  return { wait, release }
}

describe('bounded knowledge workers', () => {
  it('reuses alternating scopes, evicts least recently used entries and isolates versions', async () => {
    const c = engine()
    const read = async (scope: string, hit: boolean, key = scope) => {
      const reload = vi.fn(load(key))
      const value = await c.run(task(scope, key), reload, verify)
      expect(value.cacheHit).toBe(hit)
      expect(reload).toHaveBeenCalledTimes(hit ? 0 : 1)
      expect(value.result?.hits[0].documentId).toBe(key)
    }
    for (const id of ['a', 'b', 'c', 'd']) await read(id, false)
    expect(c.status.cachedScopes).toBe(4)
    await read('a', true)
    await read('b', true)
    await read('e', false)
    expect(c.status.cachedScopes).toBe(4)
    await read('a', true)
    await read('c', false)
    await read('c', false, 'revision-2')
    await read('c', true, 'revision-2')
    c.invalidate('c', false)
    await read('c', false, 'revision-3')
    c.invalidate()
    expect(c.status.cachedScopes).toBe(0)
    await read('c', false, 'revision-3')
  })
  it('shares only construction for a scope, verifies every reader and keeps another lane usable', async () => {
    const c = engine()
    const gate = barrier()
    const build = vi.fn(async () => {
      await gate.wait
      return load('a')()
    })
    const checks = [vi.fn(), vi.fn()]
    const a = c.run(task('a'), build, checks[0], 'first')
    const second = task('a')
    second.input.query = 'UNRELATED_IDENTIFIER'
    const b = c.run(second, build, checks[1], 'second')
    const other = c.run(task('b'), load('b'), verify, 'third')
    await Promise.resolve()
    expect(c.status).toMatchObject({ running: 2, queued: 1 })
    expect((await other).result?.hits[0].documentId).toBe('b')
    gate.release()
    expect((await a).result?.hits).toHaveLength(1)
    expect((await b).result?.hits).toHaveLength(0)
    expect(build).toHaveBeenCalledTimes(1)
    for (const check of checks) expect(check.mock.calls.length).toBeGreaterThanOrEqual(3)
  })
  it('rotates authenticated owners and caps one owner at four and all owners at sixteen', async () => {
    const c = engine()
    const order: string[] = []
    const queue = (owner: string, n: number) => c.run(task(owner + n), async () => {
      order.push(owner)
      return load(owner + n)()
    }, verify, owner)
    const all = ['a', 'b', 'c', 'd'].flatMap(owner => [1,2,3,4].map(i => queue(owner, i)))
    const overflow = queue('extra', 1)
    await expect(overflow).rejects.toMatchObject({ code: 'KNOWLEDGE_LIMIT' })
    await Promise.all(all)
    expect(order).toEqual(Array(4).fill(['a','b','c','d']).flat())
    const next = [1,2,3,4].map(i => queue('one', i))
    await expect(queue('one', 5)).rejects.toMatchObject({ code: 'KNOWLEDGE_LIMIT' })
    await Promise.all(next)
    expect(c.status).toMatchObject({ queued: 0, running: 0 })
  })
  it('drops queued and active reads for only the revoked owner; lock cancels every owner', async () => {
    const c = engine()
    const gate = barrier()
    const hold = async () => { await gate.wait; return load('a')() }
    const first = c.run(task('a'), hold, verify, 'revoked')
    const waiting = c.run(task('a'), hold, verify, 'revoked')
    const clean = c.run(task('a'), load('fresh'), verify, 'valid')
    const old = Promise.allSettled([first, waiting])
    await Promise.resolve()
    c.revoke('revoked')
    gate.release()
    for (const r of await old) expect(r.status).toBe('rejected')
    expect((await clean).result?.hits[0].documentId).toBe('fresh')
    const stop = barrier()
    const work = [1,2,3].map(i => c.run(task('scope' + i), async () => {
      await stop.wait
      return load('after-lock')()
    }, verify, 'client' + i))
    await Promise.resolve()
    c.invalidate()
    stop.release()
    for (const r of await Promise.allSettled(work))
      expect(r).toMatchObject({ status: 'rejected', reason: { code: 'KNOWLEDGE_CHANGED' } })
    expect(c.status).toMatchObject({ cachedScopes: 0, queued: 0, running: 0 })
  })
  it('does not publish a failed build or poison unrelated reads', async () => {
    const c = engine()
    const bad = c.run(task('broken'), async () => { throw Error('fixture') }, verify)
    const good = c.run(task('other'), load('other'), verify)
    await expect(bad).rejects.toThrow('fixture')
    expect((await good).cacheHit).toBe(false)
    expect((await c.run(task('other'), load('other'), verify)).cacheHit).toBe(true)
    expect((await c.run(task('broken'), load('fresh'), verify)).result?.hits[0].documentId).toBe('fresh')
  })
})

it('evicts a peer when the combined chunk budget is exceeded and clears active indexes', async () => {
  const { IndexRuntime } = await import('../src/core/knowledge/runtime')
  const runtime = new IndexRuntime('')
  const big = (id: string) => {
    const doc = source(id)
    doc.doc.markdown = '## F\nx\n'.repeat(12501)
    return { ...task(id), graph: true, sources: [doc] }
  }
  try {
    expect(runtime.run(big('a'), verify).chunks).toBe(12501)
    expect(runtime.run(big('b'), verify).retained).toEqual(['b'])
    expect(() => runtime.run(task('a'), verify)).toThrow('missing generation')
    expect(runtime.run(task('b'), verify).cacheHit).toBe(true)
    runtime.invalidate()
    expect(() => runtime.run(task('b'), verify)).toThrow('missing generation')
  } finally { runtime.invalidate() }
})

it('skips warm text construction, encodes only changed chunks and never publishes a partial generation', async () => {
  const { Embeddings } = await import('../src/core/knowledge/embedding')
  let fingerprint = 'fixture-v1'
  const batches: string[][] = []
  const embeddings = new Embeddings('', (_, texts) => {
    batches.push(texts)
    if (texts.includes('fail')) throw Error('synthetic')
    return { fingerprint, vectors: texts.map(() => ({ language: 'en', data: new Float32Array([1, 0]) })) }
  })
  const first = vi.fn(() => ['one', 'two', 'two'])
  embeddings.rank('q', 'one', first, verify)
  embeddings.rank('q', 'one', first, verify)
  expect(first).toHaveBeenCalledOnce()
  expect(batches).toEqual([['q'], ['one', 'two'], ['q']])
  embeddings.rank('q', 'two', () => ['two', 'three'], verify)
  expect(batches.at(-1)).toEqual(['three'])
  const failed = Array.from({ length: 128 }, (_, i) => String(i)).concat('fail')
  expect(() => embeddings.rank('q', 'bad', () => failed, verify)).toThrow('synthetic')
  expect(embeddings.sizeFor('bad')).toBe(0)
  expect(embeddings.sizeFor('two')).toBe(2)
  fingerprint = 'fixture-v2'
  embeddings.rank('q', 'two', () => ['two', 'three'], verify)
  expect(batches.at(-1)).toEqual(['two', 'three'])
})

it('batches bounded deep expansions, ignores unavailable variants and never encodes identifiers', async () => {
  const { LexicalIndex } = await import('../src/core/knowledge/retrieval')
  const { Embeddings } = await import('../src/core/knowledge/embedding')
  const batches: string[][] = []
  const vectors = new Embeddings('', (_, texts) => {
    batches.push(texts)
    return {
      fingerprint: 'synthetic',
      vectors: texts.map((_, i) => (i === 1 ? null : { language: 'en', data: new Float32Array([1, 0]) })),
    }
  })
  const index = new LexicalIndex('fixture', [source('synthetic')], [], { model: 'word', relations: false })
  try {
    const args = { ...task('fixture').input, mode: 'deep' as const }
    expect(index.search(args, vectors).modeUsed).toBe('lexical')
    expect(batches).toHaveLength(0)
    const result = index.search({ ...args, query: 'Sample and alpha and beta and gamma and delta' }, vectors)
    expect(result.modeUsed).toBe('deep')
    expect(batches[0]).toHaveLength(4)
    expect(batches).toHaveLength(2)
    expect(result.hits[0].excerpt).toContain('EXAMPLE_KEY')
    expect(result.hits[0].excerpt).not.toContain('alpha')
  } finally {
    index.close()
  }
})
