import {
  type Maintenance,
  type ReviewInput,
  type ReviewPreview,
  type HealthReport,
  type Summary,
  healthSchema,
  stateSchema,
  analyzeSchema,
  reviewSchema,
} from '../../shared/knowledge-maintenance'
import { type HealthInput, type inspect, locate } from './health'
import { Plans, applyReview, validateBindings, fresh } from './maintenance'
import { knowledgeItemLimit } from '../../shared/knowledge-limits'
import { sourceRoles } from './source-role'
import { IndexCoordinator } from './coordinator'
import { names, type Retired, type Source } from './relations'
import { retrievalOptions, type RetrievalOptions } from '../../shared/knowledge'
import { statfsSync } from 'node:fs'
import { outline, patchSection } from './sections'
import { auditReserve, decodeRecord, encodeRecord, knowledgeBudget } from './storage'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AppError } from '../../shared/errors'
import {
  moduleSaveSchema,
  recallSchema,
  sectionReadSchema,
  sectionEditSchema,
  moduleCreateSchema,
  moduleListSchema,
  moduleIndexSchema,
  moduleSearchSchema,
  moduleReadSchema,
  moduleDocumentSaveSchema,
  moduleChangeSchema,
  knowledgeHistorySchema,
  knowledgeRequestSchema,
  knowledgeDocumentSchema,
  knowledgePortableSchema,
  type KnowledgeModule,
  type KnowledgeDocument,
  type KnowledgeSummary,
  type KnowledgeRequest,
  type KnowledgePortable,
  type KnowledgeSave,
  type KnowledgeChange,
} from '../../shared/knowledge'
import { parse } from '../validation'
import type { OperationService } from '../operations/service'
import { AssetService } from '../assets/service'

// Accept the retired setting only when reading existing encrypted preferences.
const storedRetrievalOptions = retrievalOptions.extend({
  model: z.union([retrievalOptions.shape.model, z.literal('sentence').transform(() => 'word' as const)]),
})

