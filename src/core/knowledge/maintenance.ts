import { randomUUID } from 'node:crypto'
import type { KnowledgeSummary } from '../../shared/knowledge'
import type {
  Maintenance,
  Analysis,
  Impact,
  ReviewInput,
  BranchState,
  Binding,
} from '../../shared/knowledge-maintenance'
import { AppError } from '../../shared/errors'
import { digest } from './health'

export function fresh(): Maintenance {
  return { version: 0, branches: [], history: [], bindings: [], ignored: [] }
}
type Doc = KnowledgeSummary & { path: string }
type Identity = { profileId: string; profileRevision: number; moduleId: string; snapshot: string }
type Plan = Identity & {
  header: string
  next: number | null
  worktree: string[]
  skipped: string[]
  branch: string
  headCommit?: string
  mode: Analysis['mode']
  impacts: Impact[]
  unmapped: string[]
  fingerprints: Record<string, string>
  inventory: string
  expires: number
}
function matches(path: string, rule: string) {
  if (rule.endsWith('/**')) return path.startsWith(rule.slice(0, -2))
  const [a, b] = rule.split('*')
  return b === undefined
    ? path === rule
    : path.startsWith(a) &&
        path.endsWith(b) &&
        path.length >= a.length + b.length &&
        !path.slice(a.length).includes('/')
}
const invalid = (): never => {
  throw new AppError('INVALID_INPUT')
}
const changed = (): never => {
  throw new AppError('KNOWLEDGE_CHANGED')
}
export function validateBindings(bindings: Binding[], docs: KnowledgeSummary[]) {
  const ids = new Set(docs.filter((d) => d.kind !== 'folder').map((d) => d.id))
  if (new Set(bindings.map((b) => b.documentId)).size !== bindings.length) invalid()
  for (const b of bindings) {
    if (!ids.has(b.documentId) || b.dependsOn.some((id) => !ids.has(id) || id === b.documentId)) invalid()
  }
}
export function impactPlan(state: Maintenance, i: Analysis, docs: Doc[]) {
  const branch = state.branches.find((x) => x.branch === i.branch)
  if (i.mode === 'incremental' && (!branch?.commit || branch.commit !== i.baseCommit)) changed()
  if (i.mode === 'files' ? i.headCommit || i.baseCommit : !i.headCommit) invalid()
  const inventory = digest([i.mode, i.baseCommit, i.headCommit, i.changes])
  const resuming = branch?.inventory === inventory
  if (i.mode !== 'incremental' && i.baseCommit) invalid()
  const pending = new Set(branch?.pending.map((x) => x.documentId))
  const touched = new Set<string>(),
    fingerprints: Record<string, string> = {}
  const worktree: string[] = []
  const bindings = new Map(state.bindings.map((b) => [b.documentId, b]))
  const impacts = new Map<string, Impact>(),
    skipped: string[] = []
  const paths = new Map<string, string[]>()
  const exact = new Map<string, Set<string>>(),
    pattern = new Map<string, Set<string>>()
  for (const b of state.bindings)
    for (const key of b.paths) {
      const map = key.includes('*') ? pattern : exact
      if (!map.has(key)) map.set(key, new Set())
      map.get(key)!.add(b.documentId)
    }
  if (pattern.size * i.changes.length > 3000000) throw new AppError('KNOWLEDGE_LIMIT')
  const candidates = new Map<string, Analysis['changes']>()
  const active = new Set(docs.map((d) => d.id))
  for (const change of i.changes) {
    const hits = new Set<string>()
    for (const path of [change.path, change.oldPath]) {
      if (!path) continue
      for (const id of exact.get(path) ?? []) hits.add(id)
      for (const [key, ids] of pattern) if (matches(path, key)) for (const id of ids) hits.add(id)
    }
    for (const id of hits) {
      if (!active.has(id)) continue
      const list = candidates.get(id) ?? []
      list.push(change)
      candidates.set(id, list)
      touched.add(change.path)
    }
  }
  const add = (d: Doc, cause: Impact['cause']) => {
    const b = bindings.get(d.id)
    impacts.set(d.id, {
      documentId: d.id,
      revision: d.revision,
      path: d.path,
      cause,
      examples: paths.get(d.id) ?? [],
      headingPath: b?.headingPath,
    })
  }
  for (const d of docs) {
    const b = bindings.get(d.id),
      v = branch?.verified[d.id],
      files = candidates.get(d.id) ?? []
    if (files.some((f) => f.worktree || f.status === '?')) worktree.push(d.id)
    paths.set(
      d.id,
      files.slice(0, 3).map((f) => (f.oldPath ? f.oldPath + ' → ' + f.path : f.path)),
    )
    if (files.length && files.every((f) => f.fingerprint && f.status !== 'D' && !f.oldPath))
      fingerprints[d.id] = digest(files.map((f) => [f.path, f.fingerprint]).sort(([a], [b]) => a!.localeCompare(b!)))
    if (!branch || !v) add(d, 'full')
    else if (i.mode === 'full' && !resuming) add(d, 'full')
    else if (pending.has(d.id)) add(d, 'pending')
    else if (v.revision !== d.revision) add(d, 'document')
    else if (!files.length && v.worktree) add(d, 'source')
    else if (
      resuming &&
      (!files.length || !v.worktree || (!!fingerprints[d.id] && fingerprints[d.id] === v.fingerprint))
    )
      continue
    else if (b?.trackHead && v.commit !== i.headCommit) add(d, 'head')
    else if (files.length) {
      if (fingerprints[d.id] && v.fingerprint === fingerprints[d.id]) skipped.push(d.id)
      else add(d, 'source')
    } else if (i.mode === 'files' && b?.paths.length) add(d, 'source')
  }
  const direct = new Set(impacts.keys())
  const versions = new Map(docs.map((d) => [d.id, d.revision]))
  for (const d of docs) {
    const deps = bindings.get(d.id)?.dependsOn
    if (
      !direct.has(d.id) &&
      deps?.some(
        (id) =>
          (!resuming && direct.has(id)) ||
          !versions.has(id) ||
          branch?.verified[d.id]?.dependencies[id] !== versions.get(id),
      )
    )
      add(d, 'dependency')
  }
  const unmapped = [
    ...new Set([
      ...(branch?.unmapped ?? []),
      ...(resuming ? [] : i.changes.filter((c) => !touched.has(c.path)).map((c) => c.path)),
    ]),
  ]
  if (unmapped.length > 5000) throw new AppError('KNOWLEDGE_LIMIT')
  return {
    inventory,
    worktree,
    impacts: [...impacts.values()],
    unmapped,
    skipped: skipped.filter((id) => !impacts.has(id)),
    fingerprints,
  }
}

