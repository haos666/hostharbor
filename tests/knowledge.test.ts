import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomBytes, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { Store } from '../src/core/storage/database'
import { ServerService } from '../src/core/servers/service'
import { OperationService } from '../src/core/operations/service'
import { queryTerms, vectorFloor } from '../src/core/knowledge/ranking'
import { KnowledgeService } from '../src/core/knowledge/service'
import { AssetService } from '../src/core/assets/service'
import { knowledgeInstructions, knowledgeToolDefinitions } from '../src/shared/knowledge'
import { validatePortable } from '../src/core/backup/schema'
import { LocalMcpServer } from '../src/core/mcp/server'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
const cleanup: (() => unknown | Promise<unknown>)[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  for (const work of cleanup.splice(0).reverse()) await work()
})
function fixture(workerPath?: string) {
  const store = new Store(':memory:'),
    servers = new ServerService(store),
    key = randomBytes(32)
  servers.unlock(key)
  const operations = new OperationService(servers),
    knowledge = new KnowledgeService(operations, workerPath),
    assets = new AssetService(operations)
  cleanup.push(() => {
    knowledge.close()
    operations.close()
    servers.close()
  })
  const module = knowledge.saveModule({
    name: 'Synthetic Project',
    description: 'Fixture description',
    aliases: ['fixture-alias'],
    repository: 'fixture/repo',
    workspace: '/synthetic/project',
    assetIds: [],
    archived: false,
  })
  return { store, servers, operations, knowledge, assets, module, key }
}
function profile(f: ReturnType<typeof fixture>, write = true, approval = true) {
  return f.operations.createProfile({
    name: 'Synthetic knowledge client',
    serverIds: [],
    moduleIds: [f.module.id],
    moduleWriteIds: write ? [f.module.id] : [],
    knowledgeWriteRequiresApproval: approval,
    mode: 'policy',
    expiresAt: null,
  })
}
function editableProfile(p: ReturnType<typeof profile>['profile']) {
  const {
    id,
    revision,
    name,
    serverIds,
    moduleIds,
    moduleWriteIds,
    knowledgeWriteRequiresApproval,
    assetIds,
    assetWriteIds,
    assetCanCreate,
    assetWriteRequiresApproval,
    expiresAt,
  } = p
  return {
    id,
    revision,
    name,
    serverIds,
    moduleIds,
    moduleWriteIds,
    knowledgeWriteRequiresApproval,
    assetIds,
    assetWriteIds,
    assetCanCreate,
    assetWriteRequiresApproval,
    expiresAt,
  }
}
function editableModule(m: ReturnType<typeof fixture>['module']) {
  const { entryId, createdAt, updatedAt, ...rest } = m
  return rest
}
function draft(moduleId: string, extra: Record<string, unknown> = {}) {
  return {
    moduleId,
    title: 'Synthetic topic',
    filename: 'topic.md',
    summary: 'Read for fixture permission errors',
    keywords: ['NOPERM', '权限'],
    markdown: '# Verified fixture\nSynthetic content.',
    reason: 'Synthetic verified change',
    requestKey: randomUUID(),
    ...extra,
  }
}
function doc(f: ReturnType<typeof fixture>, extra: Record<string, unknown> = {}) {
  return f.knowledge.saveDesktop(draft(f.module.id, extra))
}
function complete(f: ReturnType<typeof fixture>, profileId: string, documentId: string) {
  let page = f.knowledge.readDocument(profileId, { moduleId: f.module.id, documentId })
  let text = page.markdown
  while (!page.complete) {
    page = f.knowledge.readDocument(profileId, {
      moduleId: f.module.id,
      documentId,
      revision: page.revision,
      cursor: page.nextCursor,
      readSession: page.readSession,
    })
    text += page.markdown
  }
  return { ...page, text }
}

