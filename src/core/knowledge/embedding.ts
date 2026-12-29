import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
type Vector = { language: string; data: Float32Array }
export function decodeVector(raw: string | null): Vector | null {
  if (raw === null) return null
  const bytes = Buffer.from(raw.slice(3), 'base64')
  if (!/^(zh|en):/.test(raw) || !bytes.length || bytes.length % 4 || bytes.length > 8192) throw Error('invalid-vector')
  const data = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  const norm = data.reduce((sum, x) => sum + x * x, 0)
  if (!Number.isFinite(norm) || Math.abs(norm - 1) > 0.005) throw Error('invalid-norm')
  return { language: raw.slice(0, 2), data }
}
export function similarity(a: Vector | null, b: Vector | null) {
  if (!a || !b || a.language !== b.language || a.data.length !== b.data.length) return -1
  let dot = 0
  for (let i = 0; i < a.data.length; i++) dot += a.data[i] * b.data[i]
  return dot
}
export function encode(path: string, texts: string[]) {
  const result = spawnSync(path, [], {
    input: JSON.stringify({ model: 'word', texts }),
    timeout: 6000,
    killSignal: 'SIGKILL',
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    env: { LANG: 'en_US.UTF-8' },
  })
  if (result.status !== 0) throw Error('model-unavailable')
  const { fingerprint, vectors } = JSON.parse(result.stdout)
  if (typeof fingerprint !== 'string' || !Array.isArray(vectors) || vectors.length !== texts.length)
    throw Error('invalid-batch')
  return { fingerprint, vectors: vectors.map(decodeVector) as (Vector | null)[] }
}
export class Embeddings {
  private cache = new Map<string, Vector | null>()
  private indexedKey = ''
  private digests: string[] = []
  fingerprint = ''
  constructor(
    private path: string,
    private encodeBatch = encode,
  ) {}
  sizeFor(indexKey: string) {
    if (this.indexedKey !== indexKey) return 0
    let n = 0
    for (const value of this.cache.values()) if (value) n++
    return n
  }
  rank(query: string, indexKey: string, texts: () => string[], progress: (n: number) => void) {
    return this.rankMany([query], indexKey, texts, progress)[0]
  }
  rankMany(queries: string[], indexKey: string, texts: () => string[], progress: (n: number) => void) {
    const now = Date.now()
    const batch = this.encodeBatch(this.path, queries)
    if (!batch.vectors[0]) throw Error('query-unavailable')
    if (this.fingerprint !== batch.fingerprint) {
      this.cache.clear()
      this.indexedKey = ''
    }
    this.fingerprint = batch.fingerprint
    if (this.indexedKey !== indexKey) this.update(indexKey, texts(), now, progress)
    return batch.vectors.map((q) =>
      !q
        ? []
        : this.digests
            .map((k, i) => ({ i, score: similarity(q, this.cache.get(k) ?? null) }))
            .sort((a, b) => b.score - a.score || a.i - b.i),
    )
  }
  private update(indexKey: string, texts: string[], now: number, progress: (n: number) => void) {
    if (texts.length > 8192) throw Error('vector-budget')
    const keys = texts.map((text) => createHash('sha256').update(text).digest('hex'))
    const missing = new Map<string, string>()
    keys.forEach((key, i) => {
      if (!this.cache.has(key)) missing.set(key, texts[i])
    })
    const entries = [...missing]
    const next = new Map<string, Vector | null>()
    for (const key of keys) if (this.cache.has(key)) next.set(key, this.cache.get(key)!)
    for (let i = 0; i < entries.length; i += 128) {
      if (Date.now() - now > 12000) throw Error('model-timeout')
      const rows = entries.slice(i, i + 128)
      const response = this.encodeBatch(
        this.path,
        rows.map((r) => r[1]),
      )
      if (response.fingerprint !== this.fingerprint) throw Error('model-changed')
      response.vectors.forEach((v, j) => next.set(rows[j][0], v))
      progress(next.size)
    }
    // Only publish the mapping after every batch matches the same model.
    this.cache = next
    this.digests = keys
    this.indexedKey = indexKey
  }
}