// Only transient change inventories, never source text. A completed plan is bound
// to this grant and generation. Durable progress is written through review only.
export class Plans {
  private pending = new Map<string, Identity & { key: string; changes: Analysis['changes']; expires: number }>()
  private plans = new Map<string, Plan>()
  forget(moduleId: string) {
    for (const map of [this.pending, this.plans]) for (const [id, r] of map) if (r.moduleId === moduleId) map.delete(id)
  }
  clear(profileId?: string) {
    for (const map of [this.pending, this.plans])
      for (const [id, r] of map) if (!profileId || r.profileId === profileId) map.delete(id)
  }
  analyze(identity: Identity, state: Maintenance, input: Analysis, docs: Doc[]) {
    const { batchId, pagePlanId, offset, more, changes, ...header } = input
    const now = Date.now(),
      expires = now + 1800000,
      key = digest([identity, header])
    for (const map of [this.pending, this.plans]) for (const [id, r] of map) if (r.expires <= now) map.delete(id)
    if (pagePlanId) {
      const page = this.get(pagePlanId, identity)
      if (page.next !== offset || page.header !== key || changes.length || batchId || more) changed()
      return this.page(pagePlanId, page, offset, state.version)
    }
    const batch = batchId ? this.pending.get(batchId) : undefined
    if ((batchId && (!batch || batch.key !== key)) || offset !== (batch?.changes.length ?? 0)) changed()
    const all = [...(batch?.changes ?? []), ...changes]
    if (all.length > 5000 || Buffer.byteLength(JSON.stringify(all)) > 1048576) throw new AppError('KNOWLEDGE_LIMIT')
    if (new Set(all.map((c) => c.path)).size !== all.length) invalid()
    if (more) {
      if (!changes.length) invalid()
      if (!batch && this.pending.size >= 16) throw new AppError('KNOWLEDGE_LIMIT')
      const id = batchId ?? randomUUID()
      this.pending.set(id, { ...identity, key, expires, changes: all })
      return { batchId: id, nextOffset: all.length, complete: false as const }
    }
    const { inventory, impacts, unmapped, skipped, fingerprints, worktree } = impactPlan(
      state,
      { ...input, changes: all },
      docs,
    )
    const planId = randomUUID()
    if (batchId) this.pending.delete(batchId)
    if (this.plans.size >= 32) this.plans.delete(this.plans.keys().next().value!)
    const plan = {
      ...identity,
      header: key,
      next: null,
      skipped,
      worktree,
      branch: input.branch,
      mode: input.mode,
      headCommit: input.headCommit,
      inventory,
      expires,
      impacts,
      unmapped,
      fingerprints,
    }
    this.plans.set(planId, plan)
    return this.page(planId, plan, 0, state.version)
  }
  private page(planId: string, p: Plan, offset: number, version: number) {
    const end = offset + 30
    p.next = end < Math.max(p.impacts.length, p.unmapped.length, p.skipped.length) ? end : null
    return {
      planId,
      complete: true as const,
      version,
      snapshot: p.snapshot,
      impacts: p.impacts.slice(offset, end),
      skipped: p.skipped.slice(offset, end),
      unmapped: p.unmapped.slice(offset, end),
      expires: p.expires,
      nextOffset: p.next,
      unmappedCount: p.unmapped.length,
      impactCount: p.impacts.length,
    }
  }
  get(id: string, identity: Identity) {
    const p = this.plans.get(id)
    if (
      !p ||
      p.expires <= Date.now() ||
      p.moduleId !== identity.moduleId ||
      p.snapshot !== identity.snapshot ||
      p.profileId !== identity.profileId ||
      p.profileRevision !== identity.profileRevision
    )
      return changed()
    return p
  }
}

