import { z } from 'zod'
import { activityTypes, type Activity, type ActivityPage, type ActivityQuery } from '../../shared/activity'
import { isTerminalOperation } from '../../shared/operation-states'
import { idSchema, parse } from '../validation'

const schema = z
  .object({
    stateGroup: z.enum(['active', 'terminal']),
    kind: z.enum(activityTypes).optional(),
    state: z
      .enum([
        'awaiting_approval',
        'queued',
        'connecting',
        'dispatching',
        'running',
        'in_progress',
        'succeeded',
        'failed',
        'denied',
        'interrupted',
        'unknown',
        'expired',
        'invalidated',
      ])
      .optional(),
    serverId: idSchema.optional(),
    profileId: idSchema.optional(),
    since: z.number().int().nonnegative().optional(),
    until: z.number().int().nonnegative().optional(),
    search: z.string().max(200).optional(),
    offset: z.number().int().min(0).max(1000000),
    pageSize: z.union([z.literal(20), z.literal(50), z.literal(100)]),
  })
  .strict()
  .refine((q) => q.since === undefined || q.until === undefined || q.since <= q.until)

export function activityQuery(raw: unknown): ActivityQuery {
  return parse(schema, raw)
}

function searchable(row: Activity) {
  if (row.kind === 'knowledge') {
    const r = row.item
    return [r.moduleName, r.path, r.name, r.reason]
  }
  if (row.kind === 'asset') return [row.item.name, row.item.reason]
  return [
    row.item.serverName,
    row.item.input.command,
    row.item.snapshot === 'desktop-local' ? '本机 本地终端 Local terminal' : row.item.desktopTerminal ? '桌面 SSH' : '',
  ]
}

export function activityPage(rows: Activity[], q: ActivityQuery, options: ActivityPage['options']): ActivityPage {
  const profiles = new Map(options.profiles.map((p) => [p.id, p]))
  const term = q.search?.trim().toLowerCase()
  const counts = { all: 0, pending: 0, ongoing: 0 }
  const matches = rows.filter((row) => {
    const r = row.item
    const state = r.state === 'rejected' ? 'denied' : r.state
    const finished = state === 'invalidated' || isTerminalOperation(state)
    if (finished !== (q.stateGroup === 'terminal')) return false
    if (!profiles.has(r.profileId)) profiles.set(r.profileId, { id: r.profileId, name: r.profileName })
    if (
      (q.kind && q.kind !== row.kind) ||
      (q.serverId && (!('serverId' in r) || r.serverId !== q.serverId)) ||
      (q.profileId && r.profileId !== q.profileId) ||
      (q.since !== undefined && r.createdAt < q.since) ||
      (q.until !== undefined && r.createdAt > q.until) ||
      (term && ![r.profileName, ...searchable(row)].join(' ').toLowerCase().includes(term))
    )
      return false
    counts.all++
    if (state === 'awaiting_approval') counts.pending++
    else if (!finished) counts.ongoing++
    return q.state === 'in_progress' ? !finished && state !== 'awaiting_approval' : !q.state || q.state === state
  })
  matches.sort(
    (a, b) =>
      Number(b.item.state === 'awaiting_approval') - Number(a.item.state === 'awaiting_approval') ||
      b.item.createdAt - a.item.createdAt ||
      b.item.id.localeCompare(a.item.id) ||
      a.kind.localeCompare(b.kind),
  )
  return {
    rows: matches.slice(q.offset, q.offset + q.pageSize),
    total: matches.length,
    counts,
    options: { servers: options.servers, profiles: [...profiles.values()] },
  }
}
