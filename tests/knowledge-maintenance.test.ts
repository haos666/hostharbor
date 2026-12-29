import { BackupService } from '../src/core/backup/service'
import { LocalMcpServer } from '../src/core/mcp/server'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { createRequire } from 'node:module'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Store } from '../src/core/storage/database'
import { ServerService } from '../src/core/servers/service'
import { OperationService } from '../src/core/operations/service'
import { KnowledgeService } from '../src/core/knowledge/service'
import { validatePortable } from '../src/core/backup/schema'
import { analyzeSchema } from '../src/shared/knowledge-maintenance'

const cleanup: (() => void)[] = []
afterEach(() => {
  for (const run of cleanup.splice(0).reverse()) run()
})
const first = 'a'.repeat(40),
  second = 'b'.repeat(40)
const source = { path: 'src/topic.ts', status: 'M', fingerprint: 'a'.repeat(64) }
function setup(manual = false) {
  const store = new Store(':memory:'),
    servers = new ServerService(store),
    key = randomBytes(32)
  servers.unlock(key)
  const ops = new OperationService(servers),
    k = new KnowledgeService(ops)
  cleanup.push(() => {
    k.close()
    ops.close()
    servers.close()
  })
  const m = k.saveModule({
    name: 'Synthetic repository',
    repository: 'example/synthetic',
    workspace: '',
    aliases: [],
    description: 'Synthetic',
    assetIds: [],
    archived: false,
  })
  const moduleId = m.id
  const grant = (write: boolean) =>
    ops.createProfile({
      name: randomUUID(),
      serverIds: [],
      moduleIds: [moduleId],
      moduleWriteIds: write ? [moduleId] : [],
      knowledgeWriteRequiresApproval: manual,
      mode: 'policy',
      expiresAt: null,
    }).profile.id
  const actor = grant(true)
  const doc = (filename: string, markdown: string) =>
    k.saveDesktop({
      moduleId,
      title: filename,
      filename,
      markdown,
      summary: 'Synthetic',
      keywords: ['fixture'],
      requestKey: randomUUID(),
      reason: 'fixture',
    })
  const d = doc('primary.md', '# Topic\n\nSynthetic text.')
  const state = () => k.maintenanceState(actor, { moduleId, branch: 'main', details: true })
  const input = (extra: object) => ({
    moduleId,
    expectedVersion: state().version,
    snapshot: state().snapshot,
    reason: 'Synthetic check',
    requestKey: randomUUID(),
    ...extra,
  })
  const record = (extra: object) => k.submit(actor, 'review', input(extra))
  const analyze = (extra: object = {}) => {
    const p = k.analyze(actor, {
      moduleId,
      branch: 'main',
      repository: m.repository,
      mode: 'full',
      headCommit: first,
      changes: [source],
      ...extra,
    })
    if (!p.complete) throw Error('missing final batch')
    return p
  }
  const bind = () => record({ bindings: [{ documentId: d.id, paths: ['src/*.ts'], headingPath: ['Topic'] }] })
  const accept = (plan: ReturnType<typeof analyze>, extra: object = {}) =>
    record({
      branch: 'main',
      planId: plan.planId,
      reviews: plan.impacts.map(({ documentId, revision }) => ({ documentId, revision, result: 'verified' })),
      ...extra,
    })
  const change = (markdown: string) =>
    k.saveDesktop({
      moduleId,
      documentId: d.id,
      revision: d.revision,
      markdown,
      reason: 'Synthetic change',
      requestKey: randomUUID(),
    })
  return {
    k,
    m,
    moduleId,
    actor,
    d,
    grant,
    servers,
    ops,
    key,
    store,
    state,
    input,
    record,
    doc,
    analyze,
    bind,
    accept,
    change,
  }
}
describe('knowledge health and review', () => {
  it('finds bad anchors, broken entry links and conflicts only within one live scope', async () => {
    const { k, actor, moduleId, m, doc } = setup()
    k.saveDesktop({
      moduleId,
      documentId: m.entryId,
      revision: 1,
      markdown: '[[absent.md]]',
      reason: 'fixture',
      requestKey: randomUUID(),
    })
    doc(
      'other.md',
      '[[primary.md#Missing]]\n- [db] Schema: 19; scope: dev\n- [db] Schema: 20; scope: live\n- [db] Schema: 18; scope: dev; status: deprecated\n```\n[[ignore]]\n```',
    )
    const scan = () => k.health(actor, { moduleId, pageSize: 60 })
    const report = await scan()
    expect(report.findings.map((f) => f.code)).toEqual(expect.arrayContaining(['anchor', 'broken', 'orphan']))
    expect(report.findings.some((f) => f.code === 'conflict' || f.target === 'ignore')).toBe(false)
    doc('dev.md', '- [db] Schema: 20; scope: dev')
    expect((await scan()).findings.filter((f) => f.code === 'conflict')).toHaveLength(1)
  })
  it('paginates, ignores only reviewed evidence and invalidates stale scans on body edits', async () => {
    const f = setup(),
      args = { moduleId: f.moduleId, pageSize: 1 }
    f.doc('clone.md', f.d.markdown)
    const r = await f.k.health(f.actor, args)
    expect(r.nextOffset).toBe(1)
    expect(r.findings[0].code).toBe('duplicate')
    expect(f.record({ ignore: [r.findings[0].id] }).state).toBe('succeeded')
    expect((await f.k.health(f.actor, args)).ignored).toBe(1)
    f.change('# Topic\n\nNew text [[unknown]]')
    await expect(f.k.health(f.actor, { ...args, offset: 1, snapshot: r.snapshot })).rejects.toThrow()
    expect((await f.k.health(f.actor, args)).ignored).toBe(0)
    expect(f.k.workspace({ catalog: true }).maintenance?.[f.moduleId].health?.count).toBeGreaterThan(0)
  })
  it('never treats truncated scans as clean', async () => {
    const f = setup()
    f.change('[[primary.md]]\n'.repeat(2050))
    expect((await f.k.health(f.actor, { moduleId: f.moduleId })).truncated).toBe(true)
  })
  it('rejects cross-profile plan reuse, stale intents and read-only writers', () => {
    const f = setup(true),
      request = f.input({ mainBranch: 'main' }),
      other = f.grant(true)
    expect(() => f.k.submit(f.grant(false), 'review', request)).toThrow()
    const plan = f.analyze()
    expect(() => f.k.submit(other, 'review', f.input({ branch: 'main', planId: plan.planId }))).toThrow()
    const pending = f.k.submit(f.actor, 'review', request)
    expect(f.k.review({ requestId: pending.id }).maintenance?.input.mainBranch).toBe('main')
    expect(f.state().version).toBe(0)
    f.change('# Updated')
    expect(f.k.decide({ requestId: pending.id, approve: true }).state).toBe('invalidated')
    expect(f.state().version).toBe(0)
  })
  it('enforces approval, CAS, idempotency and denial without creating entry revisions', () => {
    const f = setup(true),
      a = f.input({ mainBranch: 'main' }),
      b = f.input({ mainBranch: 'other' })
    const pending = f.k.submit(f.actor, 'review', a),
      conflict = f.k.submit(f.actor, 'review', b)
    const decide = (id: string, approve = true) => f.k.decide({ requestId: id, approve }).state
    expect(decide(pending.id)).toBe('succeeded')
    expect(decide(conflict.id)).toBe('invalidated')
    expect(f.k.submit(f.actor, 'review', a).state).toBe('succeeded')
    expect(f.state().version).toBe(1)
    expect(f.k.getDesktop({ moduleId: f.moduleId, documentId: f.m.entryId }).revision).toBe(1)
    expect(decide(f.bind().id, false)).toBe('rejected')
    expect(f.state().bindings).toHaveLength(0)
  })
  it('preserves partial progress across recreation, no unverified checkpoint or wrong branch', () => {
    const f = setup()
    f.bind()
    const p = f.analyze(),
      partial = f.accept(p, { reviews: [{ documentId: f.d.id, revision: 1, result: 'verified' }] })
    expect(partial.state).toBe('succeeded')
    expect(f.state().commit).toBeUndefined()
    const restart = new KnowledgeService(f.ops)
    cleanup.push(() => restart.close())
    expect(restart.maintenanceState(f.actor, { moduleId: f.moduleId }).pendingCount).toBe(1)
    const remaining = f.analyze()
    expect(remaining.impacts.map((x) => x.documentId)).toEqual([f.m.entryId])
    f.accept(remaining)
    expect(f.state().commit).toBe(first)
    const next = { mode: 'incremental', baseCommit: first, headCommit: second }
    expect(() => f.analyze({ ...next, branch: 'feature/x' })).toThrow()
    expect(() => f.analyze({ ...next, baseCommit: second })).toThrow()
    expect(() => f.analyze({ ...next, repository: 'wrong' })).toThrow()
    const safe = f.analyze(next)
    expect(safe.skipped).toEqual([f.d.id])
    f.accept(safe)
    expect(f.state().commit).toBe(second)
    const moved = f.analyze({
      ...next,
      baseCommit: second,
      changes: [{ path: 'lib/a.ts', oldPath: source.path, status: 'R' }],
    })
    expect(moved.impacts[0].headingPath).toEqual(['Topic'])
    expect(moved.impacts[0].sectionId).toBeTruthy()
  })
  it('handles non-Git manifests, changed fingerprints and upstream dependencies', async () => {
    const f = setup(),
      summary = f.doc('summary.md', '[[primary.md]]')
    f.record({
      bindings: [
        { documentId: f.d.id, paths: ['src/**'] },
        { documentId: summary.id, paths: [], dependsOn: [f.d.id] },
      ],
    })
    const inventory = { mode: 'files', headCommit: undefined }
    f.accept(f.analyze(inventory))
    expect(f.analyze(inventory).impacts).toHaveLength(0)
    const changed = f.analyze({ ...inventory, changes: [{ ...source, fingerprint: 'b'.repeat(64) }] })
    expect(changed.impacts.map((x) => x.cause)).toEqual(['source', 'dependency'])
    f.change('# Replacement')
    expect((await f.k.health(f.actor, { moduleId: f.moduleId })).findings.some((x) => x.code === 'dependency')).toBe(
      true,
    )
    expect(() => f.accept(changed)).toThrow()
  })
  it('requires current readback for updated topics and suppresses neither unknown additions nor revoked plans', () => {
    const f = setup(),
      p = f.analyze()
    const r = { documentId: f.d.id, revision: 1, result: 'updated' }
    expect(() => f.accept(p, { reviews: [r] })).toThrow()
    const { readReceipt } = f.k.readDocument(f.actor, { moduleId: f.moduleId, documentId: f.d.id })
    expect(f.accept(p, { reviews: [{ ...r, readReceipt }] }).state).toBe('succeeded')
    expect(f.state().unmapped).toContain(source.path)
    const outstanding = f.analyze()
    f.k.interruptPending()
    expect(() => f.accept(outstanding)).toThrow()
  })
  it('rejects traversal, duplicate paths and out-of-order batches', () => {
    const f = setup()
    for (const path of ['../x', '/root', 'a/.git/config', 'x\\y', 'x\nz'])
      expect(() => f.analyze({ changes: [{ path, status: 'A' }] })).toThrow()
    expect(() => f.analyze({ changes: [source, source] })).toThrow()
    const opts = { branch: 'main', repository: f.m.repository, moduleId: f.moduleId, mode: 'full', headCommit: first }
    const part = f.k.analyze(f.actor, { ...opts, changes: [source], more: true })
    if (part.complete) throw Error('expected batch')
    expect(() => f.analyze({ batchId: part.batchId, offset: 2, changes: [] })).toThrow()
    const final = f.analyze({ batchId: part.batchId, offset: 1, changes: [{ path: 'new.md', status: '?' }] })
    expect(final.unmapped).toEqual([source.path, 'new.md'])
  })
  it('round trips only portable source rules, remaps dependencies, resets evidence and grants', () => {
    const f = setup()
    f.record({ mainBranch: 'trunk', bindings: [{ documentId: f.d.id, paths: ['src/**'], dependsOn: [f.m.entryId] }] })
    f.accept(f.analyze())
    const portable = f.k.portable()
    expect(JSON.stringify(portable)).not.toContain(first)
    validatePortable({ version: 1, createdAt: 0, credentials: [], servers: [], hosts: [], knowledge: portable })
    f.k.restorePortable(portable, new Map())
    const other = f.k.workspace().modules.find((m) => m.id !== f.m.id)!
    const state = f.k.maintenanceState(undefined, { moduleId: other.id, branch: 'main', details: true })
    expect(state.bindings![0].dependsOn).toEqual([other.entryId])
    expect(state.commit).toBeUndefined()
    expect(() => f.k.maintenanceState(f.actor, { moduleId: other.id })).toThrow()
    expect(
      f.store.db
        .prepare("SELECT instr(detail,cast('src/**' as blob)) n FROM knowledge_records WHERE kind='maintenance'")
        .all()
        .every((r) => r.n === 0),
    ).toBe(true)
  })
  it('collects real Git name-status, Unicode rename, staged/working and untracked final bytes without transmitting source', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hh-synthetic-'))
    cleanup.push(() => rmSync(dir, { recursive: true, force: true }))
    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
    git('init', '-q', '-b', 'main')
    const commit = () =>
      git(
        '-c',
        'user.name=fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '-qm',
        'fixture',
      )
    writeFileSync(join(dir, 'old.md'), 'original')
    writeFileSync(join(dir, 'changed.md'), 'before')
    git('add', '.')
    commit()
    const base = git('rev-parse', 'HEAD')
    renameSync(join(dir, 'old.md'), join(dir, '新 内容.md'))
    git('add', '-A')
    commit()
    writeFileSync(join(dir, 'changed.md'), 'temporary')
    git('add', '.')
    writeFileSync(join(dir, 'changed.md'), 'final synthetic content')
    writeFileSync(join(dir, 'added.md'), 'untracked')
    const raw = execFileSync(
      process.execPath,
      [resolve('scripts/knowledge-git-changes.mjs'), 'example/fixture', base],
      { cwd: dir, encoding: 'utf8' },
    )
    expect(raw).not.toContain('final synthetic content')
    const batch = analyzeSchema.parse({ ...JSON.parse(raw)[0], moduleId: randomUUID() })
    expect(batch.mode).toBe('incremental')
    expect(batch.changes).toHaveLength(3)
    expect(batch.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ oldPath: 'old.md', path: '新 内容.md', status: 'R' }),
        expect.objectContaining({ status: '?', path: 'added.md', worktree: true }),
        expect.objectContaining({
          status: 'M',
          worktree: true,
          fingerprint: createHash('sha256').update('final synthetic content').digest('hex'),
        }),
      ]),
    )
  })
})