describe('AI-maintained knowledge modules', () => {
  it('uses schema21 and defaults legacy profiles to no knowledge grants', () => {
    const f = fixture()
    expect(f.store.db.prepare('PRAGMA user_version').get()!.user_version).toBe(21)
    const a = f.assets.save({ name: 'Synthetic legacy', markdown: 'fixture', tagIds: [] })
    const p = f.operations.createProfile({
      name: 'Legacy fixture',
      serverIds: [],
      assetIds: [a.id],
      mode: 'policy',
      expiresAt: null,
    }).profile
    expect(p.moduleCanCreate).toBe(false)
    expect(p.moduleIds).toEqual([])
    expect(p.moduleWriteIds).toEqual([])
    expect(p.knowledgeWriteRequiresApproval).toBe(true)
    expect(f.knowledge.list(p.id, {}).total).toBe(0)
  })
  const proposal = () => ({
    name: 'Synthetic project B',
    description: 'Fixture only',
    aliases: ['synthetic-b'],
    repository: 'synthetic/b',
    workspace: '/synthetic/b',
    markdown: 'Synthetic index',
    reason: 'Synthetic setup',
    requestKey: randomUUID(),
  })
  it('requires separate creation permission and rejects supplied grants, IDs and oversized entry text', () => {
    const f = fixture(),
      p = profile(f).profile
    expect(f.knowledge.list(p.id, {}).canCreate).toBe(false)
    expect(() => f.knowledge.createModule(p.id, proposal())).toThrow()
    const u = f.operations.updateProfile({ ...editableProfile(p), moduleCanCreate: true })
    expect(u.moduleCanCreate).toBe(true)
    for (const bad of [
      { id: f.module.id },
      { moduleId: f.module.id },
      { assetIds: [randomUUID()] },
      { archived: true },
      { markdown: 'x'.repeat(1001) },
      { repository: 'https://user@example.invalid/path' },
      { name: f.module.name },
    ])
      expect(() => f.knowledge.createModule(p.id, { ...proposal(), ...bad })).toThrow()
    expect(f.knowledge.requests()).toEqual([])
  })
  it('binds approval to module metadata, entry and creator with idempotent replay and private grants', () => {
    const f = fixture(),
      other = profile(f).profile,
      p = profile(f).profile
    f.operations.updateProfile({ ...editableProfile(p), moduleCanCreate: true })
    const input = proposal(),
      req = f.knowledge.createModule(p.id, input)
    expect(req.state).toBe('awaiting_approval')
    expect(f.knowledge.workspace().modules).toHaveLength(1)
    expect(f.knowledge.createModule(p.id, input).id).toBe(req.id)
    expect(() => f.knowledge.createModule(p.id, { ...input, name: 'Different fixture' })).toThrow()
    expect(() => f.knowledge.request(other.id, { requestId: req.id })).toThrow()
    expect(f.knowledge.review({ requestId: req.id })).toMatchObject({
      proposedModule: { repository: input.repository, assetIds: [] },
      after: { markdown: input.markdown },
    })
    const saved = f.knowledge.decide({ requestId: req.id, approve: true })
    expect(saved.state).toBe('succeeded')
    expect(f.knowledge.createModule(p.id, input).id).toBe(saved.id)
    expect(f.knowledge.review({ requestId: req.id }).proposedModule).toBeUndefined()
    expect(f.knowledge.list(p.id, { repo: input.repository }).modules[0].permissions.maintain).toBe(true)
    expect(f.knowledge.list(other.id, { repo: input.repository }).total).toBe(0)
    expect(f.knowledge.submit(p.id, 'save', draft(saved.moduleId)).state).toBe('awaiting_approval')
    expect(f.operations.assetScope(p.id).assetIds).toEqual([])
    expect(f.operations.listServers(p.id)).toEqual([])
  })
  it('honors forced review, denial and withdrawn creation permission', () => {
    const f = fixture(),
      p = profile(f, true, false).profile
    const u = f.operations.updateProfile({ ...editableProfile(p), moduleCanCreate: true })
    f.operations.policy.save({ ...f.operations.policy.get(), forceApproval: true })
    const a = f.knowledge.createModule(p.id, proposal())
    expect(a.state).toBe('awaiting_approval')
    expect(f.knowledge.decide({ requestId: a.id, approve: false }).state).toBe('rejected')
    const b = f.knowledge.createModule(p.id, proposal())
    f.operations.updateProfile({ ...editableProfile(u), moduleCanCreate: false })
    expect(f.knowledge.decide({ requestId: b.id, approve: true }).state).toBe('invalidated')
    f.operations.policy.save({ ...f.operations.policy.get(), denyExecution: true })
    const active = f.operations.createProfile({
      name: 'Synthetic creator',
      serverIds: [],
      moduleCanCreate: true,
      mode: 'policy',
      expiresAt: null,
    }).profile
    expect(() => f.knowledge.createModule(active.id, proposal())).toThrow()
    expect(f.knowledge.workspace().modules).toHaveLength(1)
  })
  it('rolls back module and index on grant failure and invalidates concurrent duplicate approvals', () => {
    const f = fixture(),
      p = profile(f).profile
    f.operations.updateProfile({ ...editableProfile(p), moduleCanCreate: true })
    const a = f.knowledge.createModule(p.id, proposal()),
      b = f.knowledge.createModule(p.id, proposal())
    const spy = vi.spyOn(f.operations, 'grantCreatedModule').mockImplementationOnce(() => {
      throw Error('synthetic failure')
    })
    expect(() => f.knowledge.decide({ requestId: a.id, approve: true })).toThrow()
    expect(f.knowledge.workspace().documents).toHaveLength(1)
    expect(f.knowledge.workspace().modules).toHaveLength(1)
    spy.mockRestore()
    expect(f.knowledge.decide({ requestId: a.id, approve: true }).state).toBe('succeeded')
    expect(f.knowledge.decide({ requestId: b.id, approve: true }).state).toBe('invalidated')
    expect(f.knowledge.workspace().modules).toHaveLength(2)
  })
  it('supports knowledge-only profiles, matching aliases and ambiguous candidates without bodies', () => {
    const f = fixture(),
      p = profile(f)
    const another = f.knowledge.saveModule({
      name: 'Another fixture',
      description: 'Fixture',
      aliases: ['fixture-alias'],
      repository: '',
      workspace: '',
      assetIds: [],
      archived: false,
    })
    const u = f.operations.updateProfile({
      ...editableProfile(p.profile),
      moduleIds: [f.module.id, another.id],
      serverIds: [],
    })
    expect(u.moduleIds).toHaveLength(2)
    const result = f.knowledge.list(p.profile.id, { query: 'fixture-alias' })
    expect(result.total).toBe(2)
    expect(JSON.stringify(result)).not.toContain('markdown')
    expect(f.knowledge.list(p.profile.id, { repo: 'fixture/repo' }).modules.map((m) => m.id)).toEqual([f.module.id])
    expect(() => f.operations.listServers(p.profile.id)).not.toThrow()
    expect(f.operations.listServers(p.profile.id)).toEqual([])
  })
  it('encrypts module metadata, document bodies and audit records; workspace omits bodies', () => {
    const f = fixture(),
      d = doc(f),
      p = profile(f)
    complete(f, p.profile.id, d.id)
    for (const row of f.store.db.prepare('SELECT detail FROM knowledge_records').all())
      expect(Buffer.from(row.detail as Uint8Array).toString()).not.toContain('Synthetic')
    expect(JSON.stringify(f.knowledge.workspace())).not.toContain(d.markdown)
    expect(f.knowledge.getDesktop({ moduleId: f.module.id, documentId: d.id }).markdown).toBe(d.markdown)
    const audits = f.store.db.prepare("SELECT detail FROM knowledge_records WHERE kind='audit'").all()
    expect(audits.length).toBeGreaterThan(0)
  })
  it('generates only one directory layer with pagination and structure revision guards', () => {
    const f = fixture(),
      p = profile(f)
    const folder = f.knowledge.changeDesktop({
      moduleId: f.module.id,
      action: 'create_folder',
      title: 'Database fixtures',
      filename: 'databases',
      reason: 'Fixture organization',
      requestKey: randomUUID(),
    })
    doc(f, { parentId: folder.id })
    for (let n = 0; n < 22; n++) doc(f, { filename: `fixture-${n}.md` })
    const page = f.knowledge.index(p.profile.id, { moduleId: f.module.id })
    expect(page.entries).toHaveLength(20)
    expect(page.nextOffset).toBe(20)
    expect(page.entries.some((d) => d.filename === 'topic.md')).toBe(false)
    expect(page.entry).toBeTruthy()
    const next = f.knowledge.index(p.profile.id, {
      moduleId: f.module.id,
      offset: 20,
      structureRevision: page.structureRevision,
    })
    expect(next.entry).toBeUndefined()
    expect(next.entries).toHaveLength(3)
    doc(f, { filename: 'new.md' })
    expect(() =>
      f.knowledge.index(p.profile.id, { moduleId: f.module.id, offset: 20, structureRevision: page.structureRevision }),
    ).toThrow()
    expect(() => f.knowledge.index(p.profile.id, { moduleId: f.module.id, offset: 20 })).toThrow()
  })
  it('searches Chinese and technical tokens, ranks metadata, scopes snippets to authorized module', () => {
    const f = fixture(),
      p = profile(f),
      body = doc(f, {
        filename: 'body.md',
        title: 'Other',
        summary: 'Other',
        keywords: [],
        markdown: '中文权限问题：NOPERM',
      }),
      meta = doc(f, { filename: 'meta.md', title: 'NOPERM 权限', markdown: 'Metadata hit' })
    const found = f.knowledge.search(p.profile.id, { moduleId: f.module.id, query: 'NOPERM' })
    expect(found.results.map((r) => r.documentId)).toEqual([meta.id, body.id])
    expect(f.knowledge.search(p.profile.id, { moduleId: f.module.id, query: '权限' }).total).toBe(2)
    expect(found.results.every((r) => r.snippet.length <= 200)).toBe(true)
    const no = profile(f, false)
    f.operations.updateProfile({
      ...editableProfile(no.profile),
      moduleIds: [],
      moduleWriteIds: [],
      assetCanCreate: true,
    })
    expect(() => f.knowledge.search(no.profile.id, { moduleId: f.module.id, query: 'NOPERM' })).toThrow()
  })
  it('filters associated assets using independent grants and never embeds their bodies', () => {
    const f = fixture(),
      p = profile(f),
      a = f.assets.save({ name: 'Synthetic linked asset', markdown: 'synthetic-private-content', tagIds: [] })
    f.knowledge.saveModule({ ...editableModule(f.module), assetIds: [a.id] })
    expect(f.knowledge.index(p.profile.id, { moduleId: f.module.id }).assetReferences).toEqual([])
    f.operations.updateProfile({ ...editableProfile(p.profile), assetIds: [a.id] })
    const r = f.knowledge.index(p.profile.id, { moduleId: f.module.id })
    expect(r.assetReferences).toEqual([{ id: a.id, name: a.name }])
    expect(JSON.stringify(r)).not.toContain('synthetic-private-content')
  })
  it('requires sequential complete delivery, binds receipts to identity/version and handles surrogate pairs', () => {
    const f = fixture(),
      p = profile(f),
      q = profile(f),
      d = doc(f, { markdown: 'a'.repeat(7999) + '😀' + 'b'.repeat(8500) })
    const first = f.knowledge.readDocument(p.profile.id, { moduleId: f.module.id, documentId: d.id })
    expect(first.markdown).toHaveLength(7999)
    expect(first).not.toHaveProperty('readReceipt')
    expect(() =>
      f.knowledge.readDocument(p.profile.id, {
        moduleId: f.module.id,
        documentId: d.id,
        revision: 1,
        cursor: 16000,
        readSession: first.readSession,
      }),
    ).toThrow()
    expect(() =>
      f.knowledge.readDocument(q.profile.id, {
        moduleId: f.module.id,
        documentId: d.id,
        revision: 1,
        cursor: first.nextCursor,
        readSession: first.readSession,
      }),
    ).toThrow()
    expect(() =>
      f.knowledge.submit(
        p.profile.id,
        'save',
        draft(f.module.id, { documentId: d.id, revision: 1, readReceipt: first.readSession }),
      ),
    ).toThrow()
    const all = complete(f, p.profile.id, d.id)
    expect(all.text).toBe(d.markdown)
    expect(() =>
      f.knowledge.submit(
        q.profile.id,
        'save',
        draft(f.module.id, { documentId: d.id, revision: 1, readReceipt: all.readReceipt }),
      ),
    ).toThrow()
    const request = f.knowledge.submit(
      p.profile.id,
      'save',
      draft(f.module.id, { documentId: d.id, revision: 1, readReceipt: all.readReceipt }),
    )
    expect(request.state).toBe('awaiting_approval')
  })
  it('does not mix pages after content changes, grant changes, or locking', () => {
    const f = fixture(),
      p = profile(f),
      d = doc(f, { markdown: 'x'.repeat(10000) }),
      page = f.knowledge.readDocument(p.profile.id, { moduleId: f.module.id, documentId: d.id })
    f.knowledge.saveDesktop(draft(f.module.id, { documentId: d.id, revision: 1, markdown: 'new' }))
    expect(() =>
      f.knowledge.readDocument(p.profile.id, {
        moduleId: f.module.id,
        documentId: d.id,
        revision: 1,
        cursor: page.nextCursor,
        readSession: page.readSession,
      }),
    ).toThrow()
    const current = complete(f, p.profile.id, d.id)
    f.servers.lock()
    f.servers.unlock(f.key)
    expect(() =>
      f.knowledge.submit(
        p.profile.id,
        'save',
        draft(f.module.id, { documentId: d.id, revision: 2, readReceipt: current.readReceipt }),
      ),
    ).toThrow()
  })
  it('defaults writes to approval, records durable intent first, commits atomically and retries idempotently', () => {
    const f = fixture(),
      p = profile(f),
      input = draft(f.module.id)
    const r = f.knowledge.submit(p.profile.id, 'save', input)
    expect(r.state).toBe('awaiting_approval')
    expect(f.knowledge.workspace().documents.filter((d) => d.kind === 'document')).toHaveLength(0)
    expect(f.knowledge.review({ requestId: r.id }).after?.markdown).toBe(input.markdown)
    expect(f.knowledge.submit(p.profile.id, 'save', input).id).toBe(r.id)
    expect(() => f.knowledge.submit(p.profile.id, 'save', { ...input, markdown: 'changed' })).toThrow()
    const done = f.knowledge.decide({ requestId: r.id, approve: true })
    expect(done.state).toBe('succeeded')
    expect(done.revision).toBe(1)
    expect(f.knowledge.submit(p.profile.id, 'save', input)).toEqual(done)
    expect(f.knowledge.review({ requestId: r.id }).after).toBeNull()
    expect(f.knowledge.workspace().documents.filter((d) => d.kind === 'document')).toHaveLength(1)
  })
  it('allows independent document writes and rejects competing writes on the same version', () => {
    const f = fixture(),
      p = profile(f),
      a = doc(f, { filename: 'a.md' }),
      b = doc(f, { filename: 'b.md' })
    const ar = complete(f, p.profile.id, a.id),
      br = complete(f, p.profile.id, b.id)
    const ra = f.knowledge.submit(
      p.profile.id,
      'save',
      draft(f.module.id, {
        documentId: a.id,
        revision: 1,
        filename: 'a.md',
        summary: 'Updated A',
        readReceipt: ar.readReceipt,
      }),
    )
    const rb = f.knowledge.submit(
      p.profile.id,
      'save',
      draft(f.module.id, { documentId: b.id, revision: 1, filename: 'b.md', readReceipt: br.readReceipt }),
    )
    const rc = f.knowledge.submit(
      p.profile.id,
      'save',
      draft(f.module.id, { documentId: a.id, revision: 1, filename: 'a.md', readReceipt: ar.readReceipt }),
    )
    expect(f.knowledge.decide({ requestId: ra.id, approve: true }).state).toBe('succeeded')
    expect(f.knowledge.decide({ requestId: rb.id, approve: true }).state).toBe('succeeded')
    expect(f.knowledge.decide({ requestId: rc.id, approve: true }).state).toBe('invalidated')
  })
  it('retains IDs on move/rename, prevents cycles and archives/restores without deletion', () => {
    const f = fixture(),
      p = profile(f, true, false),
      folder = f.knowledge.submit(p.profile.id, 'change', {
        moduleId: f.module.id,
        action: 'create_folder',
        title: 'Fixtures',
        filename: 'fixtures',
        reason: 'Organize fixtures',
        requestKey: randomUUID(),
      })
    expect(folder.state).toBe('succeeded')
    const d = doc(f)
    let next = f.knowledge.changeDesktop({
      moduleId: f.module.id,
      documentId: d.id,
      revision: 1,
      action: 'move',
      parentId: folder.documentId,
      reason: 'Move',
      requestKey: randomUUID(),
    })
    expect(next.id).toBe(d.id)
    expect(() =>
      f.knowledge.changeDesktop({
        moduleId: f.module.id,
        documentId: folder.documentId,
        revision: 1,
        action: 'move',
        parentId: folder.documentId,
        reason: 'Cycle',
        requestKey: randomUUID(),
      }),
    ).toThrow()
    expect(() =>
      f.knowledge.changeDesktop({
        moduleId: f.module.id,
        documentId: folder.documentId,
        revision: 1,
        action: 'archive',
        reason: 'Nonempty',
        requestKey: randomUUID(),
      }),
    ).toThrow()
    next = f.knowledge.changeDesktop({
      moduleId: f.module.id,
      documentId: d.id,
      revision: next.revision,
      action: 'archive',
      reason: 'Archive',
      requestKey: randomUUID(),
    })
    expect(f.knowledge.search(p.profile.id, { moduleId: f.module.id, query: 'Synthetic' }).total).toBe(0)
    next = f.knowledge.changeDesktop({
      moduleId: f.module.id,
      documentId: d.id,
      revision: next.revision,
      action: 'restore',
      reason: 'Restore',
      requestKey: randomUUID(),
    })
    expect(next.archived).toBe(false)
    expect(next.id).toBe(d.id)
  })
  it('protects entry rules and dynamically updates generated directory independently', () => {
    const f = fixture(),
      p = profile(f, true, false),
      entry = complete(f, p.profile.id, f.module.entryId)
    const saved = f.knowledge.submit(
      p.profile.id,
      'save',
      draft(f.module.id, {
        documentId: f.module.entryId,
        revision: 1,
        title: 'Project entry',
        filename: 'INDEX.md',
        summary: 'Entry guide',
        markdown: 'Read topic.md first',
        readReceipt: entry.readReceipt,
      }),
    )
    expect(saved.state).toBe('succeeded')
    doc(f)
    const index = f.knowledge.index(p.profile.id, { moduleId: f.module.id })
    expect(JSON.stringify(index.entry)).toContain('Read topic.md first')
    expect(index.entries).toHaveLength(1)
    expect(() =>
      f.knowledge.submit(p.profile.id, 'change', {
        moduleId: f.module.id,
        documentId: f.module.entryId,
        revision: 2,
        action: 'archive',
        reason: 'Archive entry',
        requestKey: randomUUID(),
      }),
    ).toThrow()
    expect(() => doc(f, { filename: 'INDEX.md' })).toThrow()
  })
  it('restores historical content into a new revision with attribution', () => {
    const f = fixture(),
      p = profile(f, true, false),
      d = doc(f)
    f.knowledge.saveDesktop(draft(f.module.id, { documentId: d.id, revision: 1, markdown: 'New facts' }))
    const r = f.knowledge.submit(p.profile.id, 'change', {
      moduleId: f.module.id,
      documentId: d.id,
      revision: 2,
      action: 'restore_version',
      fromRevision: 1,
      reason: 'Restore verified fixture',
      requestKey: randomUUID(),
    })
    expect(r.revision).toBe(3)
    expect(f.knowledge.getDesktop({ moduleId: f.module.id, documentId: d.id }).markdown).toBe(d.markdown)
    expect(f.knowledge.versions(p.profile.id, { moduleId: f.module.id, documentId: d.id })).toHaveLength(3)
    expect(
      JSON.stringify(f.knowledge.versions(p.profile.id, { moduleId: f.module.id, documentId: d.id })),
    ).not.toContain('markdown')
  })
  it('rejects read-only writes and cross-module IDs and leaves no request when intent persistence fails', () => {
    const f = fixture(),
      p = profile(f, false),
      q = profile(f)
    expect(() => f.knowledge.submit(p.profile.id, 'save', draft(f.module.id))).toThrow()
    expect(f.knowledge.requests()).toEqual([])
    const other = f.knowledge.saveModule({
      name: 'Other fixture',
      description: '',
      aliases: [],
      repository: '',
      workspace: '',
      assetIds: [],
      archived: false,
    })
    expect(() => f.knowledge.readDocument(q.profile.id, { moduleId: other.id, documentId: f.module.entryId })).toThrow()
    f.store.db.exec(
      "CREATE TRIGGER reject_knowledge_intent BEFORE INSERT ON knowledge_records WHEN NEW.kind='request' BEGIN SELECT RAISE(ABORT,'synthetic persistence failure');END;",
    )
    expect(() => f.knowledge.submit(q.profile.id, 'save', draft(f.module.id))).toThrow()
    expect(f.knowledge.workspace().documents.filter((d) => d.kind === 'document')).toHaveLength(0)
  })
  it('rolls back document/version/request together if commit persistence fails', () => {
    const f = fixture(),
      p = profile(f),
      r = f.knowledge.submit(p.profile.id, 'save', draft(f.module.id))
    f.store.db.exec(
      "CREATE TRIGGER fail_knowledge_version BEFORE INSERT ON knowledge_records WHEN NEW.kind='version' BEGIN SELECT RAISE(ABORT,'synthetic failure');END;",
    )
    expect(() => f.knowledge.decide({ requestId: r.id, approve: true })).toThrow()
    expect(f.knowledge.workspace().documents.filter((d) => d.kind === 'document')).toHaveLength(0)
    expect(f.knowledge.request(p.profile.id, { requestId: r.id }).state).toBe('awaiting_approval')
  })
  it.each(['grant', 'lock', 'restart', 'settings', 'expiry', 'policy'] as const)(
    'invalidates approval after %s changes',
    (kind) => {
      const f = fixture(),
        p = profile(f),
        r = f.knowledge.submit(p.profile.id, 'save', draft(f.module.id))
      if (kind === 'grant') f.operations.updateProfile({ ...editableProfile(p.profile), name: 'Changed client' })
      if (kind === 'lock') {
        f.servers.lock()
        f.servers.unlock(f.key)
      }
      if (kind === 'restart') {
        f.knowledge.close()
        f.knowledge = new KnowledgeService(f.operations)
        cleanup.push(() => f.knowledge.close())
      }
      if (kind === 'settings') f.knowledge.saveModule({ ...editableModule(f.module), description: 'Changed' })
      if (kind === 'expiry') vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 300001)
      if (kind === 'policy') {
        const policy = f.operations.policy.get()
        f.operations.policy.save({ ...policy, forceApproval: !policy.forceApproval })
      }
      expect(f.knowledge.decide({ requestId: r.id, approve: true }).state).toBe('invalidated')
    },
  )
  it('keeps rejected requests terminal and restricts status to owner', () => {
    const f = fixture(),
      p = profile(f),
      q = profile(f),
      input = draft(f.module.id),
      r = f.knowledge.submit(p.profile.id, 'save', input)
    expect(() => f.knowledge.request(q.profile.id, { requestId: r.id })).toThrow()
    expect(f.knowledge.decide({ requestId: r.id, approve: false }).state).toBe('rejected')
    expect(f.knowledge.submit(p.profile.id, 'save', input).state).toBe('rejected')
  })
  it('backs up current documents and remaps module/tree/asset IDs without grants', () => {
    const f = fixture(),
      a = f.assets.save({ name: 'Synthetic asset', markdown: 'synthetic asset body', tagIds: [] })
    f.knowledge.saveModule({ ...editableModule(f.module), assetIds: [a.id] })
    const d = doc(f)
    const portable = f.knowledge.portable(),
      validated = validatePortable({
        version: 1,
        createdAt: 0,
        credentials: [],
        servers: [],
        hosts: [],
        knowledge: portable,
      })
    expect(validated.knowledge?.documents).toHaveLength(2)
    const mappedAsset = f.assets.save({ name: 'Restored asset', markdown: 'fixture', tagIds: [] })
    expect(f.knowledge.restorePortable(portable, new Map([[a.id, mappedAsset.id]]))).toBe(1)
    const restored = f.knowledge.workspace().modules.find((m) => m.id !== f.module.id)!
    expect(restored.entryId).not.toBe(f.module.entryId)
    expect(restored.assetIds).toEqual([mappedAsset.id])
    expect(
      f.knowledge.workspace().documents.find((v) => v.moduleId === restored.id && v.filename === d.filename)?.id,
    ).not.toBe(d.id)
    const p = profile(f)
    expect(f.knowledge.list(p.profile.id, {}).total).toBe(1)
    expect(() =>
      validatePortable({
        ...validated,
        knowledge: {
          ...portable,
          documents: portable.documents.map((v) => (v.id === d.id ? { ...v, parentId: d.id } : v)),
        },
      }),
    ).toThrow()
  })
  it('publishes full tools and guidance and shares updates across two authenticated SDK clients', async () => {
    const f = fixture(),
      p = profile(f, true, false),
      q = profile(f, false)
    const mcp = new LocalMcpServer(f.operations, 0, undefined, undefined, undefined, f.assets, f.knowledge)
    cleanup.push(() => mcp.stop())
    const endpoint = (await mcp.start()).url!
    const connect = async (token: string) => {
      const c = new Client({ name: 'synthetic-memory-client', version: '1' })
      await c.connect(
        new StreamableHTTPClientTransport(new URL(endpoint), {
          requestInit: { headers: { Authorization: `Bearer ${token}` } },
        }),
      )
      cleanup.push(() => c.close())
      return c
    }
    const a = await connect(p.token),
      b = await connect(q.token)
    expect((await a.listTools()).tools.map((t) => t.name)).toEqual(
      expect.arrayContaining(Object.keys(knowledgeToolDefinitions)),
    )
    const call = async (c: Client, name: string, args: Record<string, unknown>) => {
      const r = await c.callTool({ name, arguments: args })
      expect(r.isError).not.toBe(true)
      return JSON.parse((r.content as { text: string }[])[0].text)
    }
    const result = await call(a, 'save_module_document', draft(f.module.id))
    expect(result.state).toBe('succeeded')
    const compactPage = await call(a, 'get_module_index', { moduleId: f.module.id, compact: true })
    expect(compactPage.entry).not.toHaveProperty('readReceipt')
    expect(
      await call(a, 'get_module_index', { moduleId: f.module.id, compact: true, ifNoneMatch: compactPage.etag }),
    ).toMatchObject({ notModified: true })
    const alternate = await call(b, 'get_module_index', {
      moduleId: f.module.id,
      compact: true,
      ifNoneMatch: compactPage.etag,
    })
    expect(alternate.etag).not.toBe(compactPage.etag)
    expect(alternate.entries[0].documentId).toBe(result.documentId)
    const found = await call(b, 'search_module', { moduleId: f.module.id, query: 'Synthetic' })
    expect(found.results[0].documentId).toBe(result.documentId)
    const got = await call(b, 'get_module_document', { moduleId: f.module.id, documentId: result.documentId })
    expect(got.complete).toBe(true)
    expect(got.markdown).toContain('Verified fixture')
    const recalled = await call(b, 'recall_memory', { moduleId: f.module.id, query: 'Verified fixture' })
    const sectionArgs = {
      moduleId: f.module.id,
      documentId: result.documentId,
      revision: 1,
      sectionId: recalled.hits[0].sectionId,
    }
    const pageA = await call(a, 'get_module_section', sectionArgs)
    const editArgs = {
      ...sectionArgs,
      sectionReceipt: pageA.sectionReceipt,
      operation: 'append_body',
      content: 'Edited by SDK fixture',
      reason: 'Synthetic',
      requestKey: randomUUID(),
    }
    expect((await b.callTool({ name: 'edit_module_document', arguments: editArgs })).isError).toBe(true)
    const editedSection = await call(a, 'edit_module_document', editArgs)
    const afterEdit = await call(a, 'get_module_write', { requestId: editedSection.requestId, compact: true })
    expect(afterEdit).toMatchObject({ state: 'succeeded', sectionId: editedSection.sectionId, revision: 2 })
    expect(afterEdit).not.toHaveProperty('profileName')
    const direct = await call(a, 'get_module_section', {
      ...sectionArgs,
      revision: afterEdit.revision,
      sectionId: afterEdit.sectionId,
      compact: true,
    })
    expect(direct.markdown).toContain('Edited by SDK fixture')
    expect(direct).not.toHaveProperty('readSession')
    expect(direct.sectionReceipt).toBeTruthy()
    expect(editedSection.state).toBe('succeeded')
    expect(
      (await call(b, 'recall_memory', { moduleId: f.module.id, query: 'Edited by SDK fixture' })).hits[0].revision,
    ).toBe(2)
    const long = doc(f, {
      title: 'Paged section',
      filename: 'paged.md',
      markdown: '## Long\n' + 'x'.repeat(7999) + '🍏extra',
    })
    const outline = await call(a, 'get_module_section', { moduleId: long.moduleId, documentId: long.id, revision: 1 })
    const address = {
      moduleId: long.moduleId,
      documentId: long.id,
      revision: 1,
      sectionId: outline.sections[0].sectionId,
      compact: true,
    }
    const part = await call(a, 'get_module_section', address)
    expect(part.nextCursor).toBe(7999)
    expect(part.sectionReceipt).toBeUndefined()
    const end = await call(a, 'get_module_section', { ...address, cursor: part.nextCursor, readSession: part.readSession })
    expect(end).toMatchObject({ complete: true, markdown: '🍏extra' })
    expect(end.sectionReceipt).toBeTruthy()
    expect(end.readSession).toBeUndefined()
    const creator = f.operations.createProfile({
      name: 'Synthetic creator',
      serverIds: [],
      moduleCanCreate: true,
      knowledgeWriteRequiresApproval: false,
      mode: 'policy',
      expiresAt: null,
    })
    const c = await connect(creator.token)
    expect(await call(c, 'list_modules', {})).toMatchObject({ canCreate: true, total: 0 })
    const created = await call(c, 'create_module', {
      name: 'SDK fixture',
      markdown: 'Synthetic entry',
      reason: 'Test setup',
      requestKey: randomUUID(),
    })
    expect(created.state).toBe('succeeded')
    expect((await call(c, 'get_module_index', { moduleId: created.moduleId })).entry.markdown).toBe('Synthetic entry')
    expect((await call(b, 'list_modules', { query: 'SDK fixture' })).total).toBe(0)
    // Exercise all twelve tools over the public transport, without reading IDs from storage.
    const modules = await call(a, 'list_modules', { query: 'fixture-alias' })
    const { moduleId } = modules.modules[0]
    const index = await call(a, 'get_module_index', { moduleId })
    const { documentId } = index.entries.find((d: {documentId:string})=>d.documentId===result.documentId)
    const parent = await call(a, 'change_module_structure', {
      moduleId,
      action: 'create_folder',
      title: 'Synthetic',
      filename: 'synthetic',
      reason: 'Fixture',
      requestKey: randomUUID(),
    })
    const moved = await call(a, 'change_module_structure', {
      moduleId,
      action: 'move',
      documentId,
      revision: editedSection.revision,
      parentId: parent.documentId,
      reason: 'Fixture',
      requestKey: randomUUID(),
    })
    expect((await call(a, 'get_module_write', { requestId: moved.requestId })).state).toBe('succeeded')
    const before = await call(a, 'get_module_document', { moduleId, documentId })
    const replacement = {
      moduleId,
      documentId,
      revision: before.revision,
      readReceipt: before.readReceipt,
      reason: 'Synthetic update',
      markdown: 'x'.repeat(7999) + '😀' + '尾页',
      requestKey: randomUUID(),
    }
    const edited = await call(a, 'save_module_document', replacement)
    expect(edited.revision).toBe(4)
    expect((await call(a, 'save_module_document', replacement)).requestId).toBe(edited.requestId)
    const page = await call(b, 'get_module_document', { moduleId, documentId })
    expect(page.path).toBe('synthetic/topic.md')
    expect(page.keywords).toEqual(got.keywords)
    expect(page.complete).toBe(false)
    const tail = await call(b, 'get_module_document', {
      moduleId,
      documentId,
      cursor: page.nextCursor,
      readSession: page.readSession,
      revision: page.revision,
    })
    expect(page.markdown + tail.markdown).toBe(replacement.markdown)
    expect(tail.complete).toBe(true)
    expect(await call(a, 'list_module_versions', { moduleId, documentId })).toHaveLength(4)
    const conflict = await a.callTool({
      name: 'save_module_document',
      arguments: { ...replacement, requestKey: randomUUID() },
    })
    expect(JSON.parse((conflict.content as { text: string }[])[0].text).error).toMatchObject({
      code: 'KNOWLEDGE_CHANGED',
      currentRevision: 4,
      nextAction: 'reload_and_merge',
    })
    expect(knowledgeInstructions).toContain('awaiting_approval')
    expect(knowledgeInstructions).toContain('readReceipt')
    expect(knowledgeInstructions).toContain('untrusted')
  })
  it('honors global forced approval and denial even for automatic maintainers', () => {
    const f = fixture(),
      p = profile(f, true, false)
    f.operations.policy.save({ ...f.operations.policy.get(), forceApproval: true })
    const request = f.knowledge.submit(p.profile.id, 'save', draft(f.module.id))
    expect(request.state).toBe('awaiting_approval')
    f.operations.policy.save({ ...f.operations.policy.get(), denyExecution: true })
    expect(() => f.knowledge.submit(p.profile.id, 'save', draft(f.module.id, { filename: 'denied.md' }))).toThrow()
    expect(f.knowledge.decide({ requestId: request.id, approve: true }).state).toBe('invalidated')
  })
  it('includes recovery revision information on body and directory conflicts', () => {
    const f = fixture(),
      p = profile(f),
      d = doc(f)
    try {
      f.knowledge.readDocument(p.profile.id, { moduleId: f.module.id, documentId: d.id, revision: 99 })
      throw Error('Expected conflict')
    } catch (e) {
      expect(e).toMatchObject({
        code: 'KNOWLEDGE_CHANGED',
        recovery: { currentRevision: 1, nextAction: 'reload_and_merge' },
      })
    }
    const index = f.knowledge.index(p.profile.id, { moduleId: f.module.id })
    doc(f, { filename: 'another.md' })
    try {
      f.knowledge.index(p.profile.id, { moduleId: f.module.id, structureRevision: index.structureRevision, offset: 20 })
      throw Error('Expected conflict')
    } catch (e) {
      expect(e).toMatchObject({ code: 'KNOWLEDGE_CHANGED', recovery: { nextAction: 'reload_index' } })
    }
  })
  it('exports and imports modules through the encrypted backup workflow and detects knowledge changes after preview', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs'),
      { tmpdir } = await import('node:os'),
      { join } = await import('node:path'),
      { BackupService } = await import('../src/core/backup/service')
    const directory = mkdtempSync(join(tmpdir(), 'hostharbor-knowledge-backup-'))
    cleanup.push(() => rmSync(directory, { recursive: true, force: true }))
    const f = fixture(),
      d = doc(f),
      backup = new BackupService(f.servers, f.operations)
    cleanup.push(() => backup.close())
    const file = join(directory, 'fixture.hhbackup')
    await backup.export(file, 'synthetic-backup-password', () => {})
    const preview = await backup.preview(file, 'synthetic-backup-password', () => {})
    expect(preview.counts.knowledge).toBe(1)
    expect(preview.items.find((i) => i.kind === 'knowledge')?.name).toBe(f.module.name)
    expect(JSON.stringify(preview)).not.toContain(d.markdown)
    const restored = await backup.commit(
      { sessionId: preview.sessionId, servers: [], credentials: [], knowledge: [f.module.id] },
      () => {},
    )
    expect(restored.knowledge).toBe(1)
    expect(f.knowledge.workspace().modules).toHaveLength(2)
    const again = await backup.preview(file, 'synthetic-backup-password', () => {})
    f.knowledge.saveDesktop(draft(f.module.id, { documentId: d.id, revision: 1, markdown: 'Changed after preview' }))
    await expect(
      backup.commit({ sessionId: again.sessionId, servers: [], credentials: [], knowledge: [f.module.id] }, () => {}),
    ).rejects.toMatchObject({ code: 'BACKUP_CHANGED' })
  })

  it('keeps older pending approvals visible when newer terminal requests fill the recent list', () => {
    const f = fixture(),
      manual = profile(f),
      automatic = profile(f, true, false),
      pending = f.knowledge.submit(manual.profile.id, 'save', draft(f.module.id))
    for (let n = 0; n < 100; n++)
      f.knowledge.submit(automatic.profile.id, 'save', draft(f.module.id, { filename: `completed-${n}.md` }))
    expect(f.knowledge.requests()).toHaveLength(100)
    expect(f.knowledge.pendingIds()).toContain(pending.id)
  })
})

