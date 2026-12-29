import type { KnowledgeSummary } from '../../shared/knowledge'

type Role = 'primary' | 'supplement'
type SourceInfo = { role: Role; primaryId?: string }
const norm = (value: string) => value.normalize('NFC').trim().toLowerCase()

// Keywords are explicit. Otherwise infer only from an unambiguous same-folder
// title pair. Standalone notes, filenames and prose are not authority signals.
export function sourceRoles(docs: KnowledgeSummary[]) {
  const roles = new Map<string, SourceInfo>()
  const titles = new Map<string, string | null>()
  const key = (doc: KnowledgeSummary, title: string) => JSON.stringify([doc.parentId, title])
  for (const d of docs) {
    if (d.kind !== 'document') continue
    const tags = d.keywords.map(norm)
    const main = tags.includes('role:primary'),
      extra = tags.includes('role:supplement')
    if (main && extra) {
      titles.set(key(d, norm(d.title)), null)
      continue
    }
    if (main || extra) roles.set(d.id, { role: main ? 'primary' : 'supplement' })
    const k = key(d, norm(d.title))
    titles.set(k, titles.has(k) ? null : d.id)
  }
  const pairs = new Map<string, string>()
  for (const d of docs) {
    const title = norm(d.title)
    if (d.kind !== 'document' || titles.get(key(d, title)) !== d.id || roles.get(d.id)?.role === 'primary') continue
    const base = title
      .replace(
        /(?:[\s·:：/—_-]*(?:补充说明|补充资料|补充记录|补充|附录)|[\s:—_-]+(?:supplement|addendum|appendix))$/u,
        '',
      )
      .trim()
    if (base.length < 2 || base === title) continue
    const primaryId = titles.get(key(d, base))
    if (primaryId && roles.get(primaryId)?.role !== 'supplement') pairs.set(d.id, primaryId)
  }
  for (const [id, primaryId] of pairs) {
    if (pairs.has(primaryId)) continue
    roles.set(primaryId, { role: 'primary' })
    roles.set(id, { role: 'supplement', primaryId })
  }
  return roles
}
