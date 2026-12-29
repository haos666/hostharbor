import type { KnowledgeDocument } from '../../shared/knowledge'
export type Source = { doc: KnowledgeDocument; path: string }
export type Ref = { documentId: string; revision: number; path: string; line: number }
export type Link = { from: Ref; label: string; target: string; anchor?: string; ambiguous?: boolean; to?: Ref }
export type Fact = Ref & {
  category: string
  text: string
  deprecated: boolean
  conflict: boolean
  scope?: string
  version?: string
  verified?: string
  source?: string
}
export type Graph = { links: Link[]; facts: Fact[]; truncated: boolean }
export type Retired = [string, string][]
const norm = (s: string) => s.trim().normalize('NFC').toLowerCase()
export function names(title: string, filename: string, path: string) {
  return [...new Set([title, filename, path, path.replace(/\.md$/i, ''), filename.replace(/\.md$/i, '')].map(norm))]
}
export function relations(sources: Source[], retired: Retired = [], markdownLinks = false): Graph {
  const targets = new Map<string, Ref | null>()
  const links: Link[] = [],
    facts: Fact[] = []
  const keys = new Map<string, Fact[]>()
  let truncated = false
  for (const { doc, path } of sources) {
    const ref = { documentId: doc.id, revision: doc.revision, path, line: 1 }
    for (const key of names(doc.title, doc.filename, path)) targets.set(key, targets.has(key) ? null : ref)
  }
  for (const [key, id] of retired) if (targets.get(key)?.documentId !== id) targets.set(key, null)
  for (const { doc, path } of sources) {
    let fence = '',
      front = false,
      inline = 0
    for (const [n, raw] of doc.markdown.split(/\r?\n/).entries()) {
      if (n === 0 && raw === '---') {
        front = true
        continue
      }
      if (front) {
        if (/^(---|\.\.\.)$/.test(raw)) front = false
        continue
      }
      const mark = raw.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
      if (fence) {
        if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = ''
        continue
      }
      if (mark) {
        fence = mark[1]
        continue
      }
      if (/^(?: {4}|\t)/.test(raw)) continue
      if (/^\s*[-*+]\s+\[[xX \-✓]\](?:\s|$)/.test(raw)) continue
      if (!raw.trim()) {
        inline = 0
        continue
      }
      let line = ''
      for (const part of raw.split(/(`+)/)) {
        if (part.startsWith('`')) {
          if (!inline) inline = part.length
          else if (inline === part.length) inline = 0
          line += ' '
        } else if (!inline) line += part
      }
      line = line.replace(/(?:https?:\/\/|www\.)\S+/gi, ' ').replace(/\\\[/g, ' ')
      const from = { documentId: doc.id, revision: doc.revision, path, line: n + 1 }
      const fact = line.match(/^\s*[-*] +\[([^\][\r\n]{1,40})\]\s+(.+)/)
      if (fact && !/^(?:\s*|x|-|✓)$/i.test(fact[1])) {
        if (facts.length >= 1024) {
          truncated = true
          continue
        }
        const text = raw.trim().slice(0, 500)
        const item: Fact = {
          ...from,
          category: fact[1],
          text,
          deprecated: /\[(?:废弃|已废弃|deprecated)\]|(?:状态|status)[:=：]\s*(?:已?废弃|deprecated)/i.test(line),
          conflict: false,
          scope: line
            .match(/(?:范围|scope)[:=：]\s*([^;；]+)/i)?.[1]
            ?.trim()
            .slice(0, 80),
          version: line.match(/(?:版本|version)[:=：]\s*([^\s;；,，]+)/i)?.[1]?.slice(0, 60),
          verified: line.match(/(?:验证日期|verified)[:=：]\s*(\d{4}-\d\d-\d\d)/i)?.[1],
          source: line.match(/(?:来源|source)[:=：]\s*([^\s;；,，]+)/i)?.[1]?.slice(0, 120),
        }
        facts.push(item)
        const key = fact[2].match(/^([^=：:]{1,64})[=：:]/)?.[1]
        if (key && !item.deprecated) {
          const id = norm(JSON.stringify([fact[1].trim(), key.trim(), item.scope ?? '']))
          const group = keys.get(id) ?? []
          group.push(item)
          keys.set(id, group)
        }
      }
      if (markdownLinks)
        for (const match of line.matchAll(/(?<!!)\[[^\]\n]{0,240}\]\(([^()\s]{1,500})\)/g)) {
          let rawLink: string
          try {
            rawLink = decodeURIComponent(match[1])
          } catch {
            continue
          }
          const [name, anchor] = rawLink.split('#')
          if ((name && !/\.md$/i.test(name)) || /^\/|[:\\?]/.test(name)) continue
          const parts = path.split('/').slice(0, -1)
          let outside = false
          for (const part of name.split('/')) {
            if (part === '..') {
              if (!parts.pop()) outside = true
            } else if (part && part !== '.') parts.push(part)
          }
          const target = name ? parts.join('/') : path
          if (outside || !target) continue
          if (links.length >= 2048) {
            truncated = true
            break
          }
          const to = targets.get(norm(target))
          links.push({
            from,
            label: '',
            target,
            anchor,
            ...(to === null ? { ambiguous: true } : {}),
            ...(to ? { to } : {}),
          })
        }
      for (const match of line.matchAll(/\[\[([^\[\]\n]{1,500})\]\]/g)) {
        const target = match[1].split(/[|#]/)[0].trim()
        if (!target || /^[a-z][a-z0-9+.-]*:|^\/|(^|\/)\.\.(\/|$)/i.test(target)) continue
        if (links.length >= 2048) {
          truncated = true
          break
        }
        const label = line.slice(0, match.index).match(/([\p{L}\p{N}_-]{1,32})\s*[:：]?\s*$/u)?.[1] ?? ''
        const to = targets.get(norm(target))
        const anchor = match[1].split('|')[0].split('#')[1]?.trim()
        links.push({
          from,
          label,
          target,
          ...(anchor ? { anchor } : {}),
          ...(to === null ? { ambiguous: true } : {}),
          ...(to ? { to } : {}),
        })
      }
    }
  }
  for (const group of keys.values()) {
    if (
      new Set(
        group.map((f) =>
          f.text
            .split(/[;；]/)[0]
            .replace(/^[-*]\s+\[[^\]]+\]\s+[^=：:]+[=：:]\s*/, '')
            .trim(),
        ),
      ).size > 1
    )
      for (const f of group) f.conflict = true
  }
  return { links, facts, truncated }
}