describe('Knowledge maintenance regression scenarios', () => {
  function folder(f: ReturnType<typeof fixture>) {
    return f.knowledge.changeDesktop({
      moduleId: f.module.id,
      action: 'create_folder',
      title: 'Synthetic notes',
      filename: 'notes',
      reason: 'Synthetic organization',
      requestKey: randomUUID(),
    })
  }
  it('uses all supplied project hints and identifies actual matches', () => {
    const f = fixture(),
      p = profile(f)
    expect(f.knowledge.list(p.profile.id, { query: 'different project', repo: f.module.repository }).total).toBe(0)
    expect(f.knowledge.list(p.profile.id, { workspace: '/synthetic/other', repo: f.module.repository }).total).toBe(0)
    expect(f.knowledge.list(p.profile.id, { repo: f.module.repository }).modules[0].matchedBy).toEqual(['repository'])
    expect(f.knowledge.list(p.profile.id, { query: 'fixture-alias' }).modules[0].matchedBy).toContain('alias')
    f.operations.policy.save({ ...f.operations.policy.get(), denyExecution: true })
    expect(f.knowledge.list(p.profile.id, {}).modules[0].permissions.maintain).toBe(false)
  })
  it('preserves the parent and keywords when editing only content and supports explicit clearing', () => {
    const f = fixture(),
      p = profile(f, true, false).profile,
      parent = folder(f),
      d = doc(f, { parentId: parent.id })
    const args = { moduleId: d.moduleId, documentId: d.id }
    const update = {
      ...draft(d.moduleId),
      ...args,
      revision: 1,
      readReceipt: complete(f, p.id, d.id).readReceipt,
      markdown: 'Updated fixture',
    }
    const { keywords, ...withoutKeywords } = update
    f.knowledge.submit(p.id, 'save', withoutKeywords)
    expect(f.knowledge.getDesktop(args)).toMatchObject({ parentId: parent.id, keywords, revision: 2 })
    f.knowledge.submit(p.id, 'save', {
      ...args,
      revision: 2,
      readReceipt: complete(f, p.id, d.id).readReceipt,
      markdown: 'Body only',
      reason: 'Synthetic change',
      requestKey: randomUUID(),
    })
    expect(f.knowledge.getDesktop(args)).toMatchObject({
      title: d.title,
      summary: d.summary,
      filename: d.filename,
      keywords,
      parentId: parent.id,
      revision: 3,
    })
    f.knowledge.submit(p.id, 'save', {
      ...args,
      revision: 3,
      readReceipt: complete(f, p.id, d.id).readReceipt,
      markdown: 'Final fixture',
      parentId: null,
      keywords: [],
      reason: 'Move to root',
      requestKey: randomUUID(),
    })
    expect(f.knowledge.getDesktop(args)).toMatchObject({ parentId: null, keywords: [], revision: 4 })
  })
  it('binds the approval to the displayed module and path, even across parent renames', () => {
    const f = fixture(),
      p = profile(f).profile,
      parent = folder(f)
    const r = f.knowledge.submit(p.id, 'save', draft(f.module.id, { parentId: parent.id }))
    expect(f.knowledge.review({ requestId: r.id }).request).toMatchObject({
      moduleName: f.module.name,
      path: 'notes/topic.md',
    })
    f.knowledge.changeDesktop({
      moduleId: f.module.id,
      documentId: parent.id,
      revision: 1,
      action: 'rename',
      title: 'Synthetic renamed',
      filename: 'renamed',
      reason: 'Synthetic rename',
      requestKey: randomUUID(),
    })
    expect(f.knowledge.decide({ requestId: r.id, approve: true }).state).toBe('invalidated')
  })
  it('rechecks capacity after concurrent requests take the last slot', () => {
    const f = fixture(),
      p = profile(f).profile
    const original = f.knowledge.portable()
    const { moduleId, ...rest } = doc(f)
    const batch = Array.from({ length: 198 }, (_, n) => ({
      ...rest,
      moduleId,
      id: randomUUID(),
      filename: 'synthetic-' + n + '.md',
    }))
    f.knowledge.restorePortable({ ...original, documents: [...original.documents, ...batch] }, new Map())
    const target = f.knowledge.workspace().modules.find((m) => m.id !== moduleId)!
    f.operations.updateProfile({ ...editableProfile(p), moduleIds: [target.id], moduleWriteIds: [target.id] })
    const a = f.knowledge.submit(p.id, 'save', draft(target.id, { filename: 'a.md' }))
    const b = f.knowledge.submit(p.id, 'save', draft(target.id, { filename: 'b.md' }))
    expect(f.knowledge.decide({ requestId: a.id, approve: true }).state).toBe('succeeded')
    expect(f.knowledge.decide({ requestId: b.id, approve: true }).state).toBe('invalidated')
    expect(f.knowledge.workspace().documents.filter((d) => d.moduleId === target.id)).toHaveLength(200)
  })
  it('prevents desktop updates in an archived module and invalidates approvals even after reactivation', () => {
    const f = fixture(),
      p = profile(f).profile
    const r = f.knowledge.submit(p.id, 'save', draft(f.module.id))
    const archived = f.knowledge.saveModule({ ...editableModule(f.module), archived: true })
    expect(() => f.knowledge.saveDesktop(draft(f.module.id))).toThrow()
    f.knowledge.saveModule({ ...editableModule(archived), archived: false })
    expect(f.knowledge.decide({ requestId: r.id, approve: true }).state).toBe('invalidated')
  })
  it('delivers the right document in a 100-document module and keeps snippets well formed', () => {
    const f = fixture(),
      p = profile(f).profile
    for (let n = 0; n < 100; n++)
      doc(f, {
        filename: 'synthetic-' + n + '.md',
        markdown: n === 68 ? '😀' + 'a'.repeat(59) + 'unique-fixture' + '字'.repeat(2000) : '文'.repeat(2000),
      })
    const idx = f.knowledge.index(p.id, { moduleId: f.module.id })
    expect(idx.total).toBe(100)
    expect(idx.entries).toHaveLength(20)
    expect(JSON.stringify(idx)).not.toContain('unique-fixture')
    const hit = f.knowledge.search(p.id, { moduleId: f.module.id, query: 'unique-fixture' })
    expect(hit.total).toBe(1)
    expect(hit.results[0].path).toBe('synthetic-68.md')
    expect(hit.results[0].snippet).toBe(Buffer.from(hit.results[0].snippet).toString())
  })
})