it('requires complete output coverage and a fresh snapshot before final approval', () => {
  const f = setup(),
    p = f.analyze({ changes: Array.from({ length: 41 }, (_, i) => ({ path: 'src/' + i + '.md', status: 'A' })) })
  expect(p.nextOffset).toBe(30)
  expect(p.unmapped.length).toBe(30)
  expect(() => f.accept(p, { acknowledgeUnmapped: true })).toThrow()
  const q = f.analyze({ pagePlanId: p.planId, offset: 30, changes: [] })
  expect(q.unmapped).toHaveLength(11)
  expect(q.nextOffset).toBeNull()
  f.accept(p, { acknowledgeUnmapped: true })
  expect(f.state().commit).toBe(first)
})
it('honors explicit schedules, isolated branches, renames, missing headings, stale credentials and revocation', async () => {
  const f = setup()
  f.record({
    mainBranch: 'main',
    bindings: [{ documentId: f.d.id, paths: ['src/**'], reviewDays: 1, headingPath: ['Nonexistent'] }],
  })
  expect((await f.k.health(f.actor, { moduleId: f.moduleId })).findings.some((x) => x.code === 'heading')).toBe(true)
  f.accept(f.analyze())
  const p = f.analyze({ branch: 'feature/test', headCommit: second })
  expect(f.accept(p, { branch: 'feature/test' }).state).toBe('succeeded')
  expect(f.state().commit).toBe(first)
  expect(f.k.maintenanceState(f.actor, { moduleId: f.moduleId, branch: 'feature/test' }).commit).toBe(second)
  const old = f.analyze()
  f.ops.revokeProfile(f.actor)
  expect(() => f.accept(old)).toThrow()
})
it('binds pending decisions to the current grant and lock epoch', () => {
  const f = setup(true),
    pending = f.bind()
  f.servers.lock()
  expect(() => f.state()).toThrow()
  f.servers.unlock(f.key)
  expect(f.k.decide({ requestId: pending.id, approve: true }).state).toBe('invalidated')
  expect(f.state().version).toBe(0)
})
it('keeps only linked topics in a measured SDK review over real loopback transport', async () => {
  const f = setup()
  const documents = [
    f.d,
    ...Array.from({ length: 23 }, (_, i) =>
      f.doc(
        'fixture-' + i + '.md',
        '# Topic\n\n' + ('Synthetic module ' + i + ' checks approval and records version evidence.\n').repeat(24),
      ),
    ),
  ]
  const access = f.ops.createProfile({
    name: 'Synthetic memory benchmark',
    serverIds: [],
    moduleIds: [f.m.id],
    moduleWriteIds: [f.m.id],
    knowledgeWriteRequiresApproval: false,
    mode: 'policy',
    expiresAt: null,
  })
  const server = new LocalMcpServer(f.ops, 0, undefined, undefined, undefined, undefined, f.k)
  const url = (await server.start()).url!
  const client = new Client({ name: 'Synthetic SDK review', version: '1' })
  cleanup.push(() => {
    void client.close()
    void server.stop()
  })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { Authorization: 'Bearer ' + access.token } },
    }),
  )
  const counts = { all: { bytes: 0, tokens: 0, calls: 0 }, incremental: { bytes: 0, tokens: 0, calls: 0 } }
  const tokenizer =
    process.env.HH_MAINTENANCE_TOKENS === '1'
      ? createRequire(resolve('work/knowledge-k17.noindex/package.json'))('js-tiktoken').getEncoding('o200k_base')
      : null
  const moduleId = f.m.id
  async function call(name: string, input: object, measure?: keyof typeof counts) {
    const args = { moduleId, ...input }
    const r = await client.callTool({ name, arguments: args })
    const output = (r.content as { text: string }[])[0].text
    expect(r.isError, output.slice(0, 90)).not.toBe(true)
    if (measure) {
      const c = counts[measure]
      c.calls++
      for (const text of [name, JSON.stringify(args), output]) {
        c.bytes += Buffer.byteLength(text)
        c.tokens += tokenizer?.encode(text).length ?? 0
      }
    }
    return JSON.parse(output)
  }
  const reason = 'Synthetic verifier'
  const bindings = documents.map((d, i) => ({ documentId: d.id, paths: ['src/' + i + '.ts'] }))
  const initial = await call('get_maintenance_state', {})
  await call('record_knowledge_review', {
    expectedVersion: 0,
    snapshot: initial.snapshot,
    reason,
    requestKey: randomUUID(),
    bindings,
  })
  const header = { branch: 'main', repository: f.m.repository }
  async function baseline() {
    const seed = await call('analyze_knowledge_changes', { ...header, mode: 'full', headCommit: first, changes: [] })
    await call('record_knowledge_review', {
      expectedVersion: seed.version,
      snapshot: seed.snapshot,
      reason,
      requestKey: randomUUID(),
      branch: 'main',
      planId: seed.planId,
      reviews: seed.impacts.map(({ documentId, revision }: { documentId: string; revision: number }) => ({
        documentId,
        revision,
        result: 'verified',
      })),
    })
  }
  for (const measure of ['all', 'incremental'] as const) {
    await baseline()
    const state = await call('get_maintenance_state', { branch: 'main' }, measure)
    const mode = measure === 'all' ? 'full' : 'incremental'
    const result = await call(
      'analyze_knowledge_changes',
      {
        ...header,
        mode,
        headCommit: second,
        ...(mode === 'incremental' ? { baseCommit: state.commit } : {}),
        changes: [{ status: 'M', path: 'src/12.ts' }],
      },
      measure,
    )
    expect(result.impacts.some((x: ImpactRow) => x.documentId === documents[12].id)).toBe(true)
    expect(result.impactCount).toBe(mode === 'full' ? 25 : 1)
    type ImpactRow = { documentId: string; revision: number }
    const reviews = []
    for (const { documentId, revision } of result.impacts as ImpactRow[]) {
      const page = await call('get_module_document', { documentId, revision }, measure)
      expect(page.complete).toBe(true)
      reviews.push({ documentId, revision, result: 'verified' })
    }
    {
      const saved = await call(
        'record_knowledge_review',
        {
          expectedVersion: result.version,
          snapshot: result.snapshot,
          branch: 'main',
          planId: result.planId,
          reviews,
          reason,
          requestKey: randomUUID(),
        },
        measure,
      )
      expect(saved.state).toBe('succeeded')
    }
  }
  expect(counts.incremental.bytes).toBeLessThan(counts.all.bytes)
  if (tokenizer) console.log('Maintenance benchmark', JSON.stringify(counts))
})

