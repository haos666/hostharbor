import { createHash } from 'node:crypto'
import type { KnowledgeDocument } from '../../shared/knowledge'
import { AppError } from '../../shared/errors'

export interface Section {
  sectionId: string
  headingPath: string[]
  level: number
  line: number
  start: number
  body: number
  end: number
  hasChildren: boolean
}

export function outline(d: KnowledgeDocument) {
  const text = d.markdown
  const sections: Section[] = []
  const stack: { level: number; name: string }[] = []
  let fence = '',
    front = false,
    safe = !/\r(?!\n)/.test(text)
  let pos = 0,
    line = 0,
    lastText = -1,
    preamble = 0,
    preambleLine = 1
  const add = (level: number, title: string, start: number, body: number, at: number) => {
    const prev = sections.at(-1)
    if (prev) {
      prev.end = start
      prev.hasChildren = prev.level > 0 && level > prev.level
    }
    while (stack.length && stack.at(-1)!.level >= level) stack.pop()
    if (level) stack.push({ level, name: title.slice(0, 160).replace(/[\uD800-\uDBFF]$/, '') })
    const sectionId = createHash('sha256')
      .update(JSON.stringify([d.id, d.revision, start, body]))
      .digest('hex')
    sections.push({
      sectionId,
      headingPath: stack.map((v) => v.name),
      level,
      line: at,
      start,
      body,
      end: text.length,
      hasChildren: false,
    })
  }
  while (pos < text.length) {
    const start = pos,
      nl = text.indexOf('\n', pos)
    pos = nl < 0 ? text.length : nl + 1
    const value = text.slice(start, pos).replace(/\r?\n$/, '')
    line++
    if (line === 1 && value === '---') front = true
    if (front) {
      if (line > 1 && /^(---|\.\.\.)\s*$/.test(value)) {
        front = false
        preamble = pos
        preambleLine = line + 1
      }
      continue
    }
    if (fence) {
      const close = /^ {0,3}(`+|~+)\s*$/.exec(value)?.[1]
      if (close && close[0] === fence[0] && close.length >= fence.length) fence = ''
      continue
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(value)?.[1]
    if (marker) {
      fence = marker
      lastText = -1
      continue
    }
    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|$)/.exec(value)
    const setext = lastText >= 0 && /^ {0,3}(=+|-+)[ \t]*$/.exec(value)
    if (atx || setext) {
      const headingStart = atx ? start : lastText
      if (!sections.length && headingStart > preamble) add(0, '', preamble, preamble, preambleLine)
      if (atx)
        add(
          atx[1].length,
          (atx[2] ?? '')
            .trim()
            .slice(0, 162)
            .replace(/[ \t]+#+$/, ''),
          start,
          pos,
          line,
        )
      else add(setext && setext[1][0] === '=' ? 1 : 2, text.slice(lastText, start).trim(), lastText, pos, line - 1)
      lastText = -1
    } else {
      lastText = value.trim() && !/^(?: {4}|\t| {0,3}(?:>|[-+*]\s|\d+[.)]\s))/.test(value) ? start : -1
    }
  }
  if (!sections.length) add(0, '', preamble, preamble, preambleLine)
  safe = safe && !front && !fence
  return { sections, safe }
}

export function patchSection(
  d: KnowledgeDocument,
  sectionId: string,
  operation: 'append_body' | 'replace_body',
  content: string,
) {
  const { sections, safe } = outline(d)
  const target = sections.find((s) => s.sectionId === sectionId)
  if (!safe || !target || d.kind !== 'document') throw new AppError('KNOWLEDGE_CONFLICT')
  const old = d.markdown.slice(target.body, target.end)
  const eol = d.markdown.includes('\r\n') ? '\r\n' : '\n'
  let body = content.replace(/\r?\n/g, eol)
  if (operation === 'append_body') body = old + (old && !old.endsWith('\n') ? eol : '') + body
  if (body && !body.endsWith('\n') && target.end < d.markdown.length) body += eol
  if (body === old || (target.level && target.body > 0 && d.markdown[target.body - 1] !== '\n'))
    throw new AppError('KNOWLEDGE_CONFLICT')
  const markdown = d.markdown.slice(0, target.body) + body + d.markdown.slice(target.end)
  if (Buffer.byteLength(markdown) > 131072) throw new AppError('KNOWLEDGE_LIMIT')
  const next = outline({ ...d, revision: d.revision + 1, markdown })
  const delta = body.length - old.length
  if (
    !next.safe ||
    next.sections.length !== sections.length ||
    sections.some((s, n) => {
      const updated = next.sections[n]
      const shift = s.start > target.start ? delta : 0
      return (
        updated.start !== s.start + shift ||
        updated.body !== s.body + shift ||
        s.level !== updated.level ||
        d.markdown.slice(s.start, s.body) !== markdown.slice(updated.start, updated.body)
      )
    })
  )
    throw new AppError('KNOWLEDGE_CONFLICT')
  const beforeLines = old.split('\n'),
    afterLines = body.split('\n')
  let offset = 0
  while (offset < beforeLines.length && beforeLines[offset] === afterLines[offset]) offset++
  return {
    markdown,
    updatedSectionId: next.sections[sections.indexOf(target)].sectionId,
    headingPath: target.headingPath,
    line: d.markdown.slice(0, target.body).split('\n').length + offset,
  }
}