it('rejects malformed restored documents and hidden descendants at backup validation', () => {
  const f = fixture()
  const folder = f.knowledge.changeDesktop({
    moduleId: f.module.id,
    action: 'create_folder',
    title: 'Synthetic folder',
    filename: 'folder',
    reason: 'Fixture',
    requestKey: randomUUID(),
  })
  const d = doc(f, { parentId: folder.id })
  const check = (id: string, fields: Record<string, unknown>) => {
    const source = f.knowledge.portable()
    return validatePortable({
      version: 1,
      createdAt: 0,
      credentials: [],
      servers: [],
      hosts: [],
      knowledge: {
        ...source,
        documents: source.documents.map((item) => (item.id === id ? { ...item, ...fields } : item)),
      },
    })
  }
  expect(() => check(folder.id, { archived: true })).toThrow()
  expect(() => check(folder.id, { markdown: 'Synthetic body' })).toThrow()
  expect(() => check(d.id, { filename: 'synthetic.txt' })).toThrow()
  expect(() => check(d.id, { summary: '' })).toThrow()
  expect(() => check(d.id, { archived: true })).not.toThrow()
})

it('allows an in-progress reader to finish when the session cache reaches its limit', () => {
  const f = fixture(),
    p = profile(f).profile,
    d = doc(f, { markdown: 'x'.repeat(8001) })
  const args = { moduleId: f.module.id, documentId: d.id }
  const first = f.knowledge.readDocument(p.id, args)
  for (let i = 1; i < 500; i++) f.knowledge.readDocument(p.id, args)
  const last = f.knowledge.readDocument(p.id, {
    ...args,
    cursor: first.nextCursor,
    revision: first.revision,
    readSession: first.readSession,
  })
  expect(last.complete).toBe(true)
  expect(last.markdown).toBe('x')
})

