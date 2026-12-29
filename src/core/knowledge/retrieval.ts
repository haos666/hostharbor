import { sourceRoles } from './source-role'
import { DatabaseSync } from 'node:sqlite'
import { relations, type Source, type Retired } from './relations'
import { Embeddings } from './embedding'
import { coverage, queryTerms, vectorFloor } from './ranking'
import type { RecallQuery, RetrievalOptions } from '../../shared/knowledge'
import { AppError } from '../../shared/errors'
import { outline } from './sections'
import { adaptiveLimit, diversify, facets, rerank, variants, type Candidate, type Chunk } from './deep'

const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu
const normalize = (s: string) => s.replace(cjk, ' $& ').replace(/\s+/g, ' ').trim()
const phrase = (s: string) => '"' + normalize(s).replaceAll('"', '""') + '"'
function lineCount(text: string) {
  return text.split('\n').length - 1
}
function boundary(text: string, n: number) {
  return n > 0 && /[\uD800-\uDBFF]/.test(text[n - 1]) ? n - 1 : n
}

// One unlocked scope per index. IDs are resolved again before results leave Core.
export class LexicalIndex {
  private db = new DatabaseSync(':memory:')
  private chunks: Chunk[] = []
  get size() {
    return this.chunks.length
  }
  readonly graph
  private readonly roles
  private texts() {
    return this.chunks.map(({ doc, section, start, end }) =>
      [...section.headingPath, ...doc.keywords, doc.markdown.slice(start, end)].join(' '),
    )
  }
  constructor(
    readonly key: string,
    sources: Source[],
    retired: Retired,
    private options: RetrievalOptions,
  ) {
    this.roles = sourceRoles(sources.map((s) => s.doc))
    this.graph = options.relations ? relations(sources, retired) : { links: [], facts: [], truncated: false }
    try {
      this.db.exec(
        "PRAGMA temp_store=MEMORY; CREATE VIRTUAL TABLE terms USING fts5(heading, tags, body, content='', tokenize='unicode61'); BEGIN",
      )
      const insert = this.db.prepare('INSERT INTO terms(rowid,heading,tags,body) VALUES(?,?,?,?)')
      for (const { doc, path } of sources) {
        const tags = normalize([doc.title, path, doc.summary, ...doc.keywords].join(' '))
        let firstChunk = true
        for (const section of outline(doc).sections) {
          const heading = normalize(section.headingPath.join(' '))
          let start = section.start,
            line = section.line
          while (start < section.end) {
            if (this.chunks.length >= 25000) throw new AppError('KNOWLEDGE_LIMIT')
            let end = boundary(doc.markdown, Math.min(start + 1600, section.end))
            if (end < section.end) {
              const split = doc.markdown.lastIndexOf('\n', end - 1)
              if (split > start + 900) end = split + 1
            }
            const rowid = this.chunks.push({ doc, path, section, start, end, line })
            insert.run(rowid, heading, firstChunk ? tags : '', normalize(doc.markdown.slice(start, end)))
            firstChunk = false
            if (end === section.end) break
            const next = boundary(doc.markdown, end - 128)
            line += lineCount(doc.markdown.slice(start, next))
            start = next
          }
        }
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.close()
      throw error
    }
  }
  close() {
    this.db.close()
    this.chunks.length = 0
  }
  search(
    { query, limit, maxChars, mode, includeRelated, preferPrimary }: RecallQuery,
    model?: Embeddings,
    progress: (n: number) => void = () => {},
  ) {
    let modeUsed = 'lexical',
      degradedReason: string | null = null
    const useVectors = mode !== 'lexical' && this.options.model !== 'off'
    if (!useVectors && ['hybrid', 'deep'].includes(mode)) degradedReason = 'model_disabled'
    const needle = query.toLowerCase()
    const identifier = /^(?:[A-Za-z0-9]+[_.:/-])+\w+$/.test(query)
    // Prevent a short error code from matching a different code with the same prefix.
    const literalAt = (s: string) => {
      let at = s.indexOf(needle)
      if (identifier)
        while (at >= 0 && (/[a-z0-9_]/.test(s[at - 1] ?? '') || /[a-z0-9_]/.test(s[at + needle.length] ?? '')))
          at = s.indexOf(needle, at + 1)
      return at
    }
    const terms = queryTerms(needle)
    // Preserve dotted names, paths and error codes inside natural-language
    // questions. Token matches on individual components are much weaker.
    const ids = needle.match(/[a-z0-9]+(?:[_.:/-][a-z0-9]+)+/g)?.slice(0, 4) ?? []
    const expression = [phrase(query), ...ids.map(phrase), ...Array.from(terms.keys(), phrase)].join(' OR ')
    const rows = this.db
      .prepare('SELECT rowid FROM terms WHERE terms MATCH ? ORDER BY bm25(terms,5,3,1),rowid LIMIT 120')
      .all(expression)
    const candidates = new Map<number, Candidate>()
    const add = (i: number, score: number, by: string) => {
      const old = candidates.get(i)
      if (old) {
        old.score += score
        if (!old.matchedBy.includes(by)) old.matchedBy.push(by)
        return
      }
      const chunk = this.chunks[i]
      const body = chunk.doc.markdown.slice(chunk.start, chunk.end).toLowerCase()
      const at = literalAt(body)
      const anchor = ids.map((id) => body.indexOf(id)).find((pos) => pos >= 0)
      const path = chunk.path.toLowerCase()
      const idMatches = ids.filter((id) => body.includes(id) || path.includes(id)).length
      const exact = at >= 0 || chunk.section.headingPath.some((h) => literalAt(h.toLowerCase()) >= 0)
      const evidence = coverage(
        terms,
        body,
        chunk.section.headingPath.join(' ').toLowerCase(),
        chunk.doc.title.toLowerCase(),
        chunk.doc.keywords.join(' ').toLowerCase(),
      )
      // Short terms can locate a document by tag or summary alone. For a
      // question, avoid citing the opening paragraph on one stray tag match.
      if (
        (by === 'fts' || by === 'expansion') &&
        !exact &&
        !idMatches &&
        !evidence.grounded &&
        terms.size > 2 &&
        ![chunk.path, chunk.doc.summary, ...chunk.doc.keywords].some((v) => v.toLowerCase().includes(needle))
      )
        return
      candidates.set(i, {
        chunk,
        at: at >= 0 || exact ? at : (anchor ?? evidence.at),
        exact,
        score: score + (exact ? 1 : evidence.score * 0.08) + idMatches,
        matchedBy: exact ? ['literal'] : [by],
      })
    }
    rows.forEach((row, n) => add(Number(row.rowid) - 1, 1 / (10 + n), 'fts'))
    // FTS tokenization can discard punctuation or split a dotted identifier.
    if (!rows.length || rows.length === 120 || /[_./:-]/.test(query))
      this.chunks.forEach((c, i) => {
        if (!candidates.has(i) && c.doc.markdown.slice(c.start, c.end).toLowerCase().includes(needle))
          add(i, 0, 'literal')
      })
    const literal = Array.from(candidates.values()).some((c) => c.exact)
    if (identifier && !literal) {
      for (const [key, { chunk }] of candidates) {
        const metadata = [chunk.path, chunk.doc.title, ...chunk.doc.keywords, chunk.doc.summary].join(' ').toLowerCase()
        if (literalAt(metadata) < 0) candidates.delete(key)
      }
    }
    if (identifier && useVectors && mode !== 'auto') degradedReason = 'identifier_exact'
    const adaptive = mode === 'auto' || mode === 'deep'
    const parts = adaptive && !identifier && !literal ? facets(needle) : []
    const byScore = (a: Candidate, b: Candidate) =>
      b.score - a.score || a.chunk.path.localeCompare(b.chunk.path) || a.chunk.start - b.chunk.start
    const more =
      mode === 'deep' && !identifier && !literal
        ? variants(needle, parts, [...candidates.values()].sort(byScore), terms)
        : []
    for (const term of more) {
      const subset = this.db
        .prepare('SELECT rowid FROM terms WHERE terms MATCH ? ORDER BY bm25(terms,5,3,1),rowid LIMIT 32')
        .all(phrase(term))
      subset.forEach((row, n) => add(Number(row.rowid) - 1, 0.6 / (10 + n), 'expansion'))
    }
    if (useVectors && !identifier && (!literal || mode !== 'auto')) {
      try {
        if (this.size > 8192) throw Error('budget')
        if (!model) throw Error()
        const queries = [query, ...more]
        const lists = model.rankMany(queries, this.key, () => this.texts(), progress)
        lists.forEach((semantic, j) => {
          if (!semantic.length) return
          const threshold = vectorFloor(semantic, queries[j], candidates.size > 0)
          semantic.slice(0, j ? 24 : 60).forEach(({ i, score }, rank) => {
            if (score >= threshold && score >= semantic[0].score - 0.22) {
              if (j && !candidates.has(i)) {
                const chunk = this.chunks[i]
                const body = chunk.doc.markdown.slice(chunk.start, chunk.end).toLowerCase()
                if (
                  !coverage(
                    terms,
                    body,
                    chunk.section.headingPath.join(' ').toLowerCase(),
                    chunk.doc.title.toLowerCase(),
                    '',
                  ).grounded
                )
                  return
              }
              add(i, j ? 0.35 / (10 + rank) : 0.4 / (10 + rank) + Math.max(0, score - threshold) * 0.32, 'vector')
            }
          })
        })
        modeUsed = 'hybrid'
      } catch {
        degradedReason = this.size > 8192 ? 'vector_budget' : 'model_unavailable'
      }
    }
    if (mode === 'deep' && !degradedReason) modeUsed = 'deep'
    const pool = [...candidates.values()].filter((c) => !literal || c.exact).sort(byScore)
    if (mode !== 'lexical' && !identifier) {
      rerank(pool.slice(0, 96), needle, terms, parts, this.graph.facts)
      pool.sort(byScore)
    }
    const ranked = parts.length ? diversify(pool, parts.length) : pool
    // One excerpt per document. Preserve alternate section locators without
    // spending the result/character budget on overlapping chunks.
    const documents = new Map<string, Map<string, (typeof ranked)[number]>>()
    for (const candidate of ranked) {
      const { doc, section } = candidate.chunk
      const sections = documents.get(doc.id) ?? new Map<string, typeof candidate>()
      if (!sections.has(section.sectionId)) sections.set(section.sectionId, candidate)
      documents.set(doc.id, sections)
    }
    // Swap only paired sources with comparable evidence. A match unique
    // to a supplement must stay visible even on a primary-first request.
    const ordered = [...documents.keys()]
    const hidden = new Set<string>()
    const compareSources =
      /冲突|不同|分歧|对比|差异|补充|附录|例外|历史|以前|曾经|旧版|废弃|已弃用|conflict|compare|disagree|supplement|appendix|addendum|historical|history|deprecated|previous|exception/i.test(
        query,
      )
    if (!identifier && !ids.length && !compareSources) {
      const positions = new Map(ordered.map((id, i) => [id, i]))
      for (const [id, { primaryId }] of this.roles) {
        if (!primaryId) continue
        const a = positions.get(primaryId),
          b = positions.get(id)
        if (a === undefined || b === undefined) continue
        const main = documents.get(primaryId)!.values().next().value!
        const extra = documents.get(id)!.values().next().value!
        if (main.obsolete || main.score < extra.score * 0.55 || main.matchedBy.every((m) => m === 'vector')) continue
        if (a > b) {
          ordered[b] = primaryId
          ordered[a] = id
          positions.set(primaryId, b)
          positions.set(id, a)
        }
        if (preferPrimary && !includeRelated) hidden.add(id)
      }
    }
    const groups = ordered.filter((id) => !hidden.has(id)).map((id) => documents.get(id)!)
    const primary = groups.map((s) => s.values().next().value!)
    const count = adaptive ? adaptiveLimit(primary, parts.length, limit) : limit
    const hits = []
    let trimmed = false
    let remaining = maxChars
    for (const sections of groups) {
      const [best, ...others] = sections.values()
      const { chunk, at, matchedBy } = best
      const { doc, path, section, start, end, line } = chunk
      if (hits.length >= count || remaining < 2) break
      const slots = Math.min(count, groups.length) - hits.length
      const cap = identifier ? 160 : parts.length || best.contested ? 320 : best.exact ? 220 : 400
      const length = adaptive
        ? Math.min(remaining, cap, Math.max(2, Math.floor(remaining / slots)))
        : Math.min(remaining, 800)
      const position = Math.min(end, start + Math.max(at, 0))
      const matchLine = line + lineCount(doc.markdown.slice(start, position))
      const bodyStart = section.body < end ? Math.max(start, section.body) : start
      const lineStart = doc.markdown.lastIndexOf('\n', position - 1) + 1
      const from = boundary(doc.markdown, Math.max(bodyStart, lineStart, position - Math.floor(length / 4)))
      const to = boundary(doc.markdown, Math.min(end, from + length))
      // Keep a complete structured assertion on its own when it already
      // covers the match. Do not spend context on unrelated following prose.
      const newline = doc.markdown.indexOf('\n', from)
      const isolated =
        adaptive &&
        !best.multipleFacts &&
        newline >= position &&
        newline < to &&
        /^[-*] +\[[^\]]+\]/.test(doc.markdown.slice(from, newline))
      const stop = isolated ? newline : to
      const excerpt = doc.markdown.slice(from, stop)
      const alternatives = adaptive
        ? others.filter((c) => c.exact || (!c.obsolete && c.score >= best.score * 0.62))
        : others
      trimmed ||= alternatives.length < others.length
      const first = line + lineCount(doc.markdown.slice(start, from))
      const last = first + lineCount(excerpt.replace(/\n$/, ''))
      const facts = this.graph.facts
        .filter((f) => f.documentId === doc.id && f.line >= first && f.line <= last)
        .slice(0, 8)
        .map(({ text, path, documentId, revision, ...fields }) => fields)
      hits.push({
        documentId: doc.id,
        sourceRole: this.roles.get(doc.id)?.role,
        revision: doc.revision,
        sectionId: section.sectionId,
        headingPath: section.headingPath,
        path,
        matchLine,
        otherSections: alternatives.slice(0, 3).map(({ chunk: c }) => ({
          sectionId: c.section.sectionId,
          line: c.section.line,
        })),
        lines: [first, last],
        facts,
        excerpt,
        matchedBy,
        updatedAt: doc.updatedAt,
        truncated: from > section.start || stop < section.end,
      })
      remaining -= excerpt.length
    }
    // Only reorder already selected, unambiguous topic matches. Ranking and
    // excerpt budgets stay independent of the user's enumeration order.
    if (preferPrimary && parts.length > 1 && hits.length === parts.length && !compareSources) {
      const order = hits.map((hit) => {
        const first = documents.get(hit.documentId)!.values().next().value!
        return parts.indexOf(first.chunk.doc.title.trim().toLowerCase())
      })
      if (!order.includes(-1) && new Set(order).size === parts.length) {
        const selected = hits.slice()
        order.forEach((position, i) => (hits[position] = selected[i]))
      }
    }
    const related = []
    let truncated =
      trimmed || rows.length === 120 || hits.length < documents.size || [...documents.values()].some((s) => s.size > 4)
    if (includeRelated) {
      const direct = new Set(hits.map((h) => h.documentId))
      const visited = new Set(direct)
      for (const edge of this.graph.links) {
        if (!edge.to) continue
        const forward = direct.has(edge.from.documentId)
        if (!forward && !direct.has(edge.to.documentId)) continue
        const other = forward ? edge.to : edge.from
        if (visited.has(other.documentId)) continue
        if (related.length >= 3 || remaining < 2 || hits.length + related.length >= limit) {
          truncated = true
          break
        }
        const c = this.chunks.find(
          (v) =>
            v.doc.id === other.documentId &&
            (forward ||
              (v.line <= other.line &&
                v.line + lineCount(v.doc.markdown.slice(v.start, v.end).replace(/\n$/, '')) >= other.line)),
        )
        if (!c) continue
        const start = forward
          ? c.start
          : c.start +
            c.doc.markdown
              .slice(c.start, c.end)
              .split('\n')
              .slice(0, other.line - c.line)
              .reduce((n, s) => n + s.length + 1, 0)
        const excerpt = c.doc.markdown.slice(
          start,
          boundary(c.doc.markdown, Math.min(c.end, start + Math.min(320, remaining))),
        )
        if (!excerpt) continue
        visited.add(other.documentId)
        related.push({
          ...other,
          sourceRole: this.roles.get(other.documentId)?.role,
          sectionId: c.section.sectionId,
          matchLine: other.line,
          headingPath: c.section.headingPath,
          excerpt,
          via: edge,
          matchedBy: ['link'],
        })
        remaining -= excerpt.length
      }
    }
    // A low scoring pair outside the returned window is not an omission
    // from any of the displayed topics.
    const omissions = (selected: { documentId: string }[]) => {
      const shown = new Set(selected.map((hit) => hit.documentId))
      return [...hidden].filter((id) => shown.has(this.roles.get(id)!.primaryId!)).length || undefined
    }
    const result = {
      omittedSupplements: omissions(hits),
      modeUsed,
      indexState: degradedReason && degradedReason !== 'identifier_exact' ? 'partial' : 'ready',
      degradedReason,
      truncated,
      hits,
      related,
      relationsEnabled: this.options.relations,
      graphTruncated: this.graph.truncated,
    }
    while (Buffer.byteLength(JSON.stringify(result)) > 96000) {
      if (related.length) related.pop()
      else {
        hits.pop()
        result.omittedSupplements = omissions(hits)
      }
      result.truncated = true
    }
    return result
  }
}
