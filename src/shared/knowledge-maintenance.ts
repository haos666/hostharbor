import { z } from 'zod'
import { knowledgeItemLimit } from './knowledge-limits'
const id = z.string().uuid()
const rev = z.number().int().positive()
const token = z.string().regex(/^[a-f0-9]{64}$/)
const oid = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)
const label = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[^\x00-\x1f\x7f]+$/)
const branch = label.refine((v) => !v.includes('..') && !v.startsWith('-') && !v.startsWith('/') && !v.includes('://'))
const safePath = z
  .string()
  .min(1)
  .max(420)
  .refine((v) => !/[\\:\x00-\x1f\x7f]/.test(v) && !v.split('/').some((s) => ['', '.', '..', '.git'].includes(s)))
const file = safePath.refine((v) => !v.includes('*'))
const pattern = safePath.refine(
  (v) =>
    !v.includes('*') ||
    (v.endsWith('/**') && !v.slice(0, -3).includes('*')) ||
    (v
      .split('/')
      .slice(0, -1)
      .every((s) => !s.includes('*')) &&
      v.split('*').length === 2),
)
export const bindingSchema = z
  .object({
    documentId: id,
    paths: z.array(pattern).max(40),
    dependsOn: z.array(id).max(32).default([]),
    headingPath: z.array(label).max(6).optional(),
    trackHead: z.boolean().default(false),
    reviewDays: z.number().int().min(1).max(3650).optional(),
  })
  .strict()
export const portableRules = z
  .object({ moduleId: id, bindings: z.array(bindingSchema).max(200), mainBranch: branch.optional() })
  .strict()
export const healthSchema = z
  .object({
    moduleId: id,
    scope: z.enum(['all', 'links', 'quality', 'freshness']).default('all'),
    severity: z.enum(['error', 'warning', 'info']).optional(),
    compact: z.boolean().default(true),
    offset: z.number().int().min(0).max(10000).default(0),
    pageSize: z.number().int().min(1).max(60).default(20),
    snapshot: token.optional(),
  })
  .strict()
export const stateSchema = z
  .object({
    moduleId: id,
    branch: branch.optional(),
    details: z.boolean().default(false),
    offset: z.number().int().min(0).max(knowledgeItemLimit).default(0),
  })
  .strict()
export const changeSchema = z
  .object({
    status: z.enum(['A', 'M', 'D', 'R', 'T', '?']),
    path: file,
    oldPath: file.optional(),
    worktree: z.boolean().optional(),
    fingerprint: token.optional(),
  })
  .strict()
  .refine((c) => (c.status === 'R') === !!c.oldPath)
export const analyzeSchema = z
  .object({
    moduleId: id,
    branch,
    repository: z.string().max(300),
    baseCommit: oid.optional(),
    headCommit: oid.optional(),
    mode: z.enum(['incremental', 'full', 'files']),
    changes: z.array(changeSchema).max(200),
    batchId: id.optional(),
    pagePlanId: id.optional(),
    offset: z.number().int().min(0).max(5000).default(0),
    more: z.boolean().default(false),
  })
  .strict()
export const reviewSchema = z
  .object({
    moduleId: id,
    expectedVersion: z.number().int().min(0),
    snapshot: token,
    branch: branch.optional(),
    planId: id.optional(),
    mainBranch: branch.optional(),
    bindings: z.array(bindingSchema).max(200).optional(),
    reviews: z
      .array(
        z
          .object({
            documentId: id,
            revision: rev,
            result: z.enum(['verified', 'updated', 'deferred']),
            readReceipt: id.optional(),
          })
          .strict(),
      )
      .max(200)
      .optional(),
    acknowledgeUnmapped: z.boolean().optional(),
    ignore: z.array(token).max(100).optional(),
    reason: z.string().trim().min(1).max(200),
    requestKey: z.string().min(1).max(100),
  })
  .strict()
