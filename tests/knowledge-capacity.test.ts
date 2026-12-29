import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { Store } from '../src/core/storage/database'
import { KnowledgeService } from '../src/core/knowledge/service'
import { ServerService } from '../src/core/servers/service'
import { OperationService } from '../src/core/operations/service'
import { BackupService } from '../src/core/backup/service'
import type { KnowledgeDocument } from '../src/shared/knowledge'

const projects = process.env.HOSTHARBOR_SCALE === '1' ? 100 : 2

function instance(file: string) {
  const store = new Store(file)
  const servers = new ServerService(store)
  servers.unlock(randomBytes(32))
  const ops = new OperationService(servers)
  const service = new KnowledgeService(ops)
  const backup = new BackupService(servers, ops)
  const close = () => {
    backup.close()
    service.close()
    ops.close()
    servers.close()
  }
  return { service, backup, close, store }
}

it('measures synthetic multi-project retrieval and full backup under a production item limit', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hh-scale-'))
  const source = instance(join(dir, 'source.sqlite')),
    target = instance(join(dir, 'target.sqlite'))
  try {
    const started = performance.now()
    for (let m = 0; m < projects; m++) {
      const id = randomUUID(),
        entryId = randomUUID()
      const module = {
        id,
        name: 'Synthetic module ' + m,
        entryId,
        revision: 1,
        createdAt: 1,
        updatedAt: 1,
        aliases: [],
        description: '',
        archived: false,
        assetIds: [],
        workspace: '',
        repository: '',
      }
      const entry: KnowledgeDocument = {
        id: entryId,
        moduleId: id,
        kind: 'entry',
        filename: 'INDEX.md',
        title: 'Index',
        markdown: '',
        createdAt: 1,
        updatedAt: 1,
        updatedBy: 'desktop',
        reason: 'Synthetic fixture',
        parentId: null,
        revision: 1,
        archived: false,
        summary: 'Fixture',
        keywords: [],
      }
      const folders = Array.from({ length: 10 }, (_, i) => ({
        ...entry,
        id: randomUUID(),
        kind: 'folder' as const,
        filename: 'folder-' + i,
      }))
      const docs = Array.from({ length: 100 }, (_, i) => {
        const body = Array.from(
          { length: 10 },
          (_, j) =>
            '## Fixture ' +
            j +
            '\nEXAMPLE_' +
            m +
            '_' +
            i +
            '_' +
            j +
            '\n' +
            randomBytes(266).toString('base64url') +
            '\n',
        ).join('')
        return {
          ...entry,
          id: randomUUID(),
          kind: 'document' as const,
          parentId: folders[i % 10].id,
          filename: i + '.md',
          markdown: body.padEnd(4096),
        }
      })
      source.service.restorePortable({ modules: [module], documents: [entry, ...folders, ...docs] }, new Map())
    }
    const first = source.service.workspace({ modulesOnly: true }).modules[0]
    const sample = source.service.workspace({ moduleId: first.id }).documents.find((d) => d.filename === '0.md')!
    for (let i = 1; i <= 60; i++) {
      source.service.saveDesktop({
        moduleId: first.id,
        documentId: sample.id,
        revision: i,
        markdown: '# Current ' + i + '\n' + randomBytes(256).toString('hex'),
        reason: 'churn',
        requestKey: randomUUID(),
      })
    }
    expect(
      source.store.db
        .prepare("SELECT count(*) n FROM knowledge_records WHERE kind='version' AND id LIKE ?")
        .get(sample.id + ':%')!.n,
    ).toBe(50)
    const built = performance.now()
    const { modules, stats, usage } = source.service.workspace({ catalog: true })
    expect(modules.length).toBe(projects)
    expect(Object.values(stats).every((row) => row.count === 100)).toBe(true)
    const ready = performance.now()
    for (const m of modules) {
      const hit = (
        await source.service.recall(undefined, {
          moduleId: m.id,
          query: 'EXAMPLE_' + m.name.split(' ').at(-1) + '_42_5',
        })
      ).hits[0]
      expect(hit.path).toBe('folder-2/42.md')
      expect(hit.headingPath).toEqual(['Fixture 5'])
    }
    const indexed = performance.now()
    const file = join(dir, 'scale.hhbackup')
    await source.backup.export(file, 'synthetic-only', () => {})
    const bytes = statSync(file).size
    if (projects === 100) expect(bytes).toBeGreaterThan(32 * 1024 * 1024)
    const preview = await target.backup.preview(file, 'synthetic-only', () => {})
    const result = await target.backup.commit(
      { sessionId: preview.sessionId, servers: [], credentials: [], knowledge: modules.map((m) => m.id) },
      () => {},
    )
    expect(result.knowledge).toBe(projects)
    expect(target.store.db.prepare('PRAGMA integrity_check').get()!.integrity_check).toBe('ok')
    if (projects === 100) {
      expect(() =>
        target.service.saveModule({
          name: 'overflow',
          description: '',
          aliases: [],
          repository: '',
          workspace: '',
          assetIds: [],
          archived: false,
        }),
      ).toThrow()
    }
    const restored = target.service.workspace({ catalog: true })
    expect(Object.values(restored.stats).reduce((sum, v) => sum + v.count, 0)).toBe(projects * 100)
    expect(restored.modules.some((m) => modules.some((old) => old.id === m.id))).toBe(false)
    if (projects === 100)
      console.info({
        buildMs: built - started,
        catalogMs: ready - built,
        recall100Ms: indexed - ready,
        backupRoundTripMs: performance.now() - indexed,
        recordBytes: usage.bytes,
        archiveBytes: bytes,
        databaseBytes: statSync(join(dir, 'source.sqlite')).size,
        maxRssKiB: process.resourceUsage().maxRSS,
      })
  } finally {
    source.close()
    target.close()
    rmSync(dir, { recursive: true, force: true })
  }
}, 120000)
it.runIf(projects === 100)(
  'queries 100,000 distinct sections in five sequential hot scopes and times warm lookups',
  async () => {
    const { LexicalIndex } = await import('../src/core/knowledge/retrieval')
    const { recallSchema } = await import('../src/shared/knowledge')
    const times: number[] = []
    let count = 0
    const start = performance.now()
    for (let group = 0; group < 5; group++) {
      const moduleId = randomUUID()
      const sources = Array.from({ length: 20 }, (_, d) => {
        const path = d + '.md'
        const doc: KnowledgeDocument = {
          id: randomUUID(),
          moduleId,
          kind: 'document',
          revision: 1,
          parentId: null,
          title: path,
          filename: path,
          archived: false,
          summary: 'Fixture',
          keywords: [],
          reason: 'test',
          createdAt: 0,
          updatedAt: 0,
          updatedBy: 'desktop',
          markdown: Array.from(
            { length: 1000 },
            (_, i) => '## Heading ' + i + '\nMATCH_' + group + '_' + d + '_' + i + '\n',
          ).join(''),
        }
        return { doc, path }
      })
      const index = new LexicalIndex(moduleId, sources, [], { model: 'off', relations: true })
      try {
        count += index.size
        for (let i = 0; i < 20; i++) {
          const q = recallSchema.parse({ moduleId, query: 'MATCH_' + group + '_' + i + '_999' })
          const before = performance.now()
          const result = index.search(q)
          times.push(performance.now() - before)
          expect(result.hits[0].path).toBe(i + '.md')
          expect(result.hits[0].matchLine).toBe(2000)
        }
      } finally {
        index.close()
      }
    }
    expect(count).toBe(100000)
    times.sort((a, b) => a - b)
    console.log({ sections: count, ms: performance.now() - start, warmP50: times[49], warmP95: times[94] })
  },
  120000,
)