it('selectively restores encrypted source rules without carrying forward checkpoints or approvals', async () => {
  const f = setup(),
    dir = mkdtempSync(join(tmpdir(), 'hh-knowledge-backup-')),
    file = join(dir, 'fixture.bin')
  const backup = new BackupService(f.servers, f.ops)
  cleanup.push(() => {
    backup.close()
    rmSync(dir, { recursive: true, force: true })
  })
  f.bind()
  f.accept(f.analyze())
  await backup.export(file, 'synthetic', () => {})
  const target = setup()
  const importer = new BackupService(target.servers, target.ops)
  cleanup.push(() => importer.close())
  const preview = await importer.preview(file, 'synthetic', () => {})
  const selection = { sessionId: preview.sessionId, knowledge: [f.m.id], credentials: [], servers: [] }
  await importer.commit(selection, () => {})
  const restored = target.k.workspace().modules.find((m) => m.id !== target.m.id)!
  const state = target.k.maintenanceState(undefined, { moduleId: restored.id, branch: 'main', details: true })
  expect(state.bindings?.[0].paths).toEqual(['src/*.ts'])
  expect(state.branches).toHaveLength(0)
  expect(state.history).toHaveLength(0)
  expect(() => target.k.maintenanceState(target.actor, { moduleId: restored.id })).toThrow()
})