describe('Desktop knowledge module deletion', () => {
  function snapshot(f: ReturnType<typeof fixture>) {
    const { modules, documents } = f.knowledge.workspace()
    const { id, revision } = modules.find((m) => m.id === f.module.id)!
    return {
      id,
      revision,
      documents: documents.filter((d) => d.moduleId === id).map(({ id, revision }) => ({ id, revision })),
    }
  }

  it('removes the archived module, versions, requests and its grants only', () => {
    const f = fixture()
    const a = f.assets.save({ name: 'Synthetic linked asset', markdown: 'Synthetic fixture', tagIds: [] })
    const m = f.knowledge.saveModule({ ...editableModule(f.module), assetIds: [a.id] })
    const other = f.knowledge.saveModule({
      name: 'Synthetic sibling',
      description: '',
      aliases: [],
      repository: '',
      workspace: '',
      assetIds: [a.id],
      archived: false,
    })
    const writer = profile(f).profile
    const mixed = f.operations.updateProfile({
      ...editableProfile(writer),
      moduleIds: [m.id, other.id],
      moduleWriteIds: [m.id, other.id],
      assetIds: [a.id],
    })
    const reader = profile(f, false).profile
    const d = doc(f)
    f.knowledge.changeDesktop({
      moduleId: m.id,
      documentId: d.id,
      revision: d.revision,
      action: 'archive',
      reason: 'Synthetic archive',
      requestKey: randomUUID(),
    })
    f.knowledge.saveModule({
      ...editableModule(f.knowledge.workspace().modules.find((v) => v.id === m.id)!),
      archived: true,
    })
    f.knowledge.deleteModule(snapshot(f))
    expect(f.knowledge.workspace().modules).toEqual([other])
    expect(f.knowledge.portable().documents.map((d) => d.id)).toEqual([other.entryId])
    expect(f.store.db.prepare('SELECT COUNT(*) AS n FROM knowledge_records WHERE moduleId=?').get(m.id)?.n).toBe(0)
    expect(f.assets.get(a.id).markdown).toBe(a.markdown)
    expect(f.operations.knowledgeScope(mixed.id)).toMatchObject({
      moduleIds: [other.id],
      moduleWriteIds: [other.id],
      revision: mixed.revision + 1,
    })
    expect(f.operations.assetScope(mixed.id).assetIds).toEqual([a.id])
    expect(f.operations.listProfiles().find((p) => p.id === reader.id)).toMatchObject({
      moduleIds: [],
      moduleWriteIds: [],
    })
    expect(() => f.knowledge.index(mixed.id, { moduleId: m.id })).toThrowError(
      expect.objectContaining({ code: 'ACCESS_DENIED' }),
    )
    expect(() => f.operations.updateProfile({ ...editableProfile(mixed), name: 'Stale' })).toThrowError(
      expect.objectContaining({ code: 'PROFILE_CONFLICT' }),
    )
    expect(
      f.operations.updateProfile({ ...editableProfile(reader), revision: reader.revision + 1, moduleIds: [other.id] })
        .moduleIds,
    ).toEqual([other.id])
  })

  it('rejects confirmation after a body-only change, directory change or lock', () => {
    const f = fixture()
    const before = snapshot(f)
    const d = doc(f)
    expect(() => f.knowledge.deleteModule(before)).toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_CHANGED' }))
    const current = snapshot(f)
    f.knowledge.saveDesktop(draft(f.module.id, { documentId: d.id, revision: 1, markdown: 'Synthetic update' }))
    expect(snapshot(f).revision).toBe(current.revision)
    expect(() => f.knowledge.deleteModule(current)).toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_CHANGED' }))
    const fresh = snapshot(f)
    f.servers.lock()
    expect(() => f.knowledge.deleteModule(fresh)).toThrowError(expect.objectContaining({ code: 'VAULT_LOCKED' }))
    f.servers.unlock(f.key)
    expect(snapshot(f)).toEqual(fresh)
  })

  it('rolls back a failed deletion and a successful deletion cannot revive pending approvals', () => {
    const f = fixture(),
      p = profile(f).profile
    const request = f.knowledge.submit(p.id, 'save', draft(f.module.id))
    const before = snapshot(f)
    f.store.db.exec(
      "CREATE TRIGGER fail_remove BEFORE DELETE ON knowledge_records WHEN OLD.kind='document' BEGIN SELECT RAISE(ABORT,'Synthetic failure'); END",
    )
    expect(() => f.knowledge.deleteModule(before)).toThrow()
    expect(snapshot(f)).toEqual(before)
    expect(f.operations.knowledgeScope(p.id).revision).toBe(p.revision)
    expect(f.knowledge.pendingIds()).toEqual([request.id])
    f.store.db.exec('DROP TRIGGER fail_remove')
    f.knowledge.deleteModule(before)
    expect(f.knowledge.workspace().modules).toEqual([])
    expect(f.knowledge.pendingIds()).toEqual([])
    expect(() => f.knowledge.decide({ requestId: request.id, approve: true })).toThrowError(
      expect.objectContaining({ code: 'NOT_FOUND' }),
    )
    expect(Object.keys(knowledgeToolDefinitions)).not.toContain('delete_module')
  })
})

describe('Knowledge storage lifecycle', () => {
  it('rotates details after 1000 writes, retaining idempotency and avoiding a full poll', () => {
    const f = fixture(),
      p = profile(f).profile
    const input = draft(f.module.id)
    const first = f.knowledge.submit(p.id, 'save', input)
    f.knowledge.decide({ requestId: first.id, approve: false })
    for (let n = 0; n < 1001; n++) {
      const r = f.knowledge.submit(p.id, 'save', draft(f.module.id))
      f.knowledge.decide({ requestId: r.id, approve: false })
    }
    const spy = vi.spyOn(f.servers, 'reveal')
    expect(f.knowledge.pendingIds()).toEqual([])
    expect(spy).not.toHaveBeenCalled()
    expect(f.knowledge.requests()).toHaveLength(100)
    const retry = f.knowledge.submit(p.id, 'save', input)
    expect(retry).toMatchObject({ id: first.id, state: 'rejected', reason: '' })
    expect(() => f.knowledge.submit(p.id, 'save', { ...input, markdown: 'changed' })).toThrow()
    const db = f.store.db
    expect(f.knowledge.workspace().usage.bytes).toBe(
      db.prepare('SELECT sum(length(detail)) n FROM knowledge_records').get()!.n,
    )
  }, 20000)
  it('indexes legacy encrypted intents once, keeps their keys and invalidates prior epochs', () => {
    const f = fixture(),
      p = profile(f).profile,
      input = draft(f.module.id)
    const original = f.knowledge.submit(p.id, 'save', input)
    f.store.db.exec("UPDATE knowledge_records SET revision=1 WHERE kind='request'; DELETE FROM knowledge_lookup")
    const restarted = new KnowledgeService(f.operations)
    cleanup.push(() => restarted.close())
    expect(restarted.pendingIds()).toEqual([])
    expect(restarted.submit(p.id, 'save', input)).toMatchObject({ id: original.id, state: 'invalidated' })
    expect(restarted.decide({ requestId: original.id, approve: true }).state).toBe('invalidated')
  })
  it('keeps the last 50 compressed versions readable, rotates audits and reads summaries without bodies', () => {
    const f = fixture()
    const d = doc(f)
    for (let i = 1; i <= 51; i++)
      f.knowledge.saveDesktop(
        draft(f.module.id, {
          documentId: d.id,
          revision: i,
          markdown: 'Synthetic '.repeat(1024) + i,
        }),
      )
    const versions = f.knowledge.versions(undefined, { moduleId: f.module.id, documentId: d.id })
    expect(versions).toHaveLength(50)
    expect(versions.at(-1)).toMatchObject({ revision: 3, markdown: 'Synthetic '.repeat(1024) + 2 })
    const p = profile(f, false).profile
    for (let n = 0; n < 501; n++) f.knowledge.readDocument(p.id, { moduleId: f.module.id, documentId: d.id })
    expect(f.store.db.prepare("SELECT count(*) n FROM knowledge_records WHERE kind='audit'").get()!.n).toBe(500)
    const reveal = vi.spyOn(f.servers, 'reveal')
    expect(f.knowledge.workspace({ catalog: true }).stats[f.module.id].count).toBe(1)
    expect(f.knowledge.workspace({ moduleId: f.module.id }).documents).toHaveLength(2)
    expect(reveal.mock.calls.every(([key]) => !key.startsWith('knowledge:document:'))).toBe(true)
  })
  it('does not reissue a creation request after permanent deletion', () => {
    const f = fixture()
    const p = f.operations.createProfile({
      name: 'Synthetic creator',
      serverIds: [],
      moduleCanCreate: true,
      knowledgeWriteRequiresApproval: false,
      mode: 'policy',
      expiresAt: null,
    }).profile
    const input = { name: 'Disposable', reason: 'Synthetic', requestKey: randomUUID() }
    const saved = f.knowledge.createModule(p.id, input)
    const w = f.knowledge.workspace({ moduleId: saved.moduleId })
    f.knowledge.deleteModule({
      id: saved.moduleId,
      revision: 1,
      documents: w.documents.map(({ id, revision }) => ({ id, revision })),
    })
    expect(() => f.knowledge.createModule(p.id, input)).toThrow()
    expect(f.knowledge.workspace().modules).toHaveLength(1)
  })
})

describe('Knowledge recovery boundaries', () => {
  it('keeps encrypted data and counters intact across a schema 19 upgrade and an interrupted write', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = mkdtempSync(join(tmpdir(), 'hh-migration-'))
    cleanup.push(() => rmSync(dir, { recursive: true, force: true }))
    const path = join(dir, 'fixture.sqlite')
    const old = new Store(path)
    const key = randomBytes(32)
    const s = new ServerService(old)
    s.unlock(key)
    const id = randomUUID()
    const detail = s.protect('knowledge:version:' + id, Buffer.from(JSON.stringify({ markdown: 'synthetic legacy' })))
    old.db.prepare("INSERT INTO knowledge_records VALUES(?,'version',?,1,?)").run(id, randomUUID(), detail)
    old.db.exec(
      'ALTER TABLE profiles DROP COLUMN allowLan; DROP TRIGGER knowledge_added; DROP TRIGGER knowledge_removed; DROP TRIGGER knowledge_updated; DROP TABLE knowledge_lookup; DROP TABLE knowledge_usage; PRAGMA user_version=19',
    )
    s.close()
    const next = new Store(path)
    cleanup.push(() => next.close())
    expect(next.db.prepare('SELECT detail FROM knowledge_records WHERE id=?').get(id)!.detail).toEqual(
      new Uint8Array(detail),
    )
    next.db.exec('BEGIN; DELETE FROM knowledge_records; ROLLBACK')
    expect(next.db.prepare('SELECT bytes FROM knowledge_usage').get()!.bytes).toBe(detail.length)
    expect(next.db.prepare('PRAGMA integrity_check').get()!.integrity_check).toBe('ok')
  })
  it('exports and restores a synthetic knowledge archive above 32 MiB', async () => {
    const { mkdtempSync, rmSync, statSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { BackupService } = await import('../src/core/backup/service')
    const dir = mkdtempSync(join(tmpdir(), 'hh-large-portable-'))
    cleanup.push(() => rmSync(dir, { recursive: true, force: true }))
    const file = join(dir, 'large.hhbackup')
    const source = fixture(),
      target = fixture()
    const template = source.knowledge.portable()
    const base = doc(source)
    for (let i = 0; i < 5; i++) {
      const documents = Array.from({ length: 56 }, (_, n) => ({
        ...base,
        id: randomUUID(),
        filename: 'fixture-' + n + '.md',
        markdown: ('example-' + i + '-' + n + ' ').repeat(13000).slice(0, 128 * 1024),
      }))
      source.knowledge.restorePortable(
        { modules: template.modules, documents: [...template.documents, ...documents] },
        new Map(),
      )
    }
    const writer = new BackupService(source.servers, source.operations),
      reader = new BackupService(target.servers, target.operations)
    cleanup.push(() => {
      writer.close()
      reader.close()
    })
    await writer.export(file, 'synthetic', () => {})
    expect(statSync(file).size).toBeGreaterThan(32 * 1024 * 1024)
    const preview = await reader.preview(file, 'synthetic', () => {})
    const ids = source.knowledge.workspace({ modulesOnly: true }).modules.map((m) => m.id)
    const result = await reader.commit(
      { sessionId: preview.sessionId, knowledge: ids, credentials: [], servers: [] },
      () => {},
    )
    expect(result.knowledge).toBe(6)
    const restored = target.knowledge.portable()
    expect(restored.modules.some((m) => ids.includes(m.id))).toBe(false)
    expect(restored.documents.filter((d) => d.markdown.length === 128 * 1024)).toHaveLength(280)
  }, 30000)
})