type Pending = {
  updatedSectionId?: string
  request: KnowledgeRequest
  input: KnowledgeSave | KnowledgeChange
  type: 'save' | 'change' | 'create' | 'review'
  maintenance?: ReviewPreview & { next: Maintenance }
  proposedModule?: KnowledgeModule
  digest: string
  before: KnowledgeDocument | null
  after: KnowledgeDocument
  profileRevision: number
  policyRevision: number
  moduleSettings: string
  epoch: string
}
type Outcome = Pick<Pending, 'request' | 'type' | 'digest'>
type Receipt = {
  sectionId?: string
  path?: string
  profileId: string
  profileRevision: number
  documentId: string
  revision: number
  next: number
  expiresAt: number
  complete: boolean
}
const summary = (d: KnowledgeDocument) => {
  const { markdown: _body, ...meta } = d
  return meta
}
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
export class KnowledgeService {
  private epoch = randomUUID()
  private receipts = new Map<string, Receipt>()
  private halted = false
  private readonly engine: IndexCoordinator
  private legacySummaries = new Map<string, KnowledgeSummary & { bodyBytes: number }>()
  private clearIndex() {
    this.plans.clear()
    this.reports.clear()
    this.engine.invalidate()
  }
  private readonly revoke = (id: string) => {
    this.plans.clear(id)
    this.engine.revoke(id)
    for (const [key, receipt] of this.receipts) if (receipt.profileId === id) this.receipts.delete(key)
  }
  private readonly invalidate = (code: string) => {
    if (code === 'VAULT_LOCKED') {
      this.epoch = randomUUID()
      this.receipts.clear()
      this.legacySummaries.clear()
      this.clearIndex()
    }
  }
  constructor(
    private readonly operations: OperationService,
    workerPath?: string,
  ) {
    this.engine = new IndexCoordinator(workerPath)
    operations.profileInvalidated.add(this.revoke)
    operations.servers.invalidated.add(this.invalidate)
  }
  interruptPending() {
    this.epoch = randomUUID()
    this.receipts.clear()
    this.legacySummaries.clear()
    this.clearIndex()
  }
  close() {
    this.receipts.clear()
    this.legacySummaries.clear()
    this.clearIndex()
    this.operations.profileInvalidated.delete(this.revoke)
    this.operations.servers.invalidated.delete(this.invalidate)
  }
  private get servers() {
    return this.operations.servers
  }
  private get db() {
    return this.servers.store.db
  }
  private read<T>(kind: string, id: string): T | undefined {
    this.servers.assertUnlocked()
    const row = this.db.prepare('SELECT detail FROM knowledge_records WHERE kind=? AND id=?').get(kind, id)
    if (!row) return
    const plain = this.servers.reveal(`knowledge:${kind}:${id}`, row.detail as Uint8Array)
    return decodeRecord<T>(kind, plain)
  }
  private rows<T>(kind: string, moduleId?: string): T[] {
    this.servers.assertUnlocked()
    return this.db
      .prepare(`SELECT id FROM knowledge_records WHERE kind=?${moduleId ? ' AND moduleId=?' : ''} ORDER BY id`)
      .all(...(moduleId ? [kind, moduleId] : [kind]))
      .map((r) => this.read<T>(kind, String(r.id))!)
  }
  private put(kind: string, id: string, moduleId: string, revision: number, value: unknown) {
    const plain = encodeRecord(kind, value)
    try {
      const bytes = this.servers.protect(`knowledge:${kind}:${id}`, plain)
      const previous = this.db
        .prepare('SELECT length(detail) AS n FROM knowledge_records WHERE kind=? AND id=?')
        .get(kind, id)
      const growth = bytes.byteLength - Number(previous?.n ?? 0)
      const budget = kind === 'audit' || kind === 'outcome' ? knowledgeBudget : knowledgeBudget - auditReserve
      if (growth > 0 && this.usageBytes() + growth > budget) throw new AppError('KNOWLEDGE_LIMIT')
      if (kind === 'document' || kind === 'module')
        this.engine.invalidate(moduleId, !!(value as { archived?: boolean }).archived)
      this.db
        .prepare(
          'INSERT INTO knowledge_records(id,kind,moduleId,revision,detail) VALUES(?,?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET moduleId=excluded.moduleId,revision=excluded.revision,detail=excluded.detail',
        )
        .run(id, kind, moduleId, revision, bytes)
    } finally {
      plain.fill(0)
    }
  }
  private usageBytes() {
    const used = this.db.prepare('SELECT bytes FROM knowledge_usage WHERE id=1').get()?.bytes
    if (typeof used !== 'number' || used < 0) throw new AppError('STORAGE_FAILED')
    return used
  }
  private transaction<T>(work: () => T): T {
    this.db.exec('SAVEPOINT knowledge_write')
    try {
      const value = work()
      this.db.exec('RELEASE knowledge_write')
      return value
    } catch (e) {
      this.db.exec('ROLLBACK TO knowledge_write')
      this.db.exec('RELEASE knowledge_write')
      throw e
    }
  }
  private module(id: string) {
    const m = this.read<KnowledgeModule>('module', id)
    if (!m) throw new AppError('NOT_FOUND')
    return m
  }
  private document(moduleId: string, id: string) {
    const d = this.read<KnowledgeDocument>('document', id)
    if (!d || d.moduleId !== moduleId) throw new AppError('NOT_FOUND')
    return d
  }
  private scope(profileId: string, moduleId: string, write = false) {
    const s = this.operations.knowledgeScope(profileId)
    if (!(write ? s.moduleWriteIds : s.moduleIds).includes(moduleId)) throw new AppError('ACCESS_DENIED')
    const m = this.module(moduleId)
    if (m.archived) throw new AppError('ACCESS_DENIED')
    return { s, m }
  }
  private settings(m: KnowledgeModule) {
    return hash({ ...m, revision: undefined, updatedAt: undefined })
  }
  private audit(profileId: string, action: string, moduleId: string, documentId?: string, revision?: number) {
    const id = randomUUID()
    this.transaction(() => {
      this.db
        .prepare(
          "DELETE FROM knowledge_records WHERE rowid IN (SELECT rowid FROM knowledge_records WHERE kind='audit' AND moduleId=? ORDER BY rowid DESC LIMIT -1 OFFSET 499)",
        )
        .run(moduleId)
      this.put('audit', id, moduleId, 1, { id, profileId, action, documentId, revision, at: Date.now() })
    })
  }
  private documentCount() {
    return Number(this.db.prepare("SELECT COUNT(*) AS n FROM knowledge_records WHERE kind='document'").get()!.n)
  }
  private activeModule(id: string) {
    const m = this.module(id)
    if (m.archived) throw new AppError('KNOWLEDGE_CONFLICT')
    return m
  }
  workspaceStamp() {
    this.servers.assertUnlocked()
    return String(this.db.prepare('SELECT generation FROM knowledge_usage WHERE id=1').get()!.generation)
  }
  private summaries(moduleId?: string, withSize = false) {
    this.servers.assertUnlocked()
    const docs = this.db
      .prepare(
        `SELECT d.id,d.revision,s.detail FROM knowledge_records d
       LEFT JOIN knowledge_records s ON s.kind='summary' AND s.id=d.id AND s.revision=d.revision
       WHERE d.kind='document' ${moduleId ? 'AND d.moduleId=?' : ''} ORDER BY d.id`,
      )
      .all(...(moduleId ? [moduleId] : []))
    return docs.map((row) => {
      const id = String(row.id)
      if (row.detail) {
        const plain = this.servers.reveal(`knowledge:summary:${id}`, row.detail as Uint8Array)
        const meta = decodeRecord<KnowledgeSummary & { bodyBytes: number }>('summary', plain)
        if (meta.id !== id || meta.revision !== row.revision || (moduleId && meta.moduleId !== moduleId))
          throw new AppError('STORAGE_FAILED')
        const { bodyBytes, ...fields } = meta
        if (!Number.isSafeInteger(bodyBytes) || bodyBytes < 0) throw new AppError('STORAGE_FAILED')
        return { ...fields, ...(withSize ? { bodyBytes } : {}) }
      }
      // Legacy rows remain readable even when the old database is at its quota.
      let cached = this.legacySummaries.get(id)
      if (!cached || cached.revision !== row.revision) {
        const doc = this.read<KnowledgeDocument>('document', id)!
        cached = { ...summary(doc), bodyBytes: Buffer.byteLength(doc.markdown) }
        this.legacySummaries.set(id, cached)
      }
      const { bodyBytes, ...fields } = cached
      return { ...fields, ...(withSize ? { bodyBytes } : {}) }
    })
  }
  workspace(raw?: unknown) {
    const options = parse(
      z
        .object({
          modulesOnly: z.boolean().optional(),
          catalog: z.boolean().optional(),
          moduleId: z.string().uuid().optional(),
        })
        .strict(),
      raw ?? {},
    )
    const stamp = this.workspaceStamp()
    const modules = this.rows<KnowledgeModule>('module')
    const documents = options.modulesOnly ? [] : this.summaries(options.moduleId)
    const stats: Record<string, { count: number; updated: number }> = {}
    if (options.catalog)
      for (const d of documents) {
        const row = (stats[d.moduleId] ??= { count: 0, updated: 0 })
        if (!d.archived && d.kind === 'document') row.count++
        row.updated = Math.max(row.updated, d.updatedAt)
      }
    const maintenance: Record<string, Summary> = {}
    if (options.catalog)
      for (const m of modules) {
        const info = this.read<Summary>('maintenance_summary', m.id) ?? { pending: 0 }
        const report = this.read<{ stamp: string; at: number; count: number; partial: boolean }>('health_summary', m.id)
        if (report) {
          const version =
            this.db.prepare("SELECT revision FROM knowledge_records WHERE id=? AND kind='maintenance'").get(m.id)
              ?.revision ?? 0
          info.health = { ...report, stale: report.stamp !== hash([this.moduleStamp(m.id), version]) }
        }
        maintenance[m.id] = info
      }
    const usage = { bytes: this.usageBytes(), limit: knowledgeBudget }
    return {
      stamp,
      modules,
      ...(options.catalog ? { maintenance } : {}),
      documents: options.catalog ? [] : documents,
      stats,
      usage,
    }
  }
  getDesktop(raw: unknown) {
    const i = parse(knowledgeHistorySchema, raw)
    return this.document(i.moduleId, i.documentId)
  }
  deleteModule(raw: unknown) {
    this.servers.assertUnlocked()
    const version = z.object({ id: z.string().uuid(), revision: z.number().int().positive() }).strict()
    const input = parse(version.extend({ documents: z.array(version).min(1).max(200) }), raw)
    const expected = new Map(input.documents.map((d) => [d.id, d.revision]))
    this.transaction(() => {
      const current = this.module(input.id)
      // Body-only edits do not increment the structure revision.
      const documents = this.db
        .prepare("SELECT id,revision FROM knowledge_records WHERE moduleId=? AND kind='document'")
        .all(input.id)
      if (
        current.revision !== input.revision ||
        expected.size !== input.documents.length ||
        expected.size !== documents.length ||
        documents.some((row) => expected.get(String(row.id)) !== row.revision)
      ) {
        throw new AppError('KNOWLEDGE_CHANGED', {
          currentStructureRevision: current.revision,
          nextAction: 'reload_index',
        })
      }
      this.indexLegacyRequests()
      this.operations.removeModuleGrants(input.id)
      // Forget request identifiers but never let a deleted creation run again.
      this.db
        .prepare(
          "UPDATE knowledge_lookup SET requestId=NULL WHERE fingerprint IN (SELECT id FROM knowledge_records WHERE moduleId=? AND kind IN ('request','outcome'))",
        )
        .run(input.id)
      this.db.prepare('DELETE FROM knowledge_records WHERE moduleId=?').run(input.id)
    })
    this.engine.invalidate(input.id)
    this.reports.delete(input.id)
    this.plans.forget(input.id)
    this.legacySummaries.clear()
    for (const [id, receipt] of this.receipts) if (expected.has(receipt.documentId)) this.receipts.delete(id)
  }
  private newEntry(m: KnowledgeModule, updatedBy: string, reason: string, markdown: string): KnowledgeDocument {
    return {
      id: m.entryId,
      moduleId: m.id,
      parentId: null,
      kind: 'entry',
      title: 'INDEX.md',
      filename: 'INDEX.md',
      summary: 'Project entry guidance',
      keywords: [],
      markdown,
      archived: false,
      revision: 1,
      createdAt: m.createdAt,
      updatedAt: m.createdAt,
      updatedBy,
      reason,
    }
  }
  saveModule(raw: unknown) {
    const i = parse(moduleSaveSchema, raw),
      old = i.id ? this.module(i.id) : undefined
    if (old && old.revision !== i.revision)
      throw new AppError('KNOWLEDGE_CHANGED', { currentStructureRevision: old.revision, nextAction: 'reload_index' })
    if (!old && (this.rows('module').length >= 100 || this.documentCount() >= knowledgeItemLimit))
      throw new AppError('KNOWLEDGE_LIMIT')
    const assets = new Set(new AssetService(this.operations).summaries().map((d) => d.id))
    if (i.assetIds.some((id) => !assets.has(id))) throw new AppError('NOT_FOUND')
    const now = Date.now(),
      m: KnowledgeModule = {
        ...i,
        id: old?.id ?? randomUUID(),
        entryId: old?.entryId ?? randomUUID(),
        revision: (old?.revision ?? 0) + 1,
        createdAt: old?.createdAt ?? now,
        updatedAt: now,
      }
    return this.transaction(() => {
      this.put('module', m.id, m.id, m.revision, m)
      if (!old) {
        this.persist(this.newEntry(m, 'desktop', 'create module', ''))
      }
      // Never revive an old intent by changing settings back before the next poll.
      if (old && (old.repository !== m.repository || old.workspace !== m.workspace)) {
        this.saveMaintenance(m.id, { ...fresh(), version: this.maintenance(m.id).version + 1 })
      }
      if (old && this.settings(old) !== this.settings(m)) {
        for (const pending of this.rows<Pending>('request', m.id)) this.validate(pending)
      }
      this.audit('desktop', 'module-settings', m.id)
      return m
    })
  }
  list(profileId: string, raw: unknown) {
    const i = parse(moduleListSchema, raw),
      s = this.operations.knowledgeScope(profileId),
      query = i.query.toLocaleLowerCase()
    const policy = this.operations.policy.get()
    const denied = policy.denyExecution || policy.mode === 'paused'
    const matches = this.rows<KnowledgeModule>('module')
      .filter((m) => s.moduleIds.includes(m.id) && !m.archived)
      .flatMap((m) => {
        const matchedBy: string[] = []
        if (query) {
          for (const [field, values] of Object.entries({
            id: [m.id],
            name: [m.name],
            alias: m.aliases,
            description: [m.description],
          })) {
            if (values.some((v) => v.toLocaleLowerCase().includes(query))) matchedBy.push(field)
          }
          if (!matchedBy.length) return []
        }
        if (i.repo) {
          if (m.repository !== i.repo) return []
          matchedBy.push('repository')
        }
        if (i.workspace) {
          if (m.workspace !== i.workspace) return []
          matchedBy.push('workspace')
        }
        return [
          {
            ...m,
            moduleId: m.id,
            assetIds: undefined,
            entryId: undefined,
            matchedBy,
            permissions: {
              read: true,
              maintain: !denied && s.moduleWriteIds.includes(m.id),
              requiresApproval: s.requiresApproval || policy.forceApproval,
            },
          },
        ]
      })
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    return {
      canCreate: !denied && s.canCreate,
      creationRequiresApproval: s.requiresApproval || policy.forceApproval,
      modules: matches.slice(i.offset, i.offset + i.pageSize),
      total: matches.length,
      nextOffset: i.offset + i.pageSize < matches.length ? i.offset + i.pageSize : null,
    }
  }
  private path(doc: KnowledgeSummary) {
    let p = doc.filename,
      current = doc
    const seen = new Set([doc.id])
    while (current.parentId) {
      const parent = this.document(doc.moduleId, current.parentId)
      if (seen.has(parent.id)) throw new AppError('STORAGE_FAILED')
      seen.add(parent.id)
      p = parent.filename + '/' + p
      current = parent
    }
    return p
  }
  private visible(d: KnowledgeSummary) {
    if (d.archived) return false
    let parent = d.parentId
    const seen = new Set([d.id])
    while (parent) {
      if (seen.has(parent)) throw new AppError('STORAGE_FAILED')
      seen.add(parent)
      const p = this.document(d.moduleId, parent)
      if (p.archived) return false
      parent = p.parentId
    }
    return true
  }
  index(profileId: string, raw: unknown) {
    const i = parse(moduleIndexSchema, raw),
      { s, m } = this.scope(profileId, i.moduleId)
    if (i.structureRevision !== undefined && m.revision !== i.structureRevision)
      throw new AppError('KNOWLEDGE_CHANGED', { currentStructureRevision: m.revision, nextAction: 'reload_index' })
    if (i.offset > 0 && i.structureRevision === undefined) throw new AppError('INVALID_INPUT')
    if (i.includeArchived && !s.moduleWriteIds.includes(m.id)) throw new AppError('ACCESS_DENIED')
    if (i.folderId) {
      const f = this.document(m.id, i.folderId)
      if (f.kind !== 'folder' || !this.visible(f)) throw new AppError('NOT_FOUND')
    }
    const children = this.summaries(m.id)
      .filter(
        (d) => d.kind !== 'entry' && d.parentId === i.folderId && (i.includeArchived ? d.archived : this.visible(d)),
      )
      .sort(
        (a, b) =>
          (a.kind === 'folder' ? 0 : 1) - (b.kind === 'folder' ? 0 : 1) ||
          a.filename.localeCompare(b.filename) ||
          a.id.localeCompare(b.id),
      )
    const first = !i.folderId && i.offset === 0
    const allowedAssets = new Set(first && m.assetIds.length ? this.operations.assetScope(profileId).assetIds : [])
    const refs =
      first && m.assetIds.some((id) => allowedAssets.has(id))
        ? new AssetService(this.operations)
            .summaries()
            .filter((a) => m.assetIds.includes(a.id) && allowedAssets.has(a.id))
            .map((a) => ({ id: a.id, name: a.name }))
        : []
    const page = children.slice(i.offset, i.offset + i.pageSize)
    const root = first ? this.document(m.id, m.entryId) : undefined
    if (root && (root.kind !== 'entry' || !this.visible(root))) throw new AppError('NOT_FOUND')
    // Page validation is independent of structureRevision: entry and body edits
    // do not advance it. Never cache a receipt, permissions or decrypted data.
    const etag = hash([
      this.epoch,
      profileId,
      s.revision,
      m.id,
      m.revision,
      i.folderId,
      i.offset,
      i.pageSize,
      i.includeArchived,
      !!i.compact,
      root?.revision,
      refs,
      page.map((d) => [d.id, d.revision]),
    ]).slice(0, 32)
    const nextOffset = i.offset + i.pageSize < children.length ? i.offset + i.pageSize : null
    const meta = { moduleId: m.id, structureRevision: m.revision, etag, total: children.length, nextOffset }
    this.audit(profileId, 'index', m.id)
    if (i.ifNoneMatch === etag)
      return { ...meta, notModified: true, entries: [], entry: undefined, assetReferences: [] }
    const roles = sourceRoles(children)
    const entry = !root
      ? undefined
      : i.compact
        ? { documentId: root.id, revision: root.revision, markdown: root.markdown }
        : this.readDocument(profileId, { moduleId: m.id, documentId: m.entryId })
    return {
      ...meta,
      entry,
      entries: page.map((d) => {
        const base = {
          documentId: d.id,
          revision: d.revision,
          title: d.title,
          kind: d.kind,
          sourceRole: roles.get(d.id)?.role,
        }
        return i.compact ? { ...base, filename: d.filename, summary: d.summary } : { ...d, ...base, path: this.path(d) }
      }),
      assetReferences: refs,
    }
  }
  search(profileId: string, raw: unknown) {
    const i = parse(moduleSearchSchema, raw)
    this.scope(profileId, i.moduleId)
    const q = i.query.toLocaleLowerCase()
    if (i.folderId) {
      const f = this.document(i.moduleId, i.folderId)
      if (f.kind !== 'folder' || !this.visible(f)) throw new AppError('NOT_FOUND')
    }
    // No persistent plaintext FTS index: bounded, scoped decryption occurs only in unlocked Core.
    const docs = this.rows<KnowledgeDocument>('document', i.moduleId),
      under = (d: KnowledgeDocument) => {
        if (!i.folderId) return true
        let p = d.parentId
        while (p) {
          if (p === i.folderId) return true
          p = this.document(i.moduleId, p).parentId
        }
        return false
      }
    const visible = docs.filter((d) => d.kind !== 'folder' && this.visible(d) && under(d))
    const roles = sourceRoles(visible)
    const results = visible
      .map((d) => {
        const fields = { title: d.title, keywords: d.keywords.join(' '), summary: d.summary, body: d.markdown }
        const matches = Object.entries(fields).filter(([, v]) => v.toLocaleLowerCase().includes(q))
        if (!matches.length) return null
        const field = matches[0]?.[0]
        const text = matches[0]?.[1] ?? '',
          at = text.toLocaleLowerCase().indexOf(q)
        let start = Math.max(0, at - 60)
        if (start > 0 && /[\uDC00-\uDFFF]/.test(text[start])) start++
        let end = Math.min(text.length, start + 200)
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--
        return {
          documentId: d.id,
          path: this.path(d),
          title: d.title,
          revision: d.revision,
          sourceRole: roles.get(d.id)?.role,
          matchedFields: matches.map(([k]) => k),
          snippet: text.slice(start, end),
          score: field === 'title' ? 4 : field === 'keywords' ? 3 : field === 'summary' ? 2 : 1,
        }
      })
      .filter((r) => r !== null)
      .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    this.audit(profileId, 'search', i.moduleId)
    return {
      results: results.slice(i.offset, i.offset + i.pageSize),
      total: results.length,
      nextOffset: i.offset + i.pageSize < results.length ? i.offset + i.pageSize : null,
    }
  }
  private options(): RetrievalOptions {
    this.servers.assertUnlocked()
    const row = this.db.prepare("SELECT value FROM metadata WHERE key='knowledge:retrieval'").get()
    return row
      ? parse(
          storedRetrievalOptions,
          decodeRecord('options', this.servers.reveal('knowledge:retrieval', row.value as Uint8Array)),
        )
      : { model: 'word', relations: true }
  }
  indexActivity() {
    this.servers.assertUnlocked()
    return this.engine.status
  }
  indexStatus() {
    const options = this.options()
    const location = this.db.location()
    let diskBytes: number | null = null
    if (location)
      try {
        const stat = statfsSync(location)
        diskBytes = stat.bavail * stat.bsize
      } catch {}
    const byKind = Object.fromEntries(
      this.db
        .prepare('SELECT kind,sum(length(detail)) AS n FROM knowledge_records GROUP BY kind')
        .all()
        .map((r) => [String(r.kind), Number(r.n)]),
    )
    const totals = this.db
      .prepare(
        "SELECT count(*) AS items,coalesce(sum(length(detail)),0) AS current FROM knowledge_records WHERE kind='document'",
      )
      .get()!
    return {
      ...this.engine.status,
      options,
      historyBytes: byKind.version ?? 0,
      requestBytes: (byKind.request ?? 0) + (byKind.outcome ?? 0),
      auditBytes: byKind.audit ?? 0,
      estimatedBytes: (byKind.module ?? 0) + (byKind.document ?? 0),
      items: Number(totals.items),
      itemLimit: knowledgeItemLimit,
      current: Number(totals.current),
      bytes: this.usageBytes(),
      limit: knowledgeBudget,
      diskBytes,
    }
  }
  configureIndex(raw: unknown) {
    this.servers.assertUnlocked()
    const settings = parse(retrievalOptions, raw)
    const bytes = this.servers.protect('knowledge:retrieval', Buffer.from(JSON.stringify(settings)))
    this.db.prepare("INSERT OR REPLACE INTO metadata(key,value) VALUES('knowledge:retrieval',?)").run(bytes)
    return this.clearMemory()
  }
  clearMemory() {
    this.servers.assertUnlocked()
    this.clearIndex()
    return this.indexStatus()
  }
  async rebuildIndex(raw: unknown) {
    const { moduleId } = parse(z.object({ moduleId: z.string().uuid() }).strict(), raw)
    this.activeModule(moduleId)
    this.engine.invalidate(moduleId)
    await this.retrieve(undefined, {
      moduleId,
      query: 'index',
      mode: this.options().model === 'off' ? 'lexical' : 'hybrid',
    })
    return this.indexStatus()
  }
  private readonly plans = new Plans()
  private readonly reports = new Map<string, { snapshot: string; report: ReturnType<typeof inspect> }>()
  private maintenance(id: string) {
    return this.read<Maintenance>('maintenance', id) ?? fresh()
  }
  private identity(profileId: string | undefined, moduleId: string, state: Maintenance) {
    const profileRevision = profileId ? this.scope(profileId, moduleId).s.revision : 0
    if (!profileId) this.activeModule(moduleId)
    const snapshot = hash([this.moduleStamp(moduleId), state.version])
    return { profileId: profileId ?? 'desktop', profileRevision, moduleId, snapshot }
  }
  private tracked(moduleId: string) {
    return this.summaries(moduleId)
      .filter((d) => d.kind !== 'folder' && this.visible(d))
      .map((d) => ({ ...d, path: this.path(d) }))
  }
  private saveMaintenance(id: string, state: Maintenance) {
    this.put('maintenance', id, id, state.version, state)
    this.db.exec('UPDATE knowledge_usage SET generation=generation+1 WHERE id=1')
    this.put('maintenance_summary', id, id, state.version, {
      at: state.history[0]?.at,
      pending: state.branches.reduce((n, b) => n + b.pending.length + b.unmapped.length, 0),
    })
    this.reports.delete(id)
  }
  maintenanceState(profileId: string | undefined, raw: unknown) {
    const i = parse(stateSchema, raw)
    if (profileId) this.scope(profileId, i.moduleId)
    else this.activeModule(i.moduleId)
    const state = this.maintenance(i.moduleId)
    if (profileId) {
      const visible = new Set(this.tracked(i.moduleId).map((d) => d.id))
      state.bindings = state.bindings
        .filter((b) => visible.has(b.documentId))
        .map((b) => ({ ...b, dependsOn: b.dependsOn.filter((id) => visible.has(id)) }))
      for (const b of state.branches) {
        b.pending = b.pending.filter((d) => visible.has(d.documentId))
        for (const [id, v] of Object.entries(b.verified)) {
          if (!visible.has(id)) delete b.verified[id]
          else for (const dep of Object.keys(v.dependencies)) if (!visible.has(dep)) delete v.dependencies[dep]
        }
      }
    }
    const { snapshot } = this.identity(profileId, i.moduleId, state)
    const name = i.branch ?? state.mainBranch,
      b = state.branches.find((x) => x.branch === name)
    const end = i.offset + 20
    const nextOffset =
      Math.max(
        state.bindings.length,
        b?.pending.length ?? 0,
        b?.unmapped.length ?? 0,
        Object.keys(b?.verified ?? {}).length,
      ) > end
        ? end
        : null
    if (profileId) this.audit(profileId, 'maintenance-state', i.moduleId)
    return {
      snapshot,
      version: state.version,
      awaitingContent: this.pendingContent(i.moduleId)
        .filter((p) => !profileId || p.request.profileId === profileId)
        .map((p) => p.request.id),
      mainBranch: state.mainBranch,
      branch: name,
      branches: state.branches.map((x) => x.branch),
      commit: b?.commit,
      target: b?.target,
      completedAt: b?.at,
      pending: b?.pending.slice(i.offset, end) ?? [],
      pendingCount: b?.pending.length ?? 0,
      unmapped: b?.unmapped.slice(i.offset, end) ?? [],
      unmappedCount: b?.unmapped.length ?? 0,
      bindingCount: state.bindings.length,
      nextOffset,
      ...(i.details
        ? {
            bindings: state.bindings
              .slice(i.offset, end)
              .map((b) => ({ ...b, path: this.path(this.document(i.moduleId, b.documentId)) })),
            verified: Object.entries(b?.verified ?? {})
              .slice(i.offset, end)
              .map(([documentId, v]) => ({ documentId, ...v })),
            history: state.history,
          }
        : {}),
    }
  }
  async health(profileId: string | undefined, raw: unknown): Promise<HealthReport> {
    const i = parse(healthSchema, raw),
      id = i.moduleId
    if (profileId) this.scope(profileId, id)
    else this.activeModule(id)
    const state = this.maintenance(id),
      identity = this.identity(profileId, id, state)
    const { snapshot } = identity
    let report = this.reports.get(id)?.report
    if (
      (i.snapshot && i.snapshot !== snapshot) ||
      (i.offset && (!report || this.reports.get(id)?.snapshot !== snapshot || i.snapshot !== snapshot))
    )
      throw new AppError('KNOWLEDGE_CHANGED')
    if (!i.offset || !report) {
      const docs = this.summaries(id).filter((d) => this.visible(d))
      const context: HealthInput = {
        now: Date.now(),
        ignored: state.ignored,
        bindings: state.bindings,
        verified: state.branches.find((b) => b.branch === state.mainBranch)?.verified ?? {},
        emptyFolders: docs
          .filter((d) => d.kind === 'folder' && !docs.some((c) => c.parentId === d.id))
          .map((d) => ({ doc: this.document(id, d.id), path: this.path(d) })),
      }
      const value = await this.retrieve(profileId, { moduleId: id, query: 'health' }, false, context)
      if (!value.health || this.identity(profileId, id, this.maintenance(id)).snapshot !== snapshot)
        throw new AppError('KNOWLEDGE_CHANGED')
      report = value.health
      if (this.reports.size >= 8) this.reports.delete(this.reports.keys().next().value!)
      this.reports.set(id, { snapshot, report })
      this.transaction(() => {
        this.put('health_summary', id, id, 1, {
          stamp: snapshot,
          at: report!.scannedAt,
          count: report!.findings.length,
          partial: report!.truncated,
        })
        this.db.exec('UPDATE knowledge_usage SET generation=generation+1 WHERE id=1')
      })
    }
    this.audit(profileId ?? 'desktop', 'health', id)
    const { findings, ...meta } = report
    const counts = { error: 0, warning: 0, info: 0 }
    for (const f of findings) counts[f.severity]++
    const selected = findings.filter(
      (f) => (i.scope === 'all' || f.group === i.scope) && (!i.severity || f.severity === i.severity),
    )
    const end = i.offset + i.pageSize
    return {
      ...meta,
      snapshot,
      counts,
      total: selected.length,
      nextOffset: end < selected.length ? end : null,
      findings: selected.slice(i.offset, end).map((f) => (i.compact ? { ...f, target: f.target?.slice(0, 100) } : f)),
    }
  }
  analyze(profileId: string, raw: unknown) {
    const i = parse(analyzeSchema, raw),
      { m } = this.scope(profileId, i.moduleId)
    if (m.repository !== i.repository) throw new AppError('KNOWLEDGE_CHANGED')
    const state = this.maintenance(i.moduleId)
    const result = this.plans.analyze(this.identity(profileId, m.id, state), state, i, this.tracked(m.id))
    if (result.complete)
      for (const item of result.impacts) {
        const binding = state.bindings.find((b) => b.documentId === item.documentId)
        if (binding?.headingPath) item.sectionId = locate(this.document(m.id, item.documentId), binding)?.sectionId
      }
    this.audit(profileId, 'impact', m.id)
    return result
  }
  private pendingContent(moduleId: string) {
    return this.rows<Pending>('request', moduleId).filter((p) => {
      if (p.type === 'review') return false
      this.validate(p)
      return p.request.state === 'awaiting_approval'
    })
  }
  private prepareReview(profileId: string, i: ReviewInput) {
    const current = this.maintenance(i.moduleId),
      identity = this.identity(profileId, i.moduleId, current)
    if (i.snapshot !== identity.snapshot) throw new AppError('KNOWLEDGE_CHANGED')
    const plan = i.planId ? this.plans.get(i.planId, identity) : undefined
    if (plan && this.pendingContent(i.moduleId).length) throw new AppError('KNOWLEDGE_CHANGED')
    if (i.ignore?.length) {
      const scan = this.reports.get(i.moduleId)
      if (scan?.snapshot !== i.snapshot || i.ignore.some((id) => !scan.report.findings.some((f) => f.id === id)))
        throw new AppError('KNOWLEDGE_CHANGED')
    }
    for (const r of i.reviews ?? [])
      if (r.result === 'updated') {
        const receipt = r.readReceipt ? this.receipts.get(r.readReceipt) : undefined
        if (
          !receipt?.complete ||
          receipt.profileId !== profileId ||
          receipt.profileRevision !== identity.profileRevision ||
          receipt.expiresAt <= Date.now() ||
          receipt.documentId !== r.documentId ||
          receipt.revision !== r.revision ||
          (receipt.sectionId &&
            receipt.sectionId !== plan?.impacts.find((x) => x.documentId === r.documentId)?.sectionId)
        )
          throw new AppError('KNOWLEDGE_READ_REQUIRED')
      }
    const docs = this.tracked(i.moduleId)
    const next = applyReview(current, i, docs, plan)
    const summary = {
      previousMain: current.mainBranch,
      head: plan?.headCommit,
      base: current.branches.find((b) => b.branch === i.branch)?.commit,
      pending: next.history[0].pending,
      checked: next.history[0].checked,
      documents: docs
        .filter((d) => i.bindings?.some((x) => x.documentId === d.id) || i.reviews?.some((x) => x.documentId === d.id))
        .map((d) => ({ id: d.id, path: d.path })),
      priorBindings: current.bindings.filter((b) => i.bindings?.some((x) => x.documentId === b.documentId)),
      dismissed: this.reports.get(i.moduleId)?.report.findings.filter((f) => i.ignore?.includes(f.id)),
      unmapped: plan?.unmapped,
    }
    return { next, input: i, summary }
  }