it('won’t mark a branch complete while a document is awaiting approval', () => {
  const f = setup(true)
  const p = f.analyze()
  const save = f.k.submit(f.actor, 'save', {
    moduleId: f.moduleId,
    title: 'Pending',
    filename: 'pending.md',
    summary: 'Test',
    markdown: 'Synthetic',
    reason: 'fixture',
    requestKey: randomUUID(),
  })
  expect(f.state().awaitingContent).toEqual([save.id])
  expect(() => f.accept(p)).toThrow()
  expect(f.state().commit).toBeUndefined()
  f.k.decide({ requestId: save.id, approve: false })
  const review = f.accept(p)
  f.k.submit(f.actor, 'save', {
    moduleId: f.moduleId,
    title: 'Another',
    filename: 'new.md',
    summary: 'Test',
    markdown: 'Synthetic',
    reason: 'fixture',
    requestKey: randomUUID(),
  })
  expect(f.k.decide({ requestId: review.id, approve: true }).state).toBe('invalidated')
})
it('scans Markdown links, duplicate candidates and explicit review dates without network IO', async () => {
  const f = setup()
  const body = 'A stable synthetic fixture for change analysis and health reporting. This longer sample is repeated.'
  f.doc('alt.md', '# Alpha\n' + body + '\n[example](primary.md#Topic)')
  f.doc('alt2.md', '# Beta\n' + body + '\n[example](primary.md#Topic)')
  f.doc('missing.md', '[test](missing-file.md) [outside](https://example.invalid/test.md)')
  f.record({ bindings: [{ documentId: f.d.id, paths: [], reviewDays: 1 }] })
  const today = Date.now()
  const spy = vi.spyOn(Date, 'now').mockReturnValue(today + 86400001)
  try {
    const result = await f.k.health(f.actor, { moduleId: f.moduleId })
    expect(result.findings.map((f) => f.code)).toEqual(expect.arrayContaining(['similar', 'broken', 'due']))
    expect(result.findings.filter((f) => f.code === 'broken').map((x) => x.target)).toEqual(['missing-file.md'])
  } finally {
    spy.mockRestore()
  }
})

