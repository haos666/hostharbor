import type { Operation, HistoryPage, OperationState } from './contracts'
import type { KnowledgeRequest } from './knowledge'
import type { AssetWriteRequest } from './assets'

// Reserved identities shared by the terminal audit producer and desktop filters.
export const terminalGroup = '66cf54b5-025c-4f7f-96e6-95393b80b433'
export const localTarget = '00000000-0000-4000-8000-000000000000'
export const activityTypes = ['command', 'file', 'terminal', 'knowledge', 'asset'] as const
export type ActivityType = (typeof activityTypes)[number]
export type Activity =
  | { kind: 'command' | 'file' | 'terminal'; item: Operation }
  | { kind: 'knowledge'; item: KnowledgeRequest }
  | { kind: 'asset'; item: AssetWriteRequest }
export interface ActivityQuery {
  stateGroup: 'active' | 'terminal'
  kind?: ActivityType
  state?: OperationState | 'invalidated' | 'in_progress'
  serverId?: string
  profileId?: string
  since?: number
  until?: number
  search?: string
  offset: number
  pageSize: 20 | 50 | 100
}
export interface ActivityPage {
  rows: Activity[]
  options: NonNullable<HistoryPage['options']>
  total: number
  counts: { all: number; pending: number; ongoing: number }
}
