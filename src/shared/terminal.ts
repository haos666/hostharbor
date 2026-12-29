import { z } from 'zod'
import type { ErrorCode } from './errors'

const id = z.string().uuid()
const size = { cols: z.number().int().min(2).max(1000), rows: z.number().int().min(1).max(500) }
export const terminalRequest = z.discriminatedUnion('action', [
  z.object({ action: z.literal('local'), id, ...size }).strict(),
  z.object({ action: z.literal('open'), id, serverId: id, revision: z.number().int().positive(), ...size }).strict(),
  z.object({ action: z.literal('resize'), id, ...size }).strict(),
  z.object({ action: z.literal('write'), id, data: z.string().min(1).max(65536), binary: z.boolean().optional() }).strict(),
  z.object({ action: z.literal('read'), id }).strict(),
  z.object({ action: z.literal('close'), id }).strict(),
])
export type TerminalRequest = z.infer<typeof terminalRequest>
export type TerminalFrame = { state: 'connecting' | 'connected' | 'closed'; data?: Uint8Array; error?: ErrorCode; exitCode?: number }