it('rechecks reverted working tree changes but skips an identical commit exactly once', () => {
  const f = setup()
  f.bind()
  f.accept(f.analyze({ changes: [{ ...source, worktree: true }] }))
  const delta = { mode: 'incremental', baseCommit: first, changes: [] }
  expect(f.analyze(delta).impacts.map((x) => x.documentId)).toEqual([f.d.id])
  const committed = f.analyze({ ...delta, headCommit: second, changes: [source] })
  expect(committed.skipped).toEqual([f.d.id])
  f.accept(committed)
  expect(f.analyze({ ...delta, headCommit: second, baseCommit: second }).impacts).toHaveLength(0)
})

it('allows paging unresolved paths beyond the batch size', () => {
  const f = setup()
  const batch = f.k.analyze(f.actor, {
    moduleId: f.moduleId,
    branch: 'main',
    repository: f.m.repository,
    mode: 'full',
    headCommit: first,
    more: true,
    changes: Array.from({ length: 200 }, (_, i) => ({ path: 'src/' + i, status: 'A' })),
  })
  if (batch.complete) throw Error('expected batch')
  const p = f.analyze({
    batchId: batch.batchId,
    offset: 200,
    changes: Array.from({ length: 25 }, (_, i) => ({ path: 'lib/' + i, status: 'A' })),
  })
  for (let offset = p.nextOffset; offset !== null;) {
    offset = f.analyze({ pagePlanId: p.planId, changes: [], offset }).nextOffset
  }
  f.accept(p)
  expect(f.k.maintenanceState(f.actor, { moduleId: f.moduleId, offset: 220 }).unmapped).toHaveLength(5)
})