export function applyReview(state: Maintenance, i: ReviewInput, docs: Doc[], plan?: Plan) {
  if (i.expectedVersion !== state.version) changed()
  const next = structuredClone(state)
  const now = Date.now()
  const versions = new Map(docs.map((d) => [d.id, d.revision]))
  if (!plan && !i.bindings?.length && !i.ignore?.length && !i.mainBranch) invalid()
  if (
    (!plan && (i.acknowledgeUnmapped || i.reviews?.length)) ||
    (plan && (i.bindings?.length || i.mainBranch || i.branch !== plan.branch))
  )
    invalid()
  if (i.mainBranch) next.mainBranch = i.mainBranch
  if (i.ignore) next.ignored = [...new Set([...next.ignored, ...i.ignore])].slice(-500)
  if (i.bindings) {
    validateBindings(i.bindings, docs)
    for (const binding of i.bindings) {
      const old = next.bindings.findIndex((b) => b.documentId === binding.documentId)
      if (old !== -1) next.bindings.splice(old, 1)
      next.bindings.push(binding)
      for (const b of next.branches) delete b.verified[binding.documentId]
    }
  }
  let pending = 0,
    checked = 0
  if (plan) {
    if (plan.next !== null) invalid()
    const b: BranchState = next.branches.find((b) => b.branch === plan.branch) ?? {
      branch: plan.branch,
      verified: {},
      pending: [],
      unmapped: [],
    }
    if (!next.branches.includes(b)) next.branches.push(b)
    if (next.branches.length > 32) throw new AppError('KNOWLEDGE_LIMIT')
    next.mainBranch ??= plan.branch
    const todo = new Map(plan.impacts.map((x) => [x.documentId, x]))
    const reviews = i.reviews ?? []
    if (new Set(reviews.map((r) => r.documentId)).size !== reviews.length) invalid()
    // Identical bytes may now be committed or may just have become dirty.
    const dirty = new Set(plan.worktree)
    for (const id of plan.skipped) b.verified[id].worktree = dirty.has(id) || undefined
    for (const r of reviews) {
      if (!todo.has(r.documentId) || versions.get(r.documentId) !== r.revision) changed()
      if (r.result === 'deferred') continue
      const deps = next.bindings.find((x) => x.documentId === r.documentId)?.dependsOn ?? []
      b.verified[r.documentId] = {
        revision: r.revision,
        at: now,
        commit: plan.headCommit,
        fingerprint: plan.fingerprints[r.documentId],
        worktree: dirty.has(r.documentId) || undefined,
        dependencies: Object.fromEntries(deps.filter((id) => versions.has(id)).map((id) => [id, versions.get(id)!])),
      }
      todo.delete(r.documentId)
      checked++
    }
    b.pending = [...todo.values()]
    b.unmapped = i.acknowledgeUnmapped ? [] : plan.unmapped
    pending = b.pending.length + b.unmapped.length
    b.inventory = pending ? plan.inventory : undefined
    b.target = plan.headCommit
    if (!pending) {
      b.commit = plan.headCommit
      b.at = now
    }
  }
  next.version++
  next.history.unshift({ at: now, branch: i.branch, reason: i.reason, checked, pending, commit: plan?.headCommit })
  next.history.length = Math.min(50, next.history.length)
  if (Buffer.byteLength(JSON.stringify(next)) > 2 * 1024 * 1024) throw new AppError('KNOWLEDGE_LIMIT')
  return next
}
