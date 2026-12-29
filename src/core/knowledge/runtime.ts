import { inspect, type HealthInput } from './health'
import { LexicalIndex } from './retrieval'
import { Embeddings } from './embedding'
import type { Source, Retired } from './relations'
import type { RecallQuery, RetrievalOptions } from '../../shared/knowledge'
export type Task = {
  scope: string
  key: string
  input: RecallQuery
  options: RetrievalOptions
  sources?: Source[]
  retired?: Retired
  graph?: boolean
  health?: HealthInput
}
export type Invalidation = { invalidate: string; drop: boolean }
export type Result = ReturnType<IndexRuntime['run']>
type Entry = { moduleId: string; index?: LexicalIndex; vectors?: Embeddings; bytes: number; chunks: number }
export class IndexRuntime {
  private entries = new Map<string, Entry>()
  constructor(private executable: string) {}

  invalidate(moduleId?: string, drop = true) {
    for (const [scope, entry] of this.entries) {
      if (moduleId && entry.moduleId !== moduleId) continue
      entry.index?.close()
      entry.index = undefined
      // For ordinary edits retain only the digest-keyed vectors until the next build.
      if (drop) this.entries.delete(scope)
    }
  }

  run(task: Task, progress: (n: number) => void) {
    const { scope, key, input, options, sources, retired } = task
    if (task.health && sources)
      return {
        health: inspect(sources, retired ?? [], task.health, options.model === 'off' ? undefined : this.executable),
        result: undefined,
        graph: undefined,
        chunks: 0,
        vectors: 0,
        fingerprint: '',
        cacheHit: false,
        retained: [...this.entries.keys()],
      }
    const previous = this.entries.get(scope)
    const hit = previous?.index?.key === key
    this.entries.delete(scope)
    let index = previous?.index
    const vectors = options.model === 'off' ? undefined : (previous?.vectors ?? new Embeddings(this.executable))
    let bytes = previous?.bytes ?? 0
    if (!hit) {
      index?.close()
      if (!sources) throw Error('missing generation')
      bytes = sources.reduce((n, s) => n + Buffer.byteLength(s.doc.markdown), 0)
      index = new LexicalIndex(key, sources, retired ?? [], options)
    }
    if (!index) throw Error('missing index')
    // Keep the most recently used peer only when both scopes fit one large module's budget.
    for (const [other, entry] of this.entries) {
      if (this.entries.size < 2 && bytes + entry.bytes <= 8 * 1024 * 1024 && index.size + entry.chunks <= 25000) break
      entry.index?.close()
      this.entries.delete(other)
    }
    this.entries.set(scope, { moduleId: input.moduleId, index, vectors, bytes, chunks: index.size })
    const result = task.graph ? undefined : index.search(input, vectors, progress)
    return {
      result,
      graph: task.graph ? index.graph : undefined,
      chunks: index.size,
      vectors: vectors?.sizeFor(key) ?? 0,
      fingerprint: vectors?.fingerprint ?? '',
      cacheHit: hit,
      retained: [...this.entries.keys()],
    }
  }
}