  async graph(raw: unknown) {
    const { moduleId } = parse(z.object({ moduleId: z.string().uuid() }).strict(), raw)
    return (await this.retrieve(undefined, { moduleId, query: 'graph' }, true)).graph!
  }
  async recall(profileId: string | undefined, raw: unknown) {
    return (await this.retrieve(profileId, raw)).result!
  }
  // A workspace generation also changes on unrelated edits. Fingerprint the
  // module and every document revision, including folders and archived items.
  private moduleStamp(moduleId: string) {
    return hash(
      this.db
        .prepare(
          "SELECT kind,id,revision FROM knowledge_records WHERE moduleId=? AND kind IN ('document','module') ORDER BY kind,id",
        )
        .all(moduleId),
    )
  }
  private async retrieve(profileId: string | undefined, raw: unknown, graph = false, health?: HealthInput) {
    const input = parse(recallSchema, raw)
    const { moduleId, folderId } = input
    const revision = profileId ? this.scope(profileId, moduleId).s.revision : undefined
    const options = this.options(),
      epoch = this.epoch,
      stamp = this.moduleStamp(moduleId)
    let workspace = this.workspaceStamp()
    const verify = () => {
      if (profileId) {
        if (this.scope(profileId, moduleId).s.revision !== revision) throw new AppError('ACCESS_DENIED')
      } else this.activeModule(moduleId)
      const current = this.workspaceStamp()
      if (this.epoch !== epoch || (workspace !== current && stamp !== this.moduleStamp(moduleId)))
        throw new AppError('KNOWLEDGE_CHANGED')
      workspace = current
    }
    verify()
    if (folderId) {
      const folder = this.document(moduleId, folderId)
      if (folder.kind !== 'folder' || !this.visible(folder)) throw new AppError('NOT_FOUND')
    }
    const scope = hash([moduleId, folderId, options, !!health]),
      key = hash([scope, stamp])
    const value = await this.engine.run(
      { scope, key, input, options, graph, health },
      async () => {
        const sources: Source[] = []
        const docs = this.summaries(moduleId)
        const aliases = new Map<string, string>()
        for (const d of docs) {
          if (d.kind !== 'document' && !(health && d.kind === 'entry')) continue
          const path = this.path(d)
          for (const name of names(d.title, d.filename, path)) aliases.set(name, aliases.has(name) ? '' : d.id)
          if (!this.visible(d)) continue
          if (folderId) {
            let id = d.parentId
            while (id && id !== folderId) id = this.document(moduleId, id).parentId
            if (!id) continue
          }
          sources.push({ doc: this.document(moduleId, d.id), path })
          if (sources.length % 16 === 0) {
            await new Promise<void>((resolve) => setImmediate(resolve))
            verify()
          }
        }
        const retired = this.read<Retired>('retired', moduleId) ?? []
        for (const [name, id] of aliases) if (!id) retired.push([name, ''])
        return { sources, retired }
      },
      verify,
      profileId,
    )
    verify()
    if (value.result) {
      for (const hit of [...value.result.hits, ...value.result.related]) {
        const current = this.document(moduleId, hit.documentId)
        if (current.revision !== hit.revision || !this.visible(current)) throw new AppError('KNOWLEDGE_CHANGED')
      }
      this.audit(profileId ?? 'desktop', 'recall', moduleId)
    }
    return value
  }
  readSection(profileId: string, raw: unknown) {
    const i = parse(sectionReadSchema, raw)
    const { s } = this.scope(profileId, i.moduleId)
    const d = this.document(i.moduleId, i.documentId)
    if (d.kind !== 'document' || !this.visible(d)) throw new AppError('NOT_FOUND')
    if (d.revision !== i.revision)
      throw new AppError('KNOWLEDGE_CHANGED', { currentRevision: d.revision, nextAction: 'reload_and_merge' })
    const { sections, safe } = outline(d)
    const path = this.path(d)
    const base = { documentId: d.id, revision: d.revision, path }
    if (!i.sectionId) {
      if (i.cursor >= sections.length) throw new AppError('INVALID_INPUT')
      const page = sections
        .slice(i.cursor, i.cursor + 30)
        .map(({ sectionId, headingPath, line, hasChildren, body, end }) => ({
          sectionId,
          headingPath,
          line,
          hasChildren,
          length: end - body,
        }))
      this.audit(profileId, 'outline', i.moduleId, d.id, d.revision)
      const next = i.cursor + page.length
      return {
        ...base,
        sections: page,
        nextCursor: next < sections.length ? next : null,
        complete: next === sections.length,
      }
    }
    const section = sections.find((v) => v.sectionId === i.sectionId)
    if (!section) throw new AppError('KNOWLEDGE_CHANGED')
    const text = d.markdown.slice(section.body, section.end)
    this.pruneReceipts(!i.cursor)
    const session = i.cursor ? i.readSession! : randomUUID()
    const r: Receipt | undefined = i.cursor
      ? this.receipts.get(session)
      : {
          profileId,
          profileRevision: s.revision,
          documentId: d.id,
          revision: d.revision,
          sectionId: i.sectionId,
          path,
          next: 0,
          expiresAt: Date.now() + 1800000,
          complete: false,
        }
    if (
      !r ||
      r.sectionId !== i.sectionId ||
      r.path !== path ||
      r.profileId !== profileId ||
      r.profileRevision !== s.revision ||
      r.documentId !== d.id ||
      r.revision !== d.revision ||
      r.complete ||
      r.next !== i.cursor
    )
      throw new AppError('KNOWLEDGE_READ_REQUIRED')
    let end = Math.min(i.cursor + 8000, text.length)
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--
    this.audit(profileId, 'section', i.moduleId, d.id, d.revision)
    r.next = end
    r.complete = end === text.length
    this.receipts.set(session, r)
    const editable = safe && (!section.level || d.markdown[section.body - 1] === '\n')
    return {
      ...base,
      sectionId: i.sectionId,
      headingPath: section.headingPath,
      line: section.line,
      hasChildren: section.hasChildren,
      editable,
      markdown: text.slice(i.cursor, end),
      complete: r.complete,
      readSession: session,
      nextCursor: r.complete ? null : end,
      ...(r.complete && editable ? { sectionReceipt: session } : {}),
    }
  }
  readDocument(profileId: string, raw: unknown) {
    const i = parse(moduleReadSchema, raw),
      { s } = this.scope(profileId, i.moduleId),
      d = this.document(i.moduleId, i.documentId)
    if (d.kind === 'folder' || !this.visible(d)) throw new AppError('NOT_FOUND')
    if (i.revision !== undefined && i.revision !== d.revision)
      throw new AppError('KNOWLEDGE_CHANGED', { currentRevision: d.revision, nextAction: 'reload_and_merge' })
    this.pruneReceipts(i.cursor === 0)
    const session = i.cursor === 0 ? randomUUID() : i.readSession!,
      r =
        i.cursor === 0
          ? {
              profileId,
              profileRevision: s.revision,
              documentId: d.id,
              revision: d.revision,
              next: 0,
              expiresAt: Date.now() + 1800000,
              complete: false,
            }
          : this.receipts.get(session)
    if (
      !r ||
      r.sectionId !== undefined ||
      r.profileId !== profileId ||
      r.profileRevision !== s.revision ||
      r.documentId !== d.id ||
      r.revision !== d.revision ||
      r.next !== i.cursor
    )
      throw new AppError('KNOWLEDGE_READ_REQUIRED')
    let end = Math.min(i.cursor + 8000, d.markdown.length)
    if (end < d.markdown.length && /[\uD800-\uDBFF]/.test(d.markdown[end - 1])) end--
    this.audit(profileId, 'read', d.moduleId, d.id, d.revision)
    r.next = end
    r.complete = end === d.markdown.length
    this.receipts.set(session, r)
    return {
      ...summary(d),
      documentId: d.id,
      path: this.path(d),
      markdown: d.markdown.slice(i.cursor, end),
      readSession: session,
      complete: r.complete,
      nextCursor: r.complete ? null : end,
      ...(r.complete ? { readReceipt: session } : {}),
    }
  }
  private pruneReceipts(creating: boolean) {
    for (const [k, v] of this.receipts) if (v.expiresAt <= Date.now()) this.receipts.delete(k)
    if (creating && this.receipts.size >= 500) this.receipts.delete(this.receipts.keys().next().value!)
  }
  private receipt(profileId: string, i: KnowledgeSave) {
    const s = this.operations.knowledgeScope(profileId),
      r = i.readReceipt ? this.receipts.get(i.readReceipt) : undefined
    if (
      !r ||
      r.sectionId !== undefined ||
      !r.complete ||
      r.expiresAt <= Date.now() ||
      r.profileId !== profileId ||
      r.profileRevision !== s.revision ||
      r.documentId !== i.documentId ||
      r.revision !== i.revision
    )
      throw new AppError('KNOWLEDGE_READ_REQUIRED')
  }
  private checkPlacement(d: KnowledgeDocument) {
    if (d.kind === 'document' && !d.filename.toLowerCase().endsWith('.md')) throw new AppError('KNOWLEDGE_CONFLICT')
    const all = this.summaries(d.moduleId, true)
    const creating = !all.some((v) => v.id === d.id)
    if (
      (creating && (all.length >= 200 || this.documentCount() >= knowledgeItemLimit)) ||
      all.reduce((n, v) => n + (v.id === d.id ? 0 : v.bodyBytes!), Buffer.byteLength(d.markdown)) > 8388608
    )
      throw new AppError('KNOWLEDGE_LIMIT')
    if (d.kind === 'entry') {
      if (d.parentId || d.filename !== 'INDEX.md' || d.markdown.length > 1000 || d.archived)
        throw new AppError('KNOWLEDGE_CONFLICT')
      return
    }
    if (!d.summary && d.kind === 'document') throw new AppError('INVALID_INPUT')
    if (d.parentId) {
      let parent = this.document(d.moduleId, d.parentId)
      const seen = new Set([d.id])
      while (true) {
        if (seen.has(parent.id) || parent.kind !== 'folder' || parent.archived) throw new AppError('KNOWLEDGE_CONFLICT')
        seen.add(parent.id)
        if (!parent.parentId) break
        parent = this.document(d.moduleId, parent.parentId)
      }
    }
    if (
      !d.archived &&
      all.some(
        (v) =>
          v.id !== d.id &&
          !v.archived &&
          v.parentId === d.parentId &&
          v.filename.toLocaleLowerCase() === d.filename.toLocaleLowerCase(),
      )
    )
      throw new AppError('KNOWLEDGE_CONFLICT')
    if (d.kind === 'folder' && d.archived && all.some((v) => v.parentId === d.id))
      throw new AppError('KNOWLEDGE_CONFLICT')
  }
  private prepare(type: 'save' | 'change', input: KnowledgeSave | KnowledgeChange, actor: string) {
    const old = input.documentId ? this.document(input.moduleId, input.documentId) : null
    if (old && old.revision !== input.revision)
      throw new AppError('KNOWLEDGE_CHANGED', { currentRevision: old.revision, nextAction: 'reload_and_merge' })
    const now = Date.now()
    let after: KnowledgeDocument
    if (type === 'save') {
      const i = input as KnowledgeSave
      if (old && (old.kind === 'folder' || !this.visible(old))) throw new AppError('KNOWLEDGE_CONFLICT')
      after = {
        ...(old ?? { id: randomUUID(), moduleId: i.moduleId, kind: 'document', archived: false, createdAt: now }),
        parentId: i.parentId === undefined ? (old?.parentId ?? null) : i.parentId,
        title: i.title ?? old!.title,
        filename: i.filename ?? old!.filename,
        summary: i.summary ?? old!.summary,
        keywords: i.keywords ?? old?.keywords ?? [],
        markdown: i.markdown,
        revision: (old?.revision ?? 0) + 1,
        updatedAt: now,
        updatedBy: actor,
        reason: i.reason,
      }
    } else {
      const i = input as KnowledgeChange
      if (i.action === 'create_folder') {
        after = {
          id: randomUUID(),
          moduleId: i.moduleId,
          parentId: i.parentId ?? null,
          kind: 'folder',
          title: i.title!,
          filename: i.filename!,
          summary: '',
          keywords: [],
          markdown: '',
          archived: false,
          revision: 1,
          createdAt: now,
          updatedAt: now,
          updatedBy: actor,
          reason: i.reason,
        }
      } else {
        if (!old || (old.kind === 'entry' && i.action !== 'restore_version')) throw new AppError('KNOWLEDGE_CONFLICT')
        after = { ...old, revision: old.revision + 1, updatedAt: now, updatedBy: actor, reason: i.reason }
        if (i.action === 'rename') {
          after.title = i.title!
          after.filename = i.filename!
        }
        if (i.action === 'move') after.parentId = i.parentId!
        if (i.action === 'archive') after.archived = true
        if (i.action === 'restore') after.archived = false
        if (i.action === 'restore_version') {
          const previous = this.read<KnowledgeDocument>('version', old.id + ':' + i.fromRevision)
          if (!previous || previous.moduleId !== i.moduleId) throw new AppError('NOT_FOUND')
          after = {
            ...previous,
            id: old.id,
            createdAt: old.createdAt,
            revision: old.revision + 1,
            updatedAt: now,
            updatedBy: actor,
            reason: i.reason,
          }
        }
      }
    }
    parse(knowledgeDocumentSchema, after)
    this.checkPlacement(after)
    return { before: old, after }
  }
  private persist(d: KnowledgeDocument) {
    // Rotate before allocating. The caller's savepoint restores evicted versions on failure.
    this.db
      .prepare(
        "DELETE FROM knowledge_records WHERE rowid IN (SELECT rowid FROM knowledge_records WHERE kind='version' AND moduleId=? AND id LIKE ? ORDER BY revision DESC LIMIT -1 OFFSET 49)",
      )
      .run(d.moduleId, d.id + ':%')
    this.legacySummaries.delete(d.id)
    this.put('document', d.id, d.moduleId, d.revision, d)
    this.put('version', d.id + ':' + d.revision, d.moduleId, d.revision, d)
    this.put('summary', d.id, d.moduleId, d.revision, { ...summary(d), bodyBytes: Buffer.byteLength(d.markdown) })
  }

