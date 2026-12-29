import { createHash } from 'node:crypto'
import { relations, type Source, type Retired } from './relations'
import { outline } from './sections'
import { encode, similarity } from './embedding'
import { sourceRoles } from './source-role'
import type { Binding, BranchState, Finding } from '../../shared/knowledge-maintenance'

export const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export type HealthInput = {
  bindings: Binding[]
  verified: BranchState['verified']
  emptyFolders: Source[]
  now: number
  ignored: string[]
}
export function locate(doc: Source['doc'], binding: Binding) {
  if (!binding.headingPath?.length) return
  const matches = outline(doc).sections.filter(
    (s) => JSON.stringify(s.headingPath) === JSON.stringify(binding.headingPath),
  )
  return matches.length === 1 ? matches[0] : undefined
}
const norm = (s: string) => s.normalize('NFC').toLowerCase().trim()
function phrases(text: string) {
  const t = norm(text.slice(0, 4096)).replace(/\s+/g, ' ')
  const set = new Set<string>()
  for (let i = 0; i + 5 <= t.length; i += 2) set.add(t.slice(i, i + 5))
  return set
}
export function inspect(sources: Source[], retired: Retired, opts: HealthInput, executable?: string) {
  const graph = relations(sources, retired, true)
  const byId = new Map(sources.map((s) => [s.doc.id, s]))
  const incoming = new Set<string>(),
    ignoredIds = new Set(opts.ignored)
  const findings: Finding[] = []
  const seen = new Set<string>()
  let ignored = 0,
    truncated = graph.truncated
  const add = (
    s: Source,
    code: Finding['code'],
    severity: Finding['severity'],
    group: Finding['group'],
    line = 1,
    target?: string,
    other?: Source,
    relatedLine?: number,
    evidence?: unknown,
  ) => {
    if (findings.length >= 4000) {
      truncated = true
      return
    }
    const id = digest([
      s.doc.id,
      s.doc.revision,
      s.path,
      code,
      line,
      target,
      other?.doc.id,
      other?.doc.revision,
      relatedLine,
      evidence,
    ])
    if (seen.has(id)) return
    seen.add(id)
    if (ignoredIds.has(id)) {
      ignored++
      return
    }
    findings.push({
      id,
      code,
      severity,
      group,
      documentId: s.doc.id,
      revision: s.doc.revision,
      path: s.path,
      line,
      target,
      relatedId: other?.doc.id,
      relatedLine,
    })
  }
  const anchors = new Map<string, Set<string>>()
  for (const { from, to, target, anchor, ambiguous } of graph.links) {
    const s = byId.get(from.documentId)!
    if (!to) {
      add(s, ambiguous ? 'ambiguous' : 'broken', ambiguous ? 'warning' : 'error', 'links', from.line, target)
      continue
    }
    if (to.documentId !== from.documentId) incoming.add(to.documentId)
    if (anchor) {
      const other = byId.get(to.documentId)!
      let headings = anchors.get(to.documentId)
      if (!headings) {
        headings = new Set(
          outline(other.doc).sections.flatMap((sec) => {
            const h = norm(sec.headingPath.at(-1) ?? '')
            return [h, h.replace(/\s+/g, '-')]
          }),
        )
        anchors.set(to.documentId, headings)
      }
      if (!headings.has(norm(anchor))) add(s, 'anchor', 'warning', 'links', from.line, target + '#' + anchor, other)
    }
  }
  const facts = new Map<string, typeof graph.facts>()
  for (const f of graph.facts) {
    if (f.source && (/^(?:\/|[a-zA-Z]:|.*(?:^|\/)\.\.(?:\/|$))/.test(f.source) || /[\x00-\x1f]/.test(f.source)))
      add(byId.get(f.documentId)!, 'invalidSource', 'info', 'links', f.line)
    if (!f.conflict) continue
    const key = norm(JSON.stringify([f.category.trim(), f.text.match(/\]\s+([^=：:]+)/)?.[1].trim(), f.scope ?? '']))
    const g = facts.get(key) ?? []
    g.push(f)
    facts.set(key, g)
  }
  for (const group of facts.values()) {
    const first = group[0]
    for (const other of group.slice(1)) {
      if (first.text.split(/[;；]/)[0] === other.text.split(/[;；]/)[0]) continue
      add(
        byId.get(first.documentId)!,
        'conflict',
        'warning',
        'quality',
        first.line,
        other.path,
        byId.get(other.documentId),
        other.line,
      )
    }
  }
  for (const s of opts.emptyFolders) add(s, 'folder', 'info', 'quality')
  for (const b of opts.bindings) {
    const s = byId.get(b.documentId)
    if (!s) continue
    const v = opts.verified[s.doc.id]
    if (b.headingPath?.length && !locate(s.doc, b)) add(s, 'heading', 'warning', 'links', 1, b.headingPath.join(' / '))
    if (b.reviewDays && opts.now - (v?.at ?? s.doc.updatedAt) >= b.reviewDays * 86400000)
      add(s, 'due', 'info', 'freshness', 1, undefined, undefined, undefined, [v?.at, b.reviewDays])
    for (const id of b.dependsOn) {
      const other = byId.get(id)
      if (!other) {
        add(s, 'source', 'warning', 'links', 1, undefined, undefined, undefined, id)
        continue
      }
      incoming.add(id)
      if (v?.dependencies[id] !== other.doc.revision) add(s, 'dependency', 'warning', 'freshness', 1, other.path, other)
    }
  }
  const docs = sources.filter((s) => s.doc.kind === 'document')
  const roles = sourceRoles(docs.map((s) => s.doc))
  const exact = new Map<string, Source>()
  let semantic: 'off' | 'unavailable' | 'available' =
    executable === undefined || docs.length < 2 ? 'off' : 'unavailable'
  let vectors: ReturnType<typeof encode>['vectors'] = []
  if (executable && docs.length > 1) {
    try {
      vectors = encode(
        executable,
        docs.map(({ doc }) => (doc.title + ' ' + doc.summary + ' ' + doc.markdown).slice(0, 800)),
      ).vectors
      if (vectors.every(Boolean)) semantic = 'available'
    } catch {
      /* Lexical checks remain available offline. */
    }
  }
  // Bounded postings shortlist. Avoid quadratic comparison of document bodies.
  const postings = new Map<string, number[]>(),
    grams: Set<string>[] = []
  for (const [idx, s] of docs.entries()) {
    const d = s.doc
    if (!graph.truncated && !incoming.has(d.id)) add(s, 'orphan', 'info', 'links')
    if (!d.summary.trim() || !d.keywords.length) add(s, 'metadata', 'info', 'quality')
    const body = d.markdown.replace(/^#{1,6}\s.*$/gm, '').trim()
    if (!body) {
      add(s, 'empty', 'info', 'quality')
      continue
    }
    const fp = digest(d.markdown.trim().replace(/\r\n/g, '\n')),
      match = exact.get(fp)
    if (match) {
      add(s, 'duplicate', 'warning', 'quality', 1, match.path, match)
      continue
    }
    exact.set(fp, s)
    if (body.length < 48) continue
    const tokens = phrases(body)
    grams[idx] = tokens
    const votes = new Map<number, number>()
    for (const phrase of tokens) {
      const entries = postings.get(phrase) ?? []
      for (const i of entries) votes.set(i, (votes.get(i) ?? 0) + 1)
      if (entries.length < 12) entries.push(idx)
      postings.set(phrase, entries)
    }
    for (const [i, count] of [...votes].sort((a, b) => b[1] - a[1]).slice(0, 4)) {
      const other = docs[i]
      if (roles.get(d.id)?.role === 'supplement' || roles.get(other.doc.id)?.role === 'supplement') continue
      const score = count / (grams[i].size + tokens.size - count)
      if (score >= 0.78 || (score >= 0.35 && similarity(vectors[i], vectors[idx]) >= 0.94)) {
        add(s, 'similar', 'info', 'quality', 1, other.path, other)
        break
      }
    }
  }
  const rank = { error: 0, warning: 1, info: 2 }
  findings.sort((a, b) => rank[a.severity] - rank[b.severity] || a.path.localeCompare(b.path) || a.line - b.line)
  return { checked: sources.length, truncated, semantic, ignored, findings, scannedAt: opts.now }
}
