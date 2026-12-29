import { parentPort } from 'node:worker_threads'
import { join } from 'node:path'
import { IndexRuntime, type Task, type Invalidation } from './runtime'
import { AppError } from '../../shared/errors'
const runtime = new IndexRuntime(join(__dirname, 'embed'))
parentPort!.on('message', (task: Task | Invalidation | null) => {
  if (!task) {
    runtime.invalidate()
    return
  }
  if ('invalidate' in task) {
    runtime.invalidate(task.invalidate, task.drop)
    return
  }
  try {
    parentPort!.postMessage({ value: runtime.run(task, (progress) => parentPort!.postMessage({ progress })) })
  } catch (e) {
    parentPort!.postMessage({ error: e instanceof AppError ? 'KNOWLEDGE_LIMIT' : 'STORAGE_FAILED' })
  }
})
