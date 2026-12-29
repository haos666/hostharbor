import { Worker } from 'node:worker_threads'
import { AppError } from '../../shared/errors'
import { IndexRuntime, type Task, type Result, type Invalidation } from './runtime'

const cold = () => ({
  state: 'cold', moduleId: '', chunks: 0, vectors: 0, fingerprint: '', durationMs: 0,
  hits: 0, modeUsed: '', degradedReason: '', cacheHit: false,
})
type Job = {
  task: Task
  owner: string
  load: () => Promise<Pick<Task, 'sources' | 'retired'>>
  verify: () => void
  resolve: (value: Result) => void
  reject: (error: unknown) => void
  cancelled?: boolean
}
type Lane = {
  cache: Map<string, { key: string; moduleId: string }>
  active?: Job
  worker?: Worker
  local?: IndexRuntime
  cancel?: () => void
  used: number
}

// Give each scope one owner so concurrent reads share construction but never
// share authorization, results or audit records. Only dispatch one job per lane.
export class IndexCoordinator {
  private lanes: Lane[] = Array.from({ length: 2 }, () => ({ cache: new Map(), used: 0 }))
  private pending: Job[] = []
  private owners: string[] = []
  private tick = 0
  private latest = cold()
  constructor(private path?: string) {}

  get status() {
    return {
      ...this.latest,
      hasCache: this.lanes.some(l => l.cache.size > 0),
      cachedScopes: this.lanes.reduce((n, l) => n + [...l.cache.values()].filter(c => c.key).length, 0),
      running: this.lanes.filter(l => l.active && !l.active.cancelled).length,
      queued: this.pending.length,
    }
  }
  private reset(lane: Lane) {
    lane.cancel?.()
    void lane.worker?.terminate()
    lane.worker = undefined
    lane.local?.invalidate()
    lane.local = undefined
    lane.cache.clear()
  }
  revoke(owner: string) {
    this.cancelJobs(undefined, true, owner)
  }
  invalidate(moduleId?: string, drop = true) {
    this.cancelJobs(moduleId, drop)
  }
  private cancelJobs(moduleId?: string, drop = true, owner?: string) {
    const matches = (j: Job) => (!moduleId || j.task.input.moduleId === moduleId) && (!owner || j.owner === owner)
    if (!owner && (!moduleId || this.latest.moduleId === moduleId)) this.latest = cold()
    this.pending = this.pending.filter(job => {
      if (!matches(job)) return true
      job.reject(new AppError(owner ? 'ACCESS_DENIED' : 'KNOWLEDGE_CHANGED'))
      return false
    })
    for (const lane of this.lanes) {
      if (lane.active && matches(lane.active)) {
        lane.active.cancelled = true
        this.reset(lane)
      } else if (moduleId) {
        if (![...lane.cache.values()].some(entry => entry.moduleId === moduleId)) continue
        for (const [scope, cached] of lane.cache) {
          if (cached.moduleId !== moduleId) continue
          if (drop) lane.cache.delete(scope)
          else cached.key = ''
        }
        lane.local?.invalidate(moduleId, drop)
        lane.worker?.postMessage({ invalidate: moduleId, drop } satisfies Invalidation)
      } else if (!owner) this.reset(lane)
    }
    this.owners = this.owners.filter(id => this.pending.some(j => j.owner === id))
  }
  run(task: Task, load: Job['load'], verify: Job['verify'], owner = 'desktop') {
    const jobs = [...this.pending, ...this.lanes.flatMap(l => l.active ? [l.active] : [])]
    if (jobs.length >= 16 || jobs.filter(j => j.owner === owner).length >= 4)
      return Promise.reject(new AppError('KNOWLEDGE_LIMIT'))
    return new Promise<Result>((resolve, reject) => {
      this.pending.push({ task, owner, load, verify, resolve, reject })
      if (!this.owners.includes(owner)) this.owners.push(owner)
      queueMicrotask(() => this.dispatch())
    })
  }
  private available(scope: string) {
    const home = this.lanes.find(l => l.active?.task.scope === scope || l.cache.has(scope))
    if (home) return home.active ? undefined : home
    return this.lanes.filter(l => !l.active).sort((a, b) => a.cache.size - b.cache.size || a.used - b.used)[0]
  }
  private dispatch() {
    while (this.pending.length) {
      // Rotate only owners with pending work. An arrival cannot jump
      // ahead of an owner that has already waited a full round.
      const owner = this.owners.find(id => this.pending.some(j => j.owner === id && this.available(j.task.scope)))
      if (!owner) break
      const index = this.pending.findIndex(j => j.owner === owner && this.available(j.task.scope))
      const [job] = this.pending.splice(index, 1)
      const lane = this.available(job.task.scope)!
      this.owners.splice(this.owners.indexOf(owner), 1)
      if (this.pending.some(j => j.owner === owner)) this.owners.push(owner)
      lane.used = ++this.tick
      lane.active = job
      void this.execute(lane, job)
    }
  }
  private async execute(lane: Lane, job: Job) {
    const { task } = job
    const check = () => {
      job.verify()
      if (job.cancelled) throw new AppError('KNOWLEDGE_CHANGED')
    }
    const start = performance.now()
    const status = { ...cold(), state: 'building', moduleId: task.input.moduleId }
    this.latest = status
    try {
      check()
      const input = !task.health && lane.cache.get(task.scope)?.key === task.key ? task : { ...task, ...await job.load() }
      check()
      const value = await this.invoke(lane, input, n => { status.vectors = n })
      check()
      for (const scope of lane.cache.keys()) if (!value.retained.includes(scope)) lane.cache.delete(scope)
      if(!task.health)lane.cache.set(task.scope, { key: task.key, moduleId: task.input.moduleId })
      const { chunks, vectors, fingerprint, result, cacheHit } = value
      Object.assign(status, {
        state: result?.indexState ?? 'ready', chunks, vectors, fingerprint, cacheHit,
        durationMs: Math.round(performance.now() - start), hits: result?.hits.length ?? 0,
        modeUsed: result?.modeUsed ?? '', degradedReason: result?.degradedReason ?? '',
      })
      job.resolve(value)
    } catch (error) {
      this.reset(lane)
      status.state = 'failed'
      try { check() } catch (changed) { error = changed }
      job.reject(error)
    } finally {
      lane.active = undefined
      this.dispatch()
    }
  }
  private invoke(lane: Lane, task: Task, progress: (n: number) => void): Promise<Result> {
    if (!this.path) {
      lane.local ??= new IndexRuntime('')
      return Promise.resolve(lane.local.run(task, progress))
    }
    if (!lane.worker) {
      const created = new Worker(this.path, { env: {}, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 192 } })
      const lost = () => {
        if (lane.worker === created) {
          lane.worker = undefined
          lane.cache.clear()
        }
      }
      created.once('error', lost).once('exit', lost)
      lane.worker = created
    }
    const worker = lane.worker
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => fail(), 22000)
      const finish = () => {
        clearTimeout(timeout)
        worker.off('message', reply)
        worker.off('error', fail)
        worker.off('exit', fail)
        lane.cancel = undefined
      }
      const fail = () => {
        finish()
        reject(new AppError('STORAGE_FAILED'))
      }
      const reply = (message: { progress?: number; value?: Result; error?: 'KNOWLEDGE_LIMIT' | 'STORAGE_FAILED' }) => {
        if (message.progress !== undefined) {
          progress(message.progress)
          return
        }
        finish()
        if (message.value) resolve(message.value)
        else reject(new AppError(message.error ?? 'STORAGE_FAILED'))
      }
      lane.cancel = () => {
        finish()
        reject(new AppError('KNOWLEDGE_CHANGED'))
      }
      worker.on('message', reply).once('error', fail).once('exit', fail)
      try {
        worker.postMessage(task)
      } catch {
        fail()
      }
    })
  }
}