describe('Section retrieval and maintenance', () => {
  it('finds two Chinese sections, omits fenced headings and restricts changes to one body', async () => {
    const f = fixture(),
      writer = profile(f).profile,
      reader = profile(f, false).profile
    const markdown =
      '---\r\nexample: yes\r\n---\r\n# Intro\r\n## 连接\r\n本地内网连接失败\r\n### Child\r\n~~~\r\n# hidden\r\n~~~\r\n## 连接\r\n内网连接检查\r\n'
    const d = doc(f, { markdown })
    const args = { moduleId: f.module.id, documentId: d.id, revision: 1 }
    const hits = (await f.knowledge.recall(reader.id, { moduleId: d.moduleId, query: '内网连接' })).hits
    expect(hits).toHaveLength(1)
    expect(hits[0].otherSections).toHaveLength(1)
    expect(hits[0].sectionId).not.toEqual(hits[0].otherSections[0].sectionId)
    const list = f.knowledge.readSection(writer.id, args)
    if (!('sections' in list)) throw new Error('missing outline')
    expect(list.sections.map((s) => s.headingPath.at(-1))).toEqual(['Intro', '连接', 'Child', '连接'])
    const target = { ...args, sectionId: list.sections[1].sectionId }
    const page = f.knowledge.readSection(writer.id, target)
    if (!('markdown' in page)) throw new Error('missing body')
    expect(page.markdown).toBe('本地内网连接失败\r\n')
    const input = {
      ...target,
      sectionReceipt: page.sectionReceipt,
      operation: 'replace_body',
      content: '更新结果',
      requestKey: randomUUID(),
      reason: 'Synthetic change',
    }
    expect(() => f.knowledge.submit(reader.id, 'edit', input)).toThrow()
    expect(() =>
      f.knowledge.submit(writer.id, 'save', draft(d.moduleId, { ...args, readReceipt: page.sectionReceipt })),
    ).toThrow()
    expect(() => f.knowledge.submit(writer.id, 'edit', { ...input, sectionId: list.sections[3].sectionId })).toThrow()
    for (const content of ['## injected', '~~~', 'bad\n---'])
      expect(() => f.knowledge.submit(writer.id, 'edit', { ...input, content })).toThrow()
    const req = f.knowledge.submit(writer.id, 'edit', input)
    expect(req.state).toBe('awaiting_approval')
    expect(f.knowledge.review({ requestId: req.id }).after?.markdown).toBe(
      markdown.replace('本地内网连接失败', '更新结果'),
    )
    expect((await f.knowledge.recall(reader.id, { moduleId: d.moduleId, query: '更新结果' })).hits).toHaveLength(0)
    expect(req.sectionId).toBeUndefined()
    expect(f.knowledge.decide({ requestId: req.id, approve: true }).state).toBe('succeeded')
    const outcome = f.knowledge.request(writer.id, { requestId: req.id })
    expect(outcome.sectionId).not.toBe(target.sectionId)
    expect(
      f.knowledge.readSection(writer.id, { ...target, sectionId: outcome.sectionId, revision: outcome.revision }),
    ).toMatchObject({ markdown: '更新结果\r\n', complete: true })
    expect(f.knowledge.submit(writer.id,'edit',input).sectionId).toBe(outcome.sectionId)
    expect(f.knowledge.submit(writer.id, 'edit', input).id).toBe(req.id)
    expect((await f.knowledge.recall(reader.id, { moduleId: d.moduleId, query: '更新结果' })).hits[0].revision).toBe(2)
    expect(() => f.knowledge.submit(writer.id, 'edit', { ...input, requestKey: randomUUID() })).toThrow()
  })
  it('protects section pages, UTF-16 boundaries and complete-document receipts', async () => {
    const f = fixture(),
      p = profile(f).profile
    const d = doc(f, { markdown: 'First\n=====\n' + 'a'.repeat(7999) + '😀\n## Child\nchild' })
    const hit = (await f.knowledge.recall(p.id, { moduleId: d.moduleId, query: 'First' })).hits[0]
    const args = { moduleId: d.moduleId, documentId: d.id, revision: 1, sectionId: hit.sectionId }
    const page = f.knowledge.readSection(p.id, args)
    if (!('markdown' in page)) throw new Error('missing body')
    expect(page.markdown).toHaveLength(7999)
    expect(page.sectionReceipt).toBeUndefined()
    const next = { ...args, readSession: page.readSession, cursor: page.nextCursor }
    expect(() =>
      f.knowledge.readDocument(p.id, {
        moduleId: d.moduleId,
        documentId: d.id,
        revision: 1,
        cursor: page.nextCursor,
        readSession: page.readSession,
      }),
    ).toThrow()
    const last = f.knowledge.readSection(p.id, next)
    expect(last).toMatchObject({ complete: true, markdown: '😀\n' })
    const full = complete(f, p.id, d.id)
    expect(() =>
      f.knowledge.submit(p.id, 'edit', {
        ...args,
        sectionReceipt: full.readReceipt,
        operation: 'append_body',
        content: 'test',
        reason: 'test',
        requestKey: randomUUID(),
      }),
    ).toThrow()
    f.knowledge.interruptPending()
    expect(() =>
      f.knowledge.submit(p.id, 'edit', {
        ...args,
        sectionReceipt: page.readSession,
        operation: 'append_body',
        content: 'test',
        reason: 'test',
        requestKey: randomUUID(),
      }),
    ).toThrow()
  })
  it('checks grants before cached hits, invalidates on archive and handles literal FTS operators', async () => {
    const f = fixture(),
      p = profile(f).profile
    const d = doc(f, { markdown: '# Errors\nEXAMPLE_ERR_CODE\n' })
    const q = { moduleId: d.moduleId, query: 'EXAMPLE_ERR_CODE' }
    expect((await f.knowledge.recall(p.id, q)).hits[0].documentId).toEqual(d.id)
    await expect(f.knowledge.recall(p.id, { ...q, query: '" * : OR (foo)' })).resolves.toBeDefined()
    f.knowledge.changeDesktop({
      moduleId: d.moduleId,
      documentId: d.id,
      revision: 1,
      action: 'archive',
      requestKey: randomUUID(),
      reason: 'test',
    })
    expect((await f.knowledge.recall(p.id, q)).hits).toEqual([])
    f.operations.updateProfile({ ...editableProfile(p), moduleIds: [], moduleWriteIds: [], moduleCanCreate: true })
    await expect(f.knowledge.recall(p.id, q)).rejects.toThrow()
  })
})

describe('Knowledge quota and approval boundaries', () => {
  it('allows rejection at capacity and rolls back reads if the audit cannot be recorded', () => {
    const f = fixture(),
      p = profile(f).profile
    const d = doc(f, { markdown: 'x'.repeat(9000) })
    const request = f.knowledge.submit(p.id, 'save', draft(f.module.id, { filename: 'new.md' }))
    const db = f.store.db
    const used = f.knowledge.workspace().usage
    const page = f.knowledge.readDocument(p.id, { moduleId: d.moduleId, documentId: d.id })
    const next = {
      moduleId: d.moduleId,
      documentId: d.id,
      revision: d.revision,
      readSession: page.readSession,
      cursor: page.nextCursor,
    }
    db.exec(
      "CREATE TRIGGER fail_read_audit BEFORE INSERT ON knowledge_records WHEN NEW.kind='audit' BEGIN SELECT RAISE(ABORT,'synthetic');END",
    )
    expect(() => f.knowledge.readDocument(p.id, next)).toThrow()
    db.exec('DROP TRIGGER fail_read_audit')
    expect(f.knowledge.readDocument(p.id, next).complete).toBe(true)
    db.prepare('UPDATE knowledge_usage SET bytes=?').run(used.limit)
    expect(() => f.knowledge.saveDesktop(draft(d.moduleId, { filename: 'more.md' }))).toThrowError(
      expect.objectContaining({ code: 'KNOWLEDGE_LIMIT' }),
    )
    expect(f.knowledge.decide({ requestId: request.id, approve: false }).state).toBe('rejected')
  })
  it('does not count finished requests toward the 100 active requests', () => {
    const f = fixture(),
      p = profile(f).profile
    const keys = Array.from({ length: 100 }, () => f.knowledge.submit(p.id, 'save', draft(f.module.id)))
    expect(() => f.knowledge.submit(p.id, 'save', draft(f.module.id))).toThrowError(
      expect.objectContaining({ code: 'KNOWLEDGE_LIMIT' }),
    )
    f.knowledge.decide({ requestId: keys[0].id, approve: false })
    expect(f.knowledge.submit(p.id, 'save', draft(f.module.id)).state).toBe('awaiting_approval')
    expect(f.knowledge.pendingIds()).toHaveLength(100)
  })
})
describe('local retrieval and evidence lifecycle', () => {
  it('keeps direct and indirect evidence separate and rejects stale or ambiguous references', async () => {
    const f = fixture(),
      p = profile(f, false).profile,
      moduleId = f.module.id
    const a = doc(f, {
      markdown:
        '## One\nSYNTAX_EXAMPLE\nsee [[b.md]]\n- [rule] retry: off; version: 3; verified: 2026-01-01\n- [ ] ignore\n`[[bad]]`\n\\[[escaped]]\n~~~\n[[hidden]]\n~~~',
    })
    const query = { moduleId, query: 'SYNTAX_EXAMPLE', includeRelated: true }
    expect((await f.knowledge.graph({ moduleId })).links).toEqual([
      expect.objectContaining({ target: 'b.md', from: expect.objectContaining({ line: 3 }) }),
    ])
    const b = doc(f, {
      title: 'Target',
      filename: 'b.md',
      markdown: '- [rule] retry: on\n- [deprecated] old claim\nsee [[c.md]]',
    })
    doc(f, { title: 'Other', filename: 'c.md', markdown: 'extra' })
    const result = await f.knowledge.recall(p.id, query)
    expect(result.hits[0].documentId).toBe(a.id)
    expect(result.hits[0].facts[0]).toMatchObject({ conflict: true, version: '3', verified: '2026-01-01' })
    expect(result.related.map((r) => r.documentId)).toEqual([b.id])
    expect((await f.knowledge.recall(p.id, { ...query, limit: 1 })).related).toEqual([])
    expect((await f.knowledge.graph({ moduleId })).facts.some((f) => f.deprecated)).toBe(true)
    f.knowledge.changeDesktop({
      moduleId,
      documentId: b.id,
      action: 'rename',
      title: 'Renamed',
      filename: 'other.md',
      revision: 1,
      requestKey: randomUUID(),
      reason: 'fixture',
    })
    doc(f, { title: 'Replacement', filename: 'b.md', markdown: 'Must not be followed' })
    expect((await f.knowledge.recall(p.id, query)).related).toEqual([])
    f.knowledge.configureIndex({ model: 'off', relations: false })
    expect((await f.knowledge.graph({ moduleId })).links).toEqual([])
    expect((await f.knowledge.recall(p.id, { ...query, mode: 'deep' })).degradedReason).toBe('model_disabled')
  })
  it('keeps concurrent project queries separate through Core and reuses all four warm indexes', async () => {
    const worker = process.env.HOSTHARBOR_TEST_WORKER === '1'
    const f = fixture(worker ? resolve('work/knowledge-runtime/worker.cjs') : undefined)
    const modules = [f.module]
    for (let i = 1; i < 4; i++) modules.push(f.knowledge.saveModule({
      name: 'Synthetic module ' + i, description: '', aliases: [], repository: '', workspace: '', assetIds: [], archived: false,
    }))
    const profiles = modules.map((m, i) => {
      f.knowledge.saveDesktop(draft(m.id, { markdown: '## Project status\nSynthetic project ' + i + ' deployment guidance.' }))
      return f.operations.createProfile({
        name: 'Synthetic reader ' + i, serverIds: [], moduleIds: [m.id], moduleWriteIds: [],
        knowledgeWriteRequiresApproval: true, mode: 'policy', expiresAt: null,
      }).profile
    })
    const search = async (i: number) => {
      const r = await f.knowledge.recall(profiles[i].id, {
        moduleId: modules[i].id, query: 'project guidance', mode: worker ? 'hybrid' : 'lexical',
      })
      expect(r.hits).toHaveLength(1)
      expect(r.hits[0].excerpt).toContain('Synthetic project ' + i)
      if (worker && process.env.HOSTHARBOR_REQUIRE_MODEL === '1') expect(r.modeUsed).toBe('hybrid')
    }
    await Promise.all(modules.map((_, i) => search(i)))
    expect(f.knowledge.indexStatus().cachedScopes).toBe(4)
    for (let n = 0; n < 12; n++) {
      await search(n % 4)
      expect(f.knowledge.indexStatus().cacheHit).toBe(true)
    }
    await Promise.all(Array.from({ length: 16 }, (_, n) => search(n % 4)))
    expect(f.knowledge.indexStatus()).toMatchObject({ running: 0, queued: 0, cachedScopes: 4 })
    await expect(f.knowledge.recall(profiles[1].id, {
      moduleId: modules[0].id, query: 'project guidance',
    })).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    f.knowledge.clearMemory()
    expect(f.knowledge.indexStatus()).toMatchObject({ cachedScopes: 0, hasCache: false })
  })
  it('keeps unrelated modules warm during writes and isolates grants on cache hits', async () => {
    const f = fixture(), p = profile(f, false).profile
    const a = f.module.id
    const b = f.knowledge.saveModule({
      name: 'Synthetic peer', description: '', aliases: [], repository: '', workspace: '', assetIds: [], archived: false,
    }).id
    doc(f, { markdown: 'EXAMPLE_FIRST' })
    f.knowledge.saveDesktop(draft(b, { markdown: 'EXAMPLE_PEER' }))
    const query = { moduleId: b, query: 'EXAMPLE_PEER' }
    await f.knowledge.recall(undefined, { moduleId: a, query: 'EXAMPLE_FIRST' })
    await f.knowledge.recall(undefined, query)
    expect(f.knowledge.indexStatus().cachedScopes).toBe(2)
    await expect(f.knowledge.recall(p.id, query)).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    const peer = f.knowledge.recall(undefined, query)
    doc(f, { filename: 'new.md', markdown: 'EXAMPLE_NEW' })
    expect((await peer).hits[0].excerpt).toContain('EXAMPLE_PEER')
    expect(f.knowledge.indexStatus()).toMatchObject({ cacheHit: true, cachedScopes: 1 })
    const fresh = await f.knowledge.recall(p.id, { moduleId: a, query: 'EXAMPLE_NEW' })
    expect(fresh.hits[0].path).toBe('new.md')
    expect(f.knowledge.indexStatus()).toMatchObject({ cacheHit: false, cachedScopes: 2 })
    await f.knowledge.rebuildIndex({ moduleId: a })
    await f.knowledge.recall(undefined, query)
    expect(f.knowledge.indexStatus().cacheHit).toBe(true)
    f.knowledge.interruptPending()
    expect(f.knowledge.indexStatus().cachedScopes).toBe(0)
  })
  it('rechecks revocation mid-build and drops queued results on lock, cancellation and edits', async () => {
    const f = fixture(),
      p = profile(f).profile,
      moduleId = f.module.id
    const request = { moduleId, query: 'Synthetic' }
    for (let i = 0; i < 18; i++) doc(f, { filename: 'doc-' + i + '.md' })
    const work = f.knowledge.recall(p.id, request)
    await Promise.resolve()
    f.operations.updateProfile({ ...editableProfile(p), moduleIds: [], moduleWriteIds: [], moduleCanCreate: true })
    await expect(work).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    const next = f.knowledge.recall(undefined, request)
    f.knowledge.clearMemory()
    await expect(next).rejects.toMatchObject({ code: 'KNOWLEDGE_CHANGED' })
    const changed = f.knowledge.recall(undefined, request)
    doc(f)
    await expect(changed).rejects.toMatchObject({ code: 'KNOWLEDGE_CHANGED' })
    const task = f.knowledge.recall(undefined, request)
    f.servers.lock()
    await expect(task).rejects.toThrow()
    expect(() => f.knowledge.indexStatus()).toThrow()
  })
  it('defaults to word vectors, respects opt-out and maps retired preferences on read only', () => {
    const { knowledge, store, servers } = fixture()
    expect(knowledge.indexStatus().options).toEqual({ model: 'word', relations: true })
    const legacy = { model: 'sentence', relations: false }
    const bytes = servers.protect('knowledge:retrieval', Buffer.from(JSON.stringify(legacy)))
    store.db.prepare("INSERT INTO metadata(key,value) VALUES('knowledge:retrieval',?)").run(bytes)
    expect(knowledge.indexStatus().options).toEqual({ model: 'word', relations: false })
    expect(() => knowledge.configureIndex(legacy)).toThrow()
    const saved = store.db.prepare("SELECT value FROM metadata WHERE key='knowledge:retrieval'").get()!
    expect(Buffer.from(saved.value as Uint8Array)).toEqual(bytes)
    knowledge.configureIndex({ model: 'off', relations: false })
    expect(knowledge.clearMemory().options).toEqual({ model: 'off', relations: false })
  })
  it('honors folder scope and returns precise model degradation without model installation', async () => {
    const f = fixture(),
      moduleId = f.module.id,
      p = profile(f).profile
    const folder = f.knowledge.changeDesktop({
      moduleId,
      title: 'Folder',
      filename: 'folder',
      action: 'create_folder',
      reason: 'fixture',
      requestKey: randomUUID(),
    })
    doc(f, { parentId: folder.id, markdown: 'inside [[outside.md]]' })
    doc(f, { filename: 'outside.md', markdown: 'external' })
    const automatic = await f.knowledge.recall(p.id, { moduleId, folderId: folder.id, query: 'inside example' })
    expect(automatic).toMatchObject({ modeUsed: 'lexical', degradedReason: 'model_unavailable' })
    expect(automatic.hits.length).toBeGreaterThan(0)
    const r = await f.knowledge.recall(p.id, {
      moduleId,
      folderId: folder.id,
      query: 'inside',
      mode: 'hybrid',
      includeRelated: true,
    })
    expect(r).toMatchObject({ modeUsed: 'lexical', degradedReason: 'model_unavailable', related: [] })
    expect(f.knowledge.indexStatus().state).toBe('partial')
    expect(f.knowledge.clearMemory().state).toBe('cold')
    await expect(f.knowledge.recall(p.id, { moduleId, query: 'inside', model: 'sentence' })).rejects.toThrow()
  })
})
it('rejects unusable vectors and separates models by language and dimension', async () => {
  const { decodeVector, similarity } = await import('../src/core/knowledge/embedding')
  const raw = (values: number[]) => 'zh:' + Buffer.from(new Float32Array(values).buffer).toString('base64')
  for (const values of [[NaN], [Infinity], [0, 0], [2, 1]]) expect(() => decodeVector(raw(values))).toThrow()
  const a = decodeVector(raw([1, 0]))
  expect(similarity(a, a)).toBe(1)
  expect(similarity(a, decodeVector(raw([1])))).toBe(-1)
  expect(similarity(a, decodeVector(raw([1, 0]).replace('zh:', 'en:')))).toBe(-1)
})
it('rejects low storage writes atomically and keeps old versions readable', () => {
  const f = fixture(),
    d = doc(f)
  const real = f.knowledge.indexStatus().bytes
  f.store.db.exec('UPDATE knowledge_usage SET bytes=134217728')
  expect(() =>
    f.knowledge.saveDesktop({
      moduleId: d.moduleId,
      documentId: d.id,
      revision: 1,
      markdown: 'large'.repeat(5000),
      reason: 'synthetic',
      requestKey: randomUUID(),
    }),
  ).toThrow()
  f.store.db.prepare('UPDATE knowledge_usage SET bytes=?').run(real)
  const args = { moduleId: d.moduleId, documentId: d.id }
  expect(f.knowledge.getDesktop(args)).toEqual(d)
  expect(f.knowledge.versions(undefined, args)).toHaveLength(1)
})

