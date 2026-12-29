import { queryTerms } from './ranking'
import type { KnowledgeDocument } from '../../shared/knowledge'
import type { Section } from './sections'
import type { Fact } from './relations'

export type Chunk = { doc: KnowledgeDocument; path: string; section: Section; start: number; end: number; line: number }
export type Candidate = {
  chunk: Chunk
  score: number
  at: number
  exact: boolean
  matchedBy: string[]
  facets?: number[]
  contested?: boolean
  specific?: boolean
  obsolete?: boolean
  multipleFacts?: boolean
  conflictKeys?: string[]
}

// Do not use generated text, links or a module-wide dictionary to expand a query.
// Only a title/tag supported by a first-pass match in this scope can be a seed.
export function facets(query: string) {
  const parts = query
    .split(/以及|同时|和|与|[，、,；;？?]|\band\b|\bversus\b/iu)
    .map((s) => s.split(/分别|如何|怎么|有什么/)[0].trim())
    .filter((s) => s.length >= 2)
  const unique = [...new Set(parts)].slice(0, 3)
  return unique.length > 1 ? unique : []
}

export function variants(query: string, parts: string[], seeds: Candidate[], terms: Map<string, number>) {
  const expansions = new Set(parts)
  if (expansions.size === 3) return [...expansions]
  for (const {
    chunk: { doc },
  } of seeds.slice(0, 6)) {
    for (const value of [doc.title, ...doc.keywords]) {
      const key = value.trim().toLowerCase()
      if (key.length < 2 || key.length > 48 || query.includes(key)) continue
      const signals = [...terms].filter(([word, w]) => w >= 0.4 && key.includes(word))
      if (
        signals.some(([word]) => word === key) ||
        signals.some(([a]) => signals.some(([b]) => !a.includes(b) && !b.includes(a)))
      ) {
        expansions.add(key)
        break
      }
    }
    if (expansions.size >= 3) break
  }
  return [...expansions].slice(0, 3)
}

const past = /历史|以前|曾经|旧版|废弃|已弃用|historical|deprecated|previously/i
// Only rescore a bounded pool. Keep original UTF-16 offsets for line citations.
export function rerank(pool: Candidate[], query: string, terms: Map<string, number>, parts: string[], facts: Fact[]) {
  const byDoc = new Map<string, Fact[]>()
  for (const f of facts) {
    const items = byDoc.get(f.documentId) ?? []
    items.push(f)
    byDoc.set(f.documentId, items)
  }
  const historical = past.test(query)
  const intents = parts.map((p) => [p, queryTerms(p)] as const)
  for (const c of pool) {
    const { doc, section, start, end, line } = c.chunk
    const heading = section.headingPath.at(-1)?.toLowerCase() ?? ''
    const text = doc.markdown.slice(start, end).toLowerCase()
    const topic = doc.title.toLowerCase()
    const last = line + text.replace(/\n$/, '').split('\n').length - 1
    const evidence = byDoc.get(doc.id)?.filter((f) => f.line >= line && f.line <= last) ?? []
    const obsolete = evidence.length ? evidence.every((f) => f.deprecated) : past.test(heading)
    c.specific = [topic, ...doc.keywords].some(
      (t) =>
        t.length >= 2 &&
        query.includes(t.toLowerCase()) &&
        (text.includes(t.toLowerCase()) || heading.includes(t.toLowerCase())),
    )
    c.obsolete = obsolete && !historical
    c.multipleFacts = evidence.length > 1
    c.contested = evidence.some((f) => f.conflict)
    if (c.contested)
      c.conflictKeys = evidence.filter((f) => f.conflict).map((f) => f.text.split(/[:：=]/)[0].toLowerCase())
    if (evidence.length > 1) {
      // A heading match can point at the first (obsolete) fact in a long section.
      // Anchor on the matching assertion for the requested time period instead.
      const match = evidence.find((f) => f.deprecated === historical && f.text.toLowerCase().includes(query))
      if (match) {
        const offset = text.split('\n', match.line - line).reduce((total, s) => total + s.length + 1, 0)
        const pos = text.indexOf(query, offset)
        if (pos >= 0) c.at = pos
      }
    }
    if (obsolete) c.score += historical ? 0.38 : -0.44
    if (c.contested && /冲突|分歧|conflict/i.test(query)) c.score += 0.24
    if (topic.length >= 2 && query.includes(topic) && heading.includes(topic)) c.score += 0.19
    if (heading.includes(query)) c.score += 0.16
    if (topic === query) c.score += 0.18
    // Rank independent terms in a local window above scattered matches.
    const matches = [...terms].map(([t, w]) => ({ at: text.indexOf(t), w })).filter((m) => m.at >= 0)
    let best = 0,
      anchor = -1
    for (const m of matches) {
      const mass = matches.reduce((total, n) => total + (Math.abs(n.at - m.at) < 96 ? n.w : 0), 0) + m.w * 0.1
      if (mass > best) {
        best = mass
        anchor = m.at
      }
    }
    if (!c.exact && anchor >= 0 && !/[a-z0-9][_.:/-][a-z0-9]/i.test(query)) c.at = anchor
    c.score += Math.min(0.22, best * 0.04)
    c.facets = []
    intents.forEach(([p, words], i) => {
      if (
        text.includes(p) ||
        heading.includes(p) ||
        (words.size > 0 &&
          [...words].filter(([t, w]) => w >= 0.4 && (heading.includes(t) || text.includes(t))).length >= 2)
      ) {
        c.facets!.push(i)
        c.score += 0.18
      }
    })
  }
}

export function diversify(sorted: Candidate[], count: number) {
  const pending = new Set(Array.from({ length: count }, (_, i) => i))
  const chosen = new Set<Candidate>()
  const seen = new Set<string>()
  for (const item of sorted) {
    if (!pending.size) break
    if (seen.has(item.chunk.doc.id) || !item.facets?.some((i) => pending.has(i))) continue
    chosen.add(item)
    seen.add(item.chunk.doc.id)
    for (const i of item.facets) pending.delete(i)
  }
  return [...chosen, ...sorted.filter((c) => !chosen.has(c))]
}

export function adaptiveLimit(best: Candidate[], parts: number, limit: number) {
  if (best.length < 2) return limit
  // Do not trim literal occurrences, conflicting sources or a weak long tail
  // without a clear lead. The caller can force a fixed window with hybrid.
  const floor = best[0].score * 0.68
  const guaranteed = Math.max(1, parts)
  if (best[0].score < 0.35) return limit
  let keep = guaranteed
  best.slice(0, limit).forEach((c, i) => {
    if (
      c.exact ||
      c.specific ||
      c.conflictKeys?.some((k) => best[0].conflictKeys?.includes(k)) ||
      ((!best[0].specific || c.score >= best[0].score * 0.85) && c.score >= floor)
    )
      keep = i + 1
  })
  return Math.min(keep, limit)
}
