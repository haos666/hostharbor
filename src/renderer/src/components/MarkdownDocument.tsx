import type { ReactNode } from 'react'
// Text-only Markdown subset. Do not resolve links, embeds, HTML or terminal escapes.
export function MarkdownDocument({ text, focusLine }: { text: string; focusLine?: number }) {
  const blocks: ReactNode[] = []
  let code: string[] | null = null,
    fence = '',
    opened = 0
  const lines = text.split(/\r?\n/)
  let highlighted = false
  const highlight = (end: number) => {
    if (!focusLine || highlighted || end + 1 < focusLine) return undefined
    highlighted = true
    return 'knowledge-hit'
  }
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index],
      marker = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (code !== null) {
      if (
        marker &&
        marker[1][0] === fence[0] &&
        marker[1].length >= fence.length &&
        !line.slice(marker[0].length).trim()
      ) {
        blocks.push(
          <pre key={opened} className={highlight(index)}>
            <code>{code.join('\n')}</code>
          </pre>,
        )
        code = null
      } else code.push(line)
      continue
    }
    if (marker) {
      code = []
      fence = marker[1]
      opened = index
      continue
    }
    if (!line.trim()) continue
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+)$/)
    const active = highlight(index)
    if (heading) {
      blocks.push(
        heading[1].length === 1 ? (
          <h3 className={active} key={index}>
            {heading[2]}
          </h3>
        ) : (
          <h4 className={active} key={index}>
            {heading[2]}
          </h4>
        ),
      )
      continue
    }
    if (/^\s*[-*]\s+/.test(line)) {
      blocks.push(
        <p key={index} className={'inspection-markdown-bullet ' + (active ?? '')}>
          • {line.replace(/^\s*[-*]\s+/, '')}
        </p>,
      )
      continue
    }
    blocks.push(
      <p key={index} className={active}>
        {line}
      </p>,
    )
  }
  if (code !== null)
    blocks.push(
      <pre key={opened} className={highlight(lines.length - 1)}>
        <code>{code.join('\n')}</code>
      </pre>,
    )
  return <div className="inspection-markdown">{blocks}</div>
}