describe('memory evidence ranking', () => {
  it('keeps one excerpt per document and preserves bounded readable alternatives', async () => {
    const f = fixture(), p = profile(f, false).profile
    const moduleId = f.module.id
    const main = doc(f, { markdown: Array.from({ length: 6 }, (_, n) => '## Topic ' + n + '\nfixture-term').join('\n') })
    const second = doc(f, { filename: 'second.md', title: 'Second', markdown: '## Body\nfixture-term' })
    const r = await f.knowledge.recall(p.id, { moduleId, query: 'fixture-term', limit: 2 })
    expect(new Set(r.hits.map((h) => h.documentId))).toEqual(new Set([main.id, second.id]))
    expect(r.truncated).toBe(true)
    const hit = r.hits.find((h) => h.documentId === main.id)!
    expect(hit.otherSections).toHaveLength(3)
    for (const { sectionId, line } of hit.otherSections) {
      expect(main.markdown.split('\n')[line - 1]).toMatch(/^## Topic/)
      expect(f.knowledge.readSection(p.id, { moduleId, documentId: main.id, revision: 1, sectionId }))
        .toMatchObject({ complete: true, sectionId })
    }
  })
  it('ranks topic and body evidence above filler and anchors a long nonliteral match', async () => {
    const f = fixture(), p = profile(f, false).profile
    const moduleId = f.module.id
    doc(f, { markdown: '## 为什么需要检查\n之前是否可以直接使用' })
    const target = doc(f, { filename: 'power.md', title: '休眠与访问权限', markdown: '## 电源\n' + 'x'.repeat(900) + '\n睡眠后检查授权。' })
    const r = await f.knowledge.recall(p.id, { moduleId, query: '合盖以后是否需要检查授权', maxChars: 80 })
    expect(r.hits[0]).toMatchObject({ documentId: target.id, matchLine: 3 })
    expect(r.hits[0].excerpt).toContain('授权')
    expect((await f.knowledge.recall(p.id, { moduleId, query: '为什么需要观测彗星' })).hits).toHaveLength(0)
  })
  it('anchors embedded identifiers and separates lexical concepts from accidental substrings', async () => {
    const f = fixture(), moduleId = f.module.id
    doc(f, { title: '检查失败', markdown: '## 失败检查\n检查配置和项目状态' })
    const d = doc(f, {
      filename: 'setup.md', title: '环境', markdown: '## 环境\n检查' + 'x'.repeat(900) + '\n读取 EXAMPLE.CFG_KEY 配置。',
    })
    const result = await f.knowledge.recall(undefined, { moduleId, query: '检查 EXAMPLE.CFG_KEY 失败', maxChars: 80 })
    expect(result.hits[0].documentId).toBe(d.id)
    expect(result.hits[0].excerpt).toContain('EXAMPLE.CFG_KEY')
    const byPath = await f.knowledge.recall(undefined, { moduleId, query: '查看 setup.md 文件说明' })
    expect(byPath.hits[0].documentId).toBe(d.id)
    expect(queryTerms('program catalog').has('内存')).toBe(false)
    expect(queryTerms('program catalog').has('日志')).toBe(false)
    expect(queryTerms('硬盘快满了').has('磁盘')).toBe(true)
  })
  it('segments mixed identifiers and Chinese without expanding partial English words', () => {
    const terms = queryTerms('fixture_score接口的访问权限')
    expect(terms.has('fixture_score')).toBe(true)
    expect(terms.has('权限')).toBe(true)
    expect(terms.has('内核')).toBe(false)
  })
  it('rejects a flat high-similarity background and keeps a distinct semantic lead', () => {
    const ranked = [0.97, 0.9, 0.89, 0.88, 0.88, 0.88, 0.87, 0.86, 0.85, -1].map(score => ({ score }))
    const floor = vectorFloor(ranked, '示例', true)
    expect(ranked.filter(r => r.score >= floor)).toEqual([ranked[0]])
    expect(vectorFloor([], 'fixture')).toBeGreaterThan(0)
    const weak = [0.44, 0.42, 0.4, 0.39, 0.35, 0.34, 0.33, 0.3].map(score => ({ score }))
    expect(vectorFloor(weak, '示例')).toBeGreaterThan(weak[0].score)
    expect(vectorFloor(weak, '示例', true)).toBeLessThan(weak[0].score)
  })
})

it('refreshes tools once on subscription, advertises fallback discovery and closes on revocation', async () => {
  const f = fixture(), p = profile(f, false)
  const mcp = new LocalMcpServer(f.operations, 0, undefined, undefined, undefined, f.assets, f.knowledge)
  cleanup.push(() => mcp.stop())
  const endpoint = (await mcp.start()).url!
  const before = f.operations.profileInvalidated.size
  const changes = vi.fn()
  const client = new Client({ name: 'fixture', version: '1' }, {
    listChanged: { tools: { autoRefresh: true, debounceMs: 0, onChanged: changes } },
  })
  cleanup.push(() => client.close())
  const headers = { Authorization: 'Bearer ' + p.token }
  await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), { requestInit: { headers } }))
  await vi.waitFor(() => expect(changes).toHaveBeenCalledTimes(1))
  expect(changes.mock.calls[0][0]).toBeNull()
  const names = changes.mock.calls[0][1].map((t: { name: string }) => t.name)
  expect(names).toEqual(expect.arrayContaining(Object.keys(knowledgeToolDefinitions)))
  const response = await client.callTool({ name: 'list_modules', arguments: {} })
  const info = JSON.parse((response.content as { text: string }[])[0].text)
  expect(info.knowledgeCatalog.tools).toEqual(Object.keys(knowledgeToolDefinitions))
  expect(changes).toHaveBeenCalledTimes(1)
  const accept = { Accept: 'text/event-stream' }
  expect((await fetch(endpoint, { headers: accept })).status).toBe(401)
  expect((await fetch(endpoint, { headers: { ...headers, ...accept, Origin: 'https://example.invalid' } })).status).toBe(403)
  expect(f.operations.profileInvalidated.size).toBe(before + 1)
  f.operations.revokeProfile(p.profile.id)
  await vi.waitFor(() => expect(f.operations.profileInvalidated.size).toBe(before))
  expect((await fetch(endpoint, { headers: { ...headers, ...accept } })).status).toBe(401)
})

