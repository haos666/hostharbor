import { useEffect, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import type { AppStatus } from '../../../shared/contracts'
import type { KnowledgeModule, RetrievalOptions } from '../../../shared/knowledge'
import { msg } from '../../../shared/i18n'
import { knowledgeCall, fallback } from './KnowledgePage'
import { PageHeader } from './PageHeader'
import { LockedPage } from './LockedPage'
import { Toast } from './Toast'
type Status = {
  state: 'cold' | 'building' | 'ready' | 'partial' | 'failed'
  options: RetrievalOptions
  moduleId: string
  chunks: number
  hasCache: boolean
  cachedScopes: number
  running: number
  queued: number
  vectors: number
  fingerprint: string
  durationMs: number
  bytes: number
  limit: number
  items: number
  itemLimit: number
  historyBytes: number
  requestBytes: number
  auditBytes: number
  estimatedBytes: number
  current: number
  diskBytes: number | null
  degradedReason: string
}
const mib = (n: number) =>
  n < 1048576
    ? (n / 1024).toFixed(1) + ' KiB'
    : n > 1073741824
      ? (n / 1073741824).toFixed(1) + ' GiB'
      : (n / 1048576).toFixed(1) + ' MiB'
export function MemorySettings({
  status,
  onRefresh,
  onSetup,
}: {
  status: AppStatus
  onRefresh: () => Promise<void>
  onSetup: () => void
}) {
  const [data, setData] = useState<Status>()
  const [modules, setModules] = useState<KnowledgeModule[]>([])
  const [id, setId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (status.vault !== 'unlocked') return
    let active = true
    void Promise.all([
      knowledgeCall<Status>('indexStatus'),
      knowledgeCall<{ modules: KnowledgeModule[] }>('workspace', { modulesOnly: true }),
    ])
      .then(([info, list]) => {
        if (!active) return
        const available = list.modules.filter((m) => !m.archived)
        setModules(available)
        setData(info)
        setId(info.moduleId || available[0]?.id || '')
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [status.vault])
  useEffect(() => {
    if (status.vault !== 'unlocked' || !data) return
    let active = true
    // Poll only in-memory counters. Storage totals require walking the database.
    let timer: ReturnType<typeof setTimeout>
    const delay = busy || data.running || data.queued ? 400 : 3000
    async function refresh() {
      try {
        const info = await knowledgeCall<Partial<Status>>('indexActivity')
        if (active) setData(previous => previous && { ...previous, ...info })
      } catch {
        // A lock or a closed utility process can interrupt the refresh.
      }
      if (active) timer = setTimeout(refresh, delay)
    }
    timer = setTimeout(refresh, delay)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [busy, status.vault, data?.running, data?.queued])
  async function run(action: 'clearIndex' | 'rebuildIndex' | 'configureIndex', payload?: unknown) {
    if (busy && action !== 'clearIndex') return
    setBusy(true)
    try {
      setData(await knowledgeCall<Status>(action, payload))
    } catch (e) {
      setError((e as Error).message)
      setData(await knowledgeCall<Status>('indexStatus').catch(() => undefined))
    } finally {
      setBusy(false)
    }
  }
  if (status.vault !== 'unlocked')
    return (
      <LockedPage
        label={msg('aiSettings.settings')}
        title={msg('knowledge.engine')}
        status={status}
        onSetup={onSetup}
        onRefresh={onRefresh}
      />
    )
  return (
    <section className="memory-settings">
      <PageHeader label={msg('aiSettings.settings')} title={msg('knowledge.engine')} />
      {data ? (
        <>
          <div className="security-card">
            <label className="security-setting">
              <div>
                <h2>{msg('knowledge.model')}</h2>
                <p>{msg('knowledge.modelInfo')}</p>
              </div>
              <input
                type="checkbox"
                role="switch"
                aria-label={msg('knowledge.model')}
                checked={data.options.model === 'word'}
                disabled={busy}
                onChange={(e) =>
                  void run('configureIndex', { ...data.options, model: e.target.checked ? 'word' : 'off' })
                }
              />
            </label>
            <label className="security-setting">
              <div>
                <h2>{msg('knowledge.relations')}</h2>
                <p>{msg('knowledge.rules')}</p>
              </div>
              <input
                type="checkbox"
                role="switch"
                aria-label={msg('knowledge.relations')}
                checked={data.options.relations}
                disabled={busy}
                onChange={(e) => void run('configureIndex', { ...data.options, relations: e.target.checked })}
              />
            </label>
          </div>
          <div className="security-card">
            <h2>{msg('knowledge.index')}</h2>
            <p>{msg('knowledge.indexHelp', { count: data.cachedScopes, active: data.running, queued: data.queued })}</p>
            <div className="memory-row">
              <select
                value={id}
                disabled={busy || !modules.length}
                aria-label={msg('knowledge.title')}
                onChange={(e) => setId(e.target.value)}
              >
                {!modules.length && <option value="">{msg('knowledge.noModule')}</option>}
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <button
                className="secondary-button"
                disabled={busy || !id}
                onClick={() => void run('rebuildIndex', { moduleId: id })}
              >
                {busy && <LoaderCircle size={14} className="spin" />}
                {msg('knowledge.rebuild')}
              </button>
              <button className="text-button" disabled={!data.hasCache && !data.running && !data.queued && data.state === 'cold'} onClick={() => void run('clearIndex')}>
                {msg('knowledge.clear')}
              </button>
            </div>
            <p role="status">
              {modules.find((m) => m.id === data.moduleId)?.name} {msg(`knowledge.${data.state}`)} · {data.chunks}{' '}
              {msg('knowledge.chunks')} · {data.vectors} {msg('knowledge.vectors')} · {data.durationMs} ms{' '}
              {data.fingerprint}
            </p>
            {data.degradedReason && <p>{fallback(data.degradedReason)}</p>}
          </div>
          <div className="security-card">
            <h2>{msg('knowledge.capacity')}</h2>
            <p>
              {msg('knowledge.items')} {data.items} / {data.itemLimit} · {msg('knowledge.currentBytes')}{' '}
              {mib(data.current)}
            </p>
            <p>
              {msg('knowledge.storageSplit', {
                history: mib(data.historyBytes),
                requests: mib(data.requestBytes),
                audit: mib(data.auditBytes),
                portable: mib(data.estimatedBytes),
              })}
            </p>
            <p>
              {msg('knowledge.encrypted')} {mib(data.bytes)} / {mib(data.limit)}{' '}
              {data.diskBytes !== null && (
                <>
                  {' '}
                  · {msg('knowledge.disk')} {mib(data.diskBytes)}
                </>
              )}
            </p>
          </div>
        </>
      ) : (
        !error && <LoaderCircle className="spin" size={18} />
      )}
      {error && <Toast error message={error} onDismiss={() => setError('')} />}
    </section>
  )
}