  private commit(before: KnowledgeDocument | null, after: KnowledgeDocument) {
    const current = before ? this.document(before.moduleId, before.id) : null
    if (hash(current) !== hash(before))
      throw new AppError('KNOWLEDGE_CHANGED', { currentRevision: current?.revision, nextAction: 'reload_and_merge' })
    this.checkPlacement(after)
    if (
      before &&
      (before.filename !== after.filename ||
        before.parentId !== after.parentId ||
        before.title !== after.title ||
        before.archived !== after.archived)
    ) {
      const retired = new Map(this.read<Retired>('retired', after.moduleId) ?? [])
      const prev = this.path(before)
      for (const doc of before.kind === 'folder' ? this.summaries(before.moduleId) : [before]) {
        const path = this.path(doc)
        if (doc.kind !== 'document' || (doc.id !== before.id && !path.startsWith(prev + '/'))) continue
        for (const key of names(doc.title, doc.filename, path)) {
          if (!retired.has(key)) retired.set(key, doc.id)
        }
      }
      this.put('retired', after.moduleId, after.moduleId, after.revision, [...retired])
    }
    this.persist(after)
    const structural =
      !before ||
      ['parentId', 'title', 'filename', 'summary', 'keywords', 'archived'].some(
        (k) =>
          JSON.stringify(before[k as keyof KnowledgeDocument]) !== JSON.stringify(after[k as keyof KnowledgeDocument]),
      )
    if (structural) {
      const m = this.module(after.moduleId)
      this.put('module', m.id, m.id, m.revision + 1, { ...m, revision: m.revision + 1, updatedAt: Date.now() })
    }
  }
  saveDesktop(raw: unknown) {
    const i = parse(moduleDocumentSaveSchema, raw)
    this.activeModule(i.moduleId)
    const { before, after } = this.prepare('save', i, 'desktop')
    return this.transaction(() => {
      this.commit(before, after)
      this.audit('desktop', 'save', i.moduleId, after.id, after.revision)
      return after
    })
  }
  changeDesktop(raw: unknown) {
    const i = parse(moduleChangeSchema, raw)
    this.activeModule(i.moduleId)
    const { before, after } = this.prepare('change', i, 'desktop')
    return this.transaction(() => {
      this.commit(before, after)
      this.audit('desktop', 'change', i.moduleId, after.id, after.revision)
      return after
    })
  }
  versions(profileId: string | undefined, raw: unknown) {
    const i = parse(knowledgeHistorySchema, raw)
    if (profileId) {
      const { s } = this.scope(profileId, i.moduleId)
      const d = this.document(i.moduleId, i.documentId)
      if (!this.visible(d) && !s.moduleWriteIds.includes(i.moduleId)) throw new AppError('ACCESS_DENIED')
    } else this.document(i.moduleId, i.documentId)
    return this.db
      .prepare(
        "SELECT id FROM knowledge_records WHERE kind='version' AND moduleId=? AND id LIKE ? ORDER BY revision DESC LIMIT 50",
      )
      .all(i.moduleId, i.documentId + ':%')
      .map((row) => this.read<KnowledgeDocument>('version', String(row.id))!)
      .map((d) =>
        profileId ? { revision: d.revision, updatedAt: d.updatedAt, updatedBy: d.updatedBy, reason: d.reason } : d,
      )
  }
  createModule(profileId: string, raw: unknown) {
    return this.submit(profileId, 'create', raw)
  }
  private checkNewModule(m: KnowledgeModule, scope: ReturnType<OperationService['knowledgeScope']>) {
    if (!scope.canCreate) throw new AppError('ACCESS_DENIED')
    if (
      this.documentCount() >= knowledgeItemLimit ||
      this.rows('module').length >= 100 ||
      scope.moduleIds.length >= 100
    )
      throw new AppError('KNOWLEDGE_LIMIT')
    // Only compare projects already granted to this profile. Never reveal other projects by name.
    for (const id of scope.moduleIds) {
      const current = this.module(id)
      if (
        current.name.toLowerCase() === m.name.toLowerCase() ||
        (m.repository && current.repository === m.repository) ||
        (m.workspace && current.workspace === m.workspace)
      )
        throw new AppError('KNOWLEDGE_CONFLICT')
    }
  }
  submit(profileId: string, type: 'save' | 'change' | 'create' | 'edit' | 'review', raw: unknown) {
    if (this.halted) throw new AppError('STORAGE_FAILED')
    const i =
      type === 'review'
        ? parse(reviewSchema, raw)
        : type === 'edit'
          ? parse(sectionEditSchema, raw)
          : type === 'create'
            ? parse(moduleCreateSchema, raw)
            : type === 'save'
              ? parse(moduleDocumentSaveSchema, raw)
              : parse(moduleChangeSchema, raw)
    const s = this.operations.knowledgeScope(profileId)
    if (!('moduleId' in i) && !s.canCreate) throw new AppError('ACCESS_DENIED')
    const digest = hash({ type, input: i }),
      key = hash([profileId, i.requestKey])
    this.indexLegacyRequests()
    const lookup = this.db.prepare('SELECT requestId FROM knowledge_lookup WHERE fingerprint=?').get(key)
    if (lookup && !lookup.requestId) throw new AppError('ACCESS_DENIED')
    const prior = lookup ? this.pending(String(lookup.requestId)) : undefined
    if (prior) {
      if (prior.digest !== digest) throw new AppError('INVALID_INPUT')
      return this.request(profileId, { requestId: prior.request.id })
    }
    const policy = this.operations.policy.get()
    if (policy.denyExecution || policy.mode === 'paused') throw new AppError('ACCESS_DENIED')
    const now = Date.now()
    let m: KnowledgeModule, after: KnowledgeDocument, before: KnowledgeDocument | null, input: Pending['input']
    let maintenance: Pending['maintenance']
    let section: KnowledgeRequest['section']
    let updatedSectionId: string | undefined
    if ('expectedVersion' in i) {
      m = this.scope(profileId, i.moduleId, true).m
      maintenance = this.prepareReview(profileId, i)
      before = after = this.document(m.id, m.entryId)
      input = { moduleId: m.id, reason: i.reason, requestKey: i.requestKey, markdown: after.markdown }
    } else if ('moduleId' in i) {
      m = this.scope(profileId, i.moduleId, true).m
      if ('sectionReceipt' in i) {
        const d = this.document(i.moduleId, i.documentId)
        if (d.revision !== i.revision)
          throw new AppError('KNOWLEDGE_CHANGED', { currentRevision: d.revision, nextAction: 'reload_and_merge' })
        const r = this.receipts.get(i.sectionReceipt)
        if (
          !r ||
          !r.complete ||
          r.expiresAt <= now ||
          r.profileId !== profileId ||
          r.profileRevision !== s.revision ||
          r.documentId !== d.id ||
          r.revision !== i.revision ||
          r.sectionId !== i.sectionId ||
          r.path !== this.path(d)
        )
          throw new AppError('KNOWLEDGE_READ_REQUIRED')
        const patch = patchSection(d, i.sectionId, i.operation, i.content)
        updatedSectionId = patch.updatedSectionId
        section = { headingPath: patch.headingPath, line: patch.line, operation: i.operation }
        input = parse(moduleDocumentSaveSchema, {
          moduleId: i.moduleId,
          documentId: d.id,
          revision: d.revision,
          reason: i.reason,
          requestKey: i.requestKey,
          markdown: patch.markdown,
        })
      } else {
        if (type === 'save' && i.documentId) this.receipt(profileId, i as KnowledgeSave)
        input = i
      }
      const prepared = this.prepare(type === 'change' ? 'change' : 'save', input, 'agent:' + s.name)
      before = prepared.before
      after = prepared.after
    } else {
      const { requestKey, reason, markdown, ...settings } = i
      m = {
        ...settings,
        id: randomUUID(),
        entryId: randomUUID(),
        assetIds: [],
        archived: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      }
      this.checkNewModule(m, s)
      before = null
      after = this.newEntry(m, 'agent:' + s.name, reason, markdown)
      input = { moduleId: m.id, requestKey, reason, markdown }
    }
    const count = this.db.prepare("SELECT count(*) AS n FROM knowledge_records WHERE kind='request'").get()!
    if (Number(count.n) >= 100 && this.pendingIds().length >= 100) throw new AppError('KNOWLEDGE_LIMIT')
    const request: KnowledgeRequest = {
      ...(maintenance ? { maintenance: true } : {}),
      ...(section ? { section } : {}),
      ...(type === 'create' ? { createsModule: true } : {}),
      id: randomUUID(),
      profileId,
      profileName: s.name,
      moduleId: m.id,
      moduleName: m.name,
      path: this.path(after),
      previousPath: before ? this.path(before) : undefined,
      name: after.title,
      reason: i.reason,
      state: 'awaiting_approval',
      createdAt: now,
      expiresAt: Math.min(now + 300000, s.expiresAt ?? Infinity),
    }
    const p: Pending = {
      maintenance,
      request,
      input,
      type: type === 'edit' ? 'save' : type,
      updatedSectionId,
      digest,
      before,
      after,
      profileRevision: s.revision,
      policyRevision: policy.revision,
      moduleSettings: this.settings(m),
      epoch: this.epoch,
      ...(type === 'create' ? { proposedModule: m } : {}),
    }
    this.transaction(() => {
      this.put('request', key, m.id, 2, p)
      this.db.prepare('INSERT INTO knowledge_lookup VALUES(?,?)').run(key, request.id)
    })
    return !s.requiresApproval && !policy.forceApproval
      ? this.decide({ requestId: request.id, approve: true })
      : request
  }
  private indexLegacyRequests() {
    this.servers.assertUnlocked()
    const legacy = this.db.prepare("SELECT id FROM knowledge_records WHERE kind='request' AND revision=1").all()
    if (!legacy.length) return
    this.transaction(() => {
      for (const row of legacy) {
        const key = String(row.id)
        const p = this.read<Pending>('request', key)!
        if (hash([p.request.profileId, p.input.requestKey]) !== key) throw new AppError('STORAGE_FAILED')
        this.db.prepare('INSERT INTO knowledge_lookup VALUES(?,?)').run(key, p.request.id)
        // A pre-upgrade pending intent cannot survive the process epoch change.
        if (p.request.state === 'awaiting_approval') p.request.state = 'invalidated'
        this.finish(p)
      }
    })
  }
  private pending(id: string): Pending | Outcome {
    this.indexLegacyRequests()
    const row = this.db.prepare('SELECT fingerprint FROM knowledge_lookup WHERE requestId=?').get(id)
    if (!row) throw new AppError('NOT_FOUND')
    const key = String(row.fingerprint)
    const p = this.read<Pending>('request', key) ?? this.read<Outcome>('outcome', key)
    if (!p || p.request.id !== id || (!('after' in p) && p.request.state === 'awaiting_approval'))
      throw new AppError('STORAGE_FAILED')
    return p
  }
  private validate(p: Pending | Outcome) {
    if (!('after' in p)) return
    if (p.request.state !== 'awaiting_approval') return
    try {
      const s = this.operations.knowledgeScope(p.request.profileId),
        policy = this.operations.policy.get()
      if (
        this.halted ||
        p.epoch !== this.epoch ||
        p.request.expiresAt <= Date.now() ||
        s.revision !== p.profileRevision ||
        policy.revision !== p.policyRevision ||
        policy.denyExecution ||
        policy.mode === 'paused' ||
        this.settings(
          p.type === 'create' ? p.proposedModule! : this.scope(p.request.profileId, p.request.moduleId, true).m,
        ) !== p.moduleSettings ||
        this.path(p.after) !== p.request.path ||
        (p.before && this.path(p.before) !== p.request.previousPath) ||
        hash(p.before) !== hash(p.before ? this.document(p.request.moduleId, p.before.id) : null)
      )
        throw new AppError('KNOWLEDGE_CHANGED')
      if (p.type === 'create') this.checkNewModule(p.proposedModule!, s)
      else if (p.type === 'review') {
        if (
          !p.maintenance ||
          (p.maintenance.input.planId && this.pendingContent(p.request.moduleId).length) ||
          this.identity(p.request.profileId, p.request.moduleId, this.maintenance(p.request.moduleId)).snapshot !==
            p.maintenance.input.snapshot
        )
          throw new AppError('KNOWLEDGE_CHANGED')
      } else this.checkPlacement(p.after)
    } catch {
      p.request.state = 'invalidated'
      this.finish(p)
    }
  }
  private finish(p: Pending) {
    const key = hash([p.request.profileId, p.input.requestKey])
    this.transaction(() => {
      this.db.prepare("DELETE FROM knowledge_records WHERE kind='request' AND id=?").run(key)
      const { type, request, digest } = p
      this.put('outcome', key, request.moduleId, 1, { type, request, digest })
      // Keep only the latest 100 display details. Older retries still see the same outcome.
      const oldest = this.db
        .prepare(
          "SELECT id FROM knowledge_records WHERE kind='outcome' AND revision=1 ORDER BY rowid DESC LIMIT 1 OFFSET 100",
        )
        .get()
      if (oldest) {
        const id = String(oldest.id)
        const result = this.read<Outcome>('outcome', id)!
        const r = result.request
        result.request = {
          ...r,
          profileName: '',
          name: '',
          reason: '',
          path: undefined,
          previousPath: undefined,
          moduleName: undefined,
          section: undefined,
        }
        this.put('outcome', id, r.moduleId, 2, result)
      }
    })
  }
  request(profileId: string, raw: unknown) {
    const i = parse(knowledgeRequestSchema, raw),
      p = this.pending(i.requestId)
    if (p.request.profileId !== profileId) throw new AppError('ACCESS_DENIED')
    if (p.type === 'create' && p.request.state !== 'succeeded') {
      if (!this.operations.knowledgeScope(profileId).canCreate) throw new AppError('ACCESS_DENIED')
    } else this.scope(profileId, p.request.moduleId)
    this.validate(p)
    return p.request
  }
  private activeRequests() {
    this.indexLegacyRequests()
    return this.rows<Pending>('request')
      .filter((p) => {
        this.validate(p)
        return p.request.state === 'awaiting_approval'
      })
      .map((p) => p.request)
  }
  activityRequests(pending: boolean) {
    const active = this.activeRequests()
    return pending ? active : this.recentOutcomes()
  }
  private recentOutcomes() {
    return this.db.prepare("SELECT id FROM knowledge_records WHERE kind='outcome' AND revision=1").all()
      .map(row => this.read<Outcome>('outcome', String(row.id))!.request)
  }
  requests() {
    const active = this.activeRequests()
    return [...active, ...this.recentOutcomes()]
      .sort(
        (a, b) =>
          Number(b.state === 'awaiting_approval') - Number(a.state === 'awaiting_approval') ||
          b.createdAt - a.createdAt,
      )
      .slice(0, 100)
  }
  review(raw: unknown): import('../../shared/knowledge').KnowledgeReview {
    const i = parse(knowledgeRequestSchema, raw),
      p = this.pending(i.requestId)
    this.validate(p)
    if (!('after' in p) || p.request.state !== 'awaiting_approval')
      return { request: p.request, before: null, after: null }
    return {
      request: p.request,
      proposedModule: p.proposedModule,
      ...(p.maintenance && p.request.state === 'awaiting_approval'
        ? { maintenance: { input: p.maintenance.input, summary: p.maintenance.summary } }
        : {}),
      before: p.request.state === 'awaiting_approval' ? p.before : null,
      after: p.request.state === 'awaiting_approval' ? p.after : null,
    }
  }
  decide(raw: unknown) {
    const i = parse(z.object({ requestId: z.string().uuid(), approve: z.boolean() }).strict(), raw),
      p = this.pending(i.requestId)
    this.validate(p)
    if (!('after' in p) || p.request.state !== 'awaiting_approval') return p.request
    if (!i.approve) {
      p.request.state = 'rejected'
      this.finish(p)
      return p.request
    }
    return this.transaction(() => {
      if (p.type === 'create') {
        const m = p.proposedModule!
        this.put('module', m.id, m.id, m.revision, m)
        this.persist(p.after)
        this.operations.grantCreatedModule(p.request.profileId, m.id)
      } else if (p.type === 'review') this.saveMaintenance(p.request.moduleId, p.maintenance!.next)
      else this.commit(p.before, p.after)
      if (p.maintenance)
        this.audit(p.request.profileId, 'maintenance-review', p.request.moduleId, undefined, p.maintenance.next.version)
      else this.audit(p.request.profileId, 'write', p.request.moduleId, p.after.id, p.after.revision)
      p.request = {
        ...p.request,
        state: 'succeeded',
        ...(p.maintenance
          ? { revision: p.maintenance.next.version }
          : { documentId: p.after.id, revision: p.after.revision }),
        ...(p.updatedSectionId ? { sectionId: p.updatedSectionId } : {}),
      }
      this.finish(p)
      return p.request
    })
  }
  pendingIds() {
    if (this.servers.vaultState !== 'unlocked') return []
    return this.activeRequests().map((r) => r.id)
  }
  portable(): KnowledgePortable {
    const modules = this.rows<KnowledgeModule>('module')
    const maintenance = modules.flatMap((m) => {
      const { bindings, mainBranch } = this.maintenance(m.id)
      return bindings.length || mainBranch ? [{ moduleId: m.id, bindings, mainBranch }] : []
    })
    return {
      modules,
      documents: this.rows<KnowledgeDocument>('document'),
      ...(maintenance.length ? { maintenance } : {}),
    }
  }
  restorePortable(raw: unknown, assetMap: Map<string, string>) {
    const p = parse(knowledgePortableSchema, raw),
      ids = new Map<string, string>()
    if (
      this.rows('module').length + p.modules.length > 100 ||
      this.documentCount() + p.documents.length > knowledgeItemLimit
    )
      throw new AppError('KNOWLEDGE_LIMIT')
    for (const m of p.modules) {
      const docs = p.documents.filter((d) => d.moduleId === m.id)
      if (docs.length > 200 || docs.reduce((n, d) => n + Buffer.byteLength(d.markdown), 0) > 8388608)
        throw new AppError('KNOWLEDGE_LIMIT')
    }
    for (const m of p.modules) ids.set(m.id, randomUUID())
    for (const d of p.documents) ids.set(d.id, randomUUID())
    return this.transaction(() => {
      for (const m of p.modules) {
        const saved = {
          ...m,
          id: ids.get(m.id)!,
          entryId: ids.get(m.entryId)!,
          assetIds: m.assetIds.flatMap((id) => (assetMap.has(id) ? [assetMap.get(id)!] : [])),
          revision: 1,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
        this.put('module', saved.id, saved.id, 1, saved)
      }
      for (const d of p.documents)
        this.persist({
          ...d,
          id: ids.get(d.id)!,
          moduleId: ids.get(d.moduleId)!,
          parentId: d.parentId ? ids.get(d.parentId)! : null,
          revision: 1,
          updatedBy: 'desktop',
          reason: 'restore backup',
        })
      for (const rules of p.maintenance ?? []) {
        const id = ids.get(rules.moduleId)
        if (!id || !p.modules.some((m) => m.id === rules.moduleId)) throw new AppError('BACKUP_INVALID')
        validateBindings(
          rules.bindings,
          p.documents.filter((d) => d.moduleId === rules.moduleId),
        )
        this.saveMaintenance(id, {
          ...fresh(),
          mainBranch: rules.mainBranch,
          bindings: rules.bindings.map((b) => ({
            ...b,
            documentId: ids.get(b.documentId)!,
            dependsOn: b.dependsOn.map((d) => ids.get(d)!),
          })),
        })
      }
      return p.modules.length
    })
  }
}