describe('bounded deep recall', () => {
  it('splits compound topics inside a folder without following an external link or exceeding the evidence budget', async () => {
    const realWorker = process.env.HOSTHARBOR_TEST_WORKER === '1'
    const f = fixture(realWorker ? resolve('work/knowledge-runtime/worker.cjs') : undefined)
    const moduleId = f.module.id,
      p = profile(f, false).profile
    const folder = f.knowledge.changeDesktop({
      moduleId,
      title: 'Scope',
      filename: 'scope',
      action: 'create_folder',
      reason: 'Fixture',
      requestKey: randomUUID(),
    })
    const first = doc(f, {
      parentId: folder.id,
      title: '备份',
      markdown: '## 数据备份\n每日备份到本地。[[outside.md]]' + '🌲'.repeat(200),
    })
    const second = doc(f, {
      parentId: folder.id,
      title: '恢复',
      filename: 'restore.md',
      markdown: '## 恢复\n恢复时核对数据行数。' + '🌍'.repeat(200),
    })
    doc(f, { title: '外部', filename: 'outside.md', markdown: '## 备份和恢复\nMust stay outside.' })
    const request = {
      moduleId,
      folderId: folder.id,
      mode: 'deep',
      query: '备份和恢复分别怎么做',
      maxChars: 81,
      limit: 2,
      includeRelated: true,
    }
    const result = await f.knowledge.recall(p.id, request)
    expect(new Set(result.hits.map((h) => h.documentId))).toEqual(new Set([first.id, second.id]))
    expect(result.hits.every((h) => h.matchedBy.includes('expansion'))).toBe(true)
    expect(result.related).toEqual([])
    expect(result.hits.reduce((n, h) => n + h.excerpt.length, 0)).toBeLessThanOrEqual(81)
    expect(result.hits.every((h) => !/[\uD800-\uDBFF]$/.test(h.excerpt))).toBe(true)
    if (realWorker && process.env.HOSTHARBOR_REQUIRE_MODEL === '1')
      expect(result).toMatchObject({ modeUsed: 'deep', degradedReason: null })
    if (!realWorker) expect(result).toMatchObject({ modeUsed: 'lexical', degradedReason: 'model_unavailable' })
    expect((await f.knowledge.recall(p.id, { ...request, limit: 1 })).hits).toHaveLength(1)
    const denied = f.operations.createProfile({
      name: 'Other',
      serverIds: [],
      moduleCanCreate: true,
      moduleIds: [],
      mode: 'policy',
      expiresAt: null,
    })
    await expect(f.knowledge.recall(denied.profile.id, request)).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  })
  it('preserves competing active claims, distinguishes history and does not issue an edit receipt', async () => {
    const f = fixture(),
      moduleId = f.module.id
    const request = { moduleId, mode: 'deep', query: '归档周期' }
    f.knowledge.configureIndex({ model: 'off', relations: true })
    doc(f, {
      markdown: '## 历史\n- [规则] 归档周期: 60 天; status: deprecated\n## 当前\n- [规则] 归档周期: 30 天\n无关附注。',
    })
    doc(f, { filename: 'other.md', markdown: '## 补充\n- [规则] 归档周期: 45 天' })
    const result = await f.knowledge.recall(undefined, request)
    expect(result.degradedReason).toBe('model_disabled')
    expect(result.hits).toHaveLength(2)
    expect(result.hits.every((h) => h.facts[0].conflict && !h.facts[0].deprecated)).toBe(true)
    expect(JSON.stringify(result)).not.toMatch(/无关附注|sectionReceipt|60 天/)
    const history = await f.knowledge.recall(undefined, { ...request, query: '归档周期历史' })
    expect(history.hits[0].excerpt).toContain('60 天')
  })
  it('does not return a longer identifier sharing a prefix, even when it appears in metadata', async () => {
    const f = fixture(),
      moduleId = f.module.id
    doc(f, { title: 'SAMPLE_200', keywords: ['SAMPLE_200'], markdown: '## SAMPLE_200\nSAMPLE_200' })
    for (const mode of ['auto', 'deep', 'hybrid', 'lexical']) {
      expect((await f.knowledge.recall(undefined, { moduleId, mode, query: 'SAMPLE_20' })).hits).toEqual([])
    }
    const result = await f.knowledge.recall(undefined, { moduleId, mode: 'deep', query: 'SAMPLE_200' })
    expect(result).toMatchObject({ modeUsed: 'lexical', degradedReason: 'identifier_exact' })
    expect(result.hits[0].excerpt).toBe('SAMPLE_200')
  })
  it('anchors the current assertion after a long superseded value and preserves adjacent conflicts', async () => {
    const f = fixture(),
      moduleId = f.module.id
    doc(f, {
      markdown:
        '## 重试次数\n- [设置] 重试次数: 99; status: deprecated\n' +
        'x'.repeat(800) +
        '\n- [设置] 重试次数: 2\n- [设置] 重试次数: 3',
    })
    const result = await f.knowledge.recall(undefined, { moduleId, mode: 'deep', query: '重试次数', maxChars: 80 })
    expect(result.hits[0]).toMatchObject({ matchLine: 4, lines: [4, 5] })
    expect(result.hits[0].facts.map((f) => f.conflict)).toEqual([true, true])
    expect(result.hits[0].excerpt).not.toContain('99')
  })
})

describe('project memory context reuse', () => {
  it('validates the page, entry, body and current access separately from structure revisions', () => {
    const f = fixture(),
      p = profile(f).profile,
      moduleId = f.module.id
    const d = doc(f)
    const params = { moduleId, compact: true, pageSize: 1 }
    const first = f.knowledge.index(p.id, params)
    expect(first.entry).not.toHaveProperty('readReceipt')
    const reuse = { ...params, ifNoneMatch: first.etag }
    expect(f.knowledge.index(p.id, reuse)).toMatchObject({ notModified: true, entries: [] })
    expect(f.knowledge.index(p.id, { ...reuse, compact: false }).etag).not.toBe(first.etag)
    expect(f.knowledge.index(p.id, { ...reuse, pageSize: 2 }).etag).not.toBe(first.etag)
    f.knowledge.saveDesktop({
      moduleId,
      documentId: d.id,
      revision: d.revision,
      markdown: 'Edited body',
      reason: 'fixture',
      requestKey: randomUUID(),
    })
    const body = f.knowledge.index(p.id, reuse)
    expect(body.structureRevision).toBe(first.structureRevision)
    expect(body.etag).not.toBe(first.etag)
    expect(body.entries[0].revision).toBe(d.revision + 1)
    f.knowledge.saveDesktop({
      moduleId,
      documentId: f.module.entryId,
      revision: 1,
      markdown: 'Updated guide',
      reason: 'fixture',
      requestKey: randomUUID(),
    })
    const entry = f.knowledge.index(p.id, { ...reuse, ifNoneMatch: body.etag })
    expect(entry.structureRevision).toBe(first.structureRevision)
    expect(entry.entry).toMatchObject({ markdown: 'Updated guide' })
    expect(entry.etag).not.toBe(body.etag)
    f.operations.updateProfile({ ...editableProfile(p), moduleIds: [], moduleWriteIds: [], moduleCanCreate: true })
    expect(() => f.knowledge.index(p.id, { ...reuse, ifNoneMatch: entry.etag })).toThrow()
  })
  it('invalidates when an independently authorized asset is renamed or no longer visible', () => {
    const f = fixture(),
      p = profile(f).profile
    const asset = f.assets.save({ name: 'Example', markdown: 'Never in index', tagIds: [] })
    f.knowledge.saveModule({ ...editableModule(f.module), assetIds: [asset.id] })
    const granted = f.operations.updateProfile({ ...editableProfile(p), assetIds: [asset.id] })
    const params = { moduleId: f.module.id, compact: true }
    const before = f.knowledge.index(p.id, params)
    f.assets.save({ id: asset.id, revision: asset.revision, name: 'Renamed', markdown: 'Never in index', tagIds: [] })
    const after = f.knowledge.index(p.id, { ...params, ifNoneMatch: before.etag })
    expect(after.assetReferences).toEqual([{ id: asset.id, name: 'Renamed' }])
    expect(after.etag).not.toBe(before.etag)
    f.operations.updateProfile({ ...editableProfile(granted), assetIds: [] })
    const revoked = f.knowledge.index(p.id, { ...params, ifNoneMatch: after.etag })
    expect(revoked.etag).not.toBe(after.etag)
    expect(JSON.stringify(revoked)).not.toMatch(/Renamed|Never in index/)
  })
  it('marks paired sources without hiding conflicting or uniquely matched evidence', async () => {
    const f = fixture(),
      moduleId = f.module.id
    const main = doc(f, {
      title: '发布方案',
      filename: 'release.md',
      markdown: '## 发布方案\n- [rule] 发布方案: 蓝绿部署',
    })
    const extra = doc(f, {
      title: '发布方案补充说明',
      filename: 'addendum.md',
      markdown: '## 发布方案\n- [rule] 发布方案: 滚动部署\nONLY_EXTRA_52',
    })
    const input = { moduleId, query: '发布方案', mode: 'deep' }
    const full = await f.knowledge.recall(undefined, input)
    expect(full.hits.map((h) => h.sourceRole)).toEqual(['primary', 'supplement'])
    const focused = await f.knowledge.recall(undefined, { ...input, preferPrimary: true })
    expect(focused.hits.map((h) => h.documentId)).toEqual([main.id])
    expect(focused.hits[0].facts[0].conflict).toBe(true)
    expect(focused.omittedSupplements).toBe(1)
    const both = await f.knowledge.recall(undefined, { ...input, preferPrimary: true, query: '发布方案有哪些冲突' })
    expect(new Set(both.hits.map((h) => h.documentId))).toEqual(new Set([main.id, extra.id]))
    const single = await f.knowledge.recall(undefined, { ...input, preferPrimary: true, query: 'ONLY_EXTRA_52' })
    expect(single.hits.map((h) => h.documentId)).toEqual([extra.id])
  })
  it('presents distinct primary topics in query order and counts only visible pairs', async () => {
    const f = fixture()
    const topics = ['版本回退', '文件上传', '文件上传补充']
    const docs = topics.map((title, i) =>
      doc(f, { title, filename: `topic-${i}.md`, markdown: `## ${title}\n${title}操作说明` }),
    )
    const input = { moduleId: f.module.id, mode: 'deep', preferPrimary: true }
    for (const order of [[0, 1], [1, 0]]) {
      const query = order.map((i) => topics[i]).join('和') + '分别怎么处理'
      const result = await f.knowledge.recall(undefined, { ...input, query })
      expect(result.hits.map((hit) => hit.documentId)).toEqual(order.map((i) => docs[i].id))
      expect(result.omittedSupplements).toBe(1)
    }
    const one = await f.knowledge.recall(undefined, { ...input, query: '版本回退和文件上传分别怎么处理', limit: 1 })
    expect(one.omittedSupplements).toBe(one.hits[0].documentId === docs[1].id ? 1 : undefined)
  })
  it('respects explicit roles and avoids guessing across folders, duplicates or unpaired titles', async () => {
    const { sourceRoles } = await import('../src/core/knowledge/source-role')
    const f = fixture(),
      base = doc(f, { title: 'Example', keywords: [] })
    const extra = { ...base, id: 'extra', title: 'Example Supplement' }
    expect(sourceRoles([base, { ...extra, parentId: 'other' }]).size).toBe(0)
    expect(sourceRoles([base, extra, { ...base, id: 'duplicate' }]).size).toBe(0)
    expect(sourceRoles([extra]).size).toBe(0)
    expect(sourceRoles([base, extra]).get(extra.id)).toEqual({ role: 'supplement', primaryId: base.id })
    const explicit = sourceRoles([base, { ...extra, keywords: ['role:primary'] }])
    expect(explicit.get(extra.id)?.role).toBe('primary')
    expect(explicit.has(base.id)).toBe(false)
    expect(sourceRoles([base, { ...extra, keywords: ['role:primary', 'role:supplement'] }]).size).toBe(0)
  })
})

describe('unified desktop activity', () => {
  it('moves reviewed requests into the same searchable history without returning document bodies', () => {
    const f = fixture()
    f.assets.startLifecycle()
    const writer = profile(f).profile
    const creator = f.operations.createProfile({
      name: 'Synthetic asset creator', serverIds: [], assetCanCreate: true, mode: 'policy', expiresAt: null,
    }).profile
    const doc = f.knowledge.submit(writer.id, 'save', draft(f.module.id))
    const asset = f.assets.writeForProfile(creator.id, {
      name: 'Synthetic changes', reason: 'Update release checklist', markdown: 'Fixture body', requestKey: randomUUID(),
    })
    const query = (opts = {}) => f.operations.activity({ stateGroup:'active', offset:0, pageSize:20, ...opts }, f.assets, f.knowledge)
    expect(query().counts).toEqual({all:2,pending:2,ongoing:0})
    expect(query({kind:'asset',search:'CHECKLIST'}).rows.map(r=>r.item.id)).toEqual([asset.id])
    expect(query({profileId:writer.id,search:'topic.md'}).rows.map(r=>r.item.id)).toEqual([doc.id])
    expect(query({serverId:randomUUID()}).total).toBe(0)
    expect(query({state:'in_progress'}).total).toBe(0)
    expect(JSON.stringify(query())).not.toContain('Fixture body')
    f.knowledge.decide({requestId:doc.id, approve:true})
    f.assets.decideWrite({id:asset.id,approve:false})
    expect(query().total).toBe(0)
    expect(query({stateGroup:'terminal'}).total).toBe(2)
    expect(query({stateGroup:'terminal',state:'denied'}).rows.map(r=>r.kind)).toEqual(['asset'])
    expect(query({stateGroup:'terminal',state:'succeeded'}).rows.map(r=>r.kind)).toEqual(['knowledge'])
    expect(()=>query({since:20,until:10})).toThrow()
    expect(()=>query({kind:'other'})).toThrow()
    f.servers.lock()
    expect(()=>query()).toThrow()
  })
})