export type Binding = z.infer<typeof bindingSchema>
export type ReviewInput = z.infer<typeof reviewSchema>
export type Change = z.infer<typeof changeSchema>
export type Analysis = z.infer<typeof analyzeSchema>
export interface Finding {
  id: string
  group: 'links' | 'quality' | 'freshness'
  severity: 'error' | 'warning' | 'info'
  code:
    | 'broken'
    | 'ambiguous'
    | 'anchor'
    | 'orphan'
    | 'empty'
    | 'folder'
    | 'metadata'
    | 'duplicate'
    | 'similar'
    | 'conflict'
    | 'due'
    | 'dependency'
    | 'heading'
    | 'invalidSource'
    | 'source'
  documentId: string
  revision: number
  path: string
  line: number
  target?: string
  relatedId?: string
  relatedLine?: number
}
export type HealthReport = {
  snapshot: string
  checked: number
  scannedAt: number
  truncated: boolean
  semantic: 'off' | 'available' | 'unavailable'
  ignored: number
  total: number
  nextOffset: number | null
  findings: Finding[]
  counts: Record<Finding['severity'], number>
}
export type Impact = {
  documentId: string
  revision: number
  path: string
  cause: 'source' | 'dependency' | 'head' | 'full' | 'document' | 'pending'
  examples: string[]
  headingPath?: string[]
  sectionId?: string
}
export type Verified = {
  revision: number
  at: number
  commit?: string
  worktree?: boolean
  fingerprint?: string
  dependencies: Record<string, number>
}
export type BranchState = {
  inventory?: string
  branch: string
  commit?: string
  target?: string
  at?: number
  verified: Record<string, Verified>
  pending: Impact[]
  unmapped: string[]
}
export type Maintenance = {
  version: number
  mainBranch?: string
  bindings: Binding[]
  branches: BranchState[]
  ignored: string[]
  history: { at: number; branch?: string; reason: string; checked: number; pending: number; commit?: string }[]
}
export type Summary = {
  at?: number
  pending: number
  health?: { at: number; count: number; partial: boolean; stale: boolean }
}
export type ReviewPreview = {
  input: ReviewInput
  summary: {
    previousMain?: string
    head?: string
    base?: string
    pending: number
    checked: number
    documents: { id: string; path: string }[]
    priorBindings: Binding[]
    dismissed?: Finding[]
    unmapped?: string[]
  }
}
export type StateView = {
  snapshot: string
  version: number
  mainBranch?: string
  branch?: string
  commit?: string
  target?: string
  pending: Impact[]
  pendingCount: number
  unmapped: string[]
  unmappedCount: number
  bindings?: (Binding & { path: string })[]
  history?: Maintenance['history']
  branches: string[]
  nextOffset: number | null
}
export const maintenanceTools = {
  check_module_health: {
    description:
      'Read-only module lint. Checks links, scoped facts, duplicates, dependencies and optional review dates. Not code verification. Follow nextOffset with snapshot. Truncated or unavailable checks are not clean. Inspect document lines before acting.',
    inputSchema: healthSchema,
  },
  get_maintenance_state: {
    description:
      'Read branch checkpoint, snapshot and outstanding work. details returns paged source bindings, verification and recent reviews. Branch names and Git evidence are agent-reported, never proof of repository identity.',
    inputSchema: stateSchema,
  },
  analyze_knowledge_changes: {
    description:
      'Read-only impact plan. Verify local project. Send module repository hint exactly (empty if unset), current branch, full commit IDs, relative Git name-status paths only. R needs oldPath. Mark staged, unstaged and untracked changes worktree=true so reversions are detected, optionally include SHA256 fingerprint of final file bytes. No source, diffs, secrets or credentials. Incremental only for verified ancestor base. Full for first/diverged/missing history, files for non-Git inventory. Use sequential more/batchId/offset pages. Once complete follow nextOffset with pagePlanId=planId, same header, changes=[] and no batchId. Read all pages before review.',
    inputSchema: analyzeSchema,
  },
  record_knowledge_review: {
    description:
      'Approval-bound metadata write. Use latest snapshot and expectedVersion. Upsert bindings per document (exact paths, folder/** or one filename *; optional headingPath, dependencies, trackHead, reviewDays). Analyze again after changing rules or text. Submit planId and branch with reviewed revisions. updated needs a fresh readReceipt (or matching sectionReceipt supplied as readReceipt). Deferred/unreviewed items stay open. Only acknowledgeUnmapped after checking ALL unmatched paths. Ignore only current health finding IDs with reason. Only succeeded persists.',
    inputSchema: reviewSchema,
  },
}
