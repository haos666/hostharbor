import { it, expect } from 'vitest'
import { activityPage } from '../src/core/operations/activity'
import type { Activity, ActivityQuery } from '../src/shared/activity'
import type { Operation } from '../src/shared/contracts'

it('orders pending requests before newer sessions and paginates across kinds and equal timestamps', () => {
  const rows: Activity[] = Array.from({ length: 105 }, (_, i) => {
    const item = {
      id: String(i),
      createdAt: Math.floor(i / 2),
      expiresAt: 500,
      profileId: 'fixture',
      profileName: 'Fixture',
      state: 'awaiting_approval' as const,
      name: 'Fixture',
      reason: 'Update',
    }
    return i % 2 ? { kind: 'asset', item } : { kind: 'knowledge', item: { ...item, moduleId: 'module' } }
  })
  rows.push({
    kind: 'terminal',
    item: { id: 'active', state: 'running', createdAt: 200, profileId: 'fixture' } as Operation,
  })
  const page = (offset: number, opts: Partial<ActivityQuery> = {}) =>
    activityPage(
      rows,
      {
        offset,
        pageSize: 20,
        stateGroup: 'active',
        ...opts,
      },
      { servers: [], profiles: [] },
    )
  const ids = [0, 20, 40, 60, 80, 100].flatMap((offset) => page(offset).rows.map((r) => r.item.id))
  expect(ids[0]).toBe('104')
  expect(ids.at(-1)).toBe('active')
  expect(new Set(ids).size).toBe(106)
  expect(page(0, { state: 'in_progress' }).counts).toEqual({ all: 106, pending: 105, ongoing: 1 })
  expect(page(0, { since: 52, until: 52 }).total).toBe(1)
  expect(page(100, { state: 'awaiting_approval' }).rows.length).toBe(5)
})
