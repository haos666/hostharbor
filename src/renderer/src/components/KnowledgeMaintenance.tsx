import { useEffect, useState } from 'react'
import { Activity, X, LoaderCircle, RefreshCw, Copy, ChevronLeft, ChevronRight } from 'lucide-react'
import { Dialog } from './Dialog'
import { errorText, getLocale, msg } from '../../../shared/i18n'
import type { ReviewPreview, HealthReport, StateView, Finding } from '../../../shared/knowledge-maintenance'
import { knowledgeCall } from './KnowledgePage'

export function KnowledgeMaintenance({
  moduleId,
  select,
  dismiss,
  notify,
}: {
  moduleId: string
  select: (f: Finding) => void
  dismiss: () => void
  notify: (text: string) => void
}) {
  const [tab, setTab] = useState<'health' | 'impact' | 'history'>('health')
  const [severity, setSeverity] = useState<Finding['severity']>()
  const [branch, setBranch] = useState<string>(),
    [offset, setOffset] = useState(0)
  const [state, setState] = useState<StateView>(),
    [report, setReport] = useState<HealthReport>()
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(true),
    [tick, setTick] = useState(0)
  const date = (ms: number) => new Date(ms).toLocaleString(getLocale(), { dateStyle: 'short', timeStyle: 'short' })
  useEffect(() => {
    let live = true
    setBusy(true)
    setError('')
    const load = async () => {
      if (tab === 'health') {
        const r = await knowledgeCall<HealthReport>('health', {
          moduleId,
          compact: false,
          severity,
          offset,
          ...(offset ? { snapshot: report?.snapshot } : {}),
        })
        if (live) setReport(r)
      } else {
        const r = await knowledgeCall<StateView>('maintenanceState', { moduleId, branch, details: true, offset })
        if (live) setState(r)
      }
    }
    void load()
      .catch((e) => {
        if (live) setError(e.message)
      })
      .finally(() => {
        if (live) setBusy(false)
      })
    return () => {
      live = false
    }
  }, [moduleId, tab, offset, branch, tick, severity])
  const next = tab === 'health' ? report?.nextOffset : tab === 'impact' ? state?.nextOffset : null
  async function copy() {
    const r = await window.hostharbor.copyKnowledgeTask(moduleId)
    if (!r.ok) setError(errorText(r.error))
    else {
      notify(msg('knowledge.copied'))
      dismiss()
    }
  }
  return (
    <Dialog className="asset-document-dialog knowledge-maintenance" labelledBy="maintenance-title" onDismiss={dismiss}>
      <header className="asset-document-heading">
        <h2 id="maintenance-title">
          <Activity size={17} /> {msg('maintenance.title')}
        </h2>
        <button className="icon-button" onClick={dismiss} aria-label={msg('agentWorkspace.cancel')}>
          <X size={16} />
        </button>
      </header>
      <div className="maintenance-tabs">
        {(['health', 'impact', 'history'] as const).map((t) => (
          <button
            key={t}
            className="text-button"
            aria-pressed={tab === t}
            onClick={() => {
              if (tab !== t) {
                setTab(t)
                setOffset(0)
              }
            }}
          >
            {msg(`maintenance.${t}`)}
          </button>
        ))}
      </div>
      <div className="asset-document-body maintenance-body" key={tab + offset} aria-busy={busy}>
        {busy ? (
          <LoaderCircle size={19} className="maintenance-spin" />
        ) : error ? (
          <p role="alert">{error}</p>
        ) : tab === 'health' && report ? (
          <>
            <div className="maintenance-counts">
              {(['error', 'warning', 'info'] as const).map((k) => (
                <button
                  className="text-button"
                  key={k}
                  data-level={k}
                  aria-pressed={severity === k}
                  onClick={() => {
                    setSeverity(severity === k ? undefined : k)
                    setOffset(0)
                  }}
                >
                  {msg(`maintenance.${k}`)} <b>{report.counts[k]}</b>
                </button>
              ))}
              <small>
                {msg('maintenance.checked', { n: report.checked, ignored: report.ignored })} · {date(report.scannedAt)}
              </small>
            </div>
            {report.truncated && <p>{msg('maintenance.part')}</p>}
            {report.semantic === 'unavailable' && <p>{msg('maintenance.fallback')}</p>}
            {!report.total && !report.truncated && !severity && <p>{msg('maintenance.ok')}</p>}
            {report.findings.map((f) => (
              <div className="maintenance-item" key={f.id}>
                <span data-level={f.severity}>●</span>
                <strong>{msg(`maintenance.${f.code}`)}</strong>
                <span title={f.path}>
                  {f.path} · L{f.line}
                  {f.target ? ' → ' + f.target : ''}
                </span>
                {f.code !== 'folder' && (
                  <button className="text-button" onClick={() => select(f)}>
                    {msg('knowledge.open')}
                  </button>
                )}
              </div>
            ))}
          </>
        ) : tab === 'impact' && state ? (
          <>
            <p>{msg('maintenance.notice')}</p>
            <div className="memory-row">
              <label>{msg('maintenance.branch')}</label>
              {state.branches.length ? (
                <select
                  aria-label={msg('maintenance.branch')}
                  value={state.branch}
                  onChange={(e) => {
                    setBranch(e.target.value)
                    setOffset(0)
                  }}
                >
                  {Array.from(new Set([...(state.mainBranch ? [state.mainBranch] : []), ...state.branches])).map(
                    (name) => (
                      <option key={name}>{name}</option>
                    ),
                  )}
                </select>
              ) : (
                '—'
              )}
              <span>
                {msg('maintenance.base')} <code>{state.commit?.slice(0, 10) ?? '—'}</code>
              </span>
              {state.target && state.target !== state.commit && (
                <span>
                  {msg('maintenance.reported')} <code>{state.target.slice(0, 10)}</code>
                </span>
              )}
            </div>
            <h3>{msg('maintenance.pending', { n: state.pendingCount + state.unmappedCount })}</h3>
            {state.pending.map((p) => (
              <div className="maintenance-item" key={p.documentId}>
                <strong>{msg(`maintenance.${p.cause === 'pending' ? 'todo' : p.cause}`)}</strong>
                <span>
                  {p.path} · {p.examples.join(', ')}
                </span>
              </div>
            ))}
            {state.unmapped.map((path) => (
              <div className="maintenance-item" key={path}>
                <strong>{msg('maintenance.unmapped')}</strong>
                <span>{path}</span>
              </div>
            ))}
            {!state.pendingCount && !state.unmappedCount && (
              <p>{msg(state.history?.length ? 'maintenance.noChanges' : 'maintenance.noHistory')}</p>
            )}
            {!!state.bindings?.length && <h3>{msg('maintenance.bound')}</h3>}
            {state.bindings?.map((b) => (
              <div key={b.documentId} className="maintenance-item">
                <strong>{[b.path, ...(b.headingPath ?? [])].join(' / ')}</strong>
                <span>{b.paths.join(', ')}</span>
              </div>
            ))}
          </>
        ) : (
          <>
            {!state?.history?.length && <p>{msg('maintenance.noHistory')}</p>}
            {state?.history?.map((r, i) => (
              <div className="maintenance-item" key={i}>
                <small>
                  {date(r.at)} · {r.branch} {r.commit?.slice(0, 9)}
                </small>
                <span>{r.reason}</span>
                <small>
                  {msg('maintenance.reviewed', { n: r.checked })} · {msg('maintenance.pending', { n: r.pending })}
                </small>
              </div>
            ))}
          </>
        )}
      </div>
      <footer className="asset-document-footer">
        <div className="knowledge-actions">
          {(!!offset || next != null) && (
            <>
              <button
                className="icon-button"
                aria-label={msg('maintenance.prev')}
                disabled={!offset || busy}
                onClick={() => setOffset(Math.max(0, offset - 20))}
              >
                <ChevronLeft size={16} />
              </button>
              {Math.floor(offset / 20) + 1}
              <button
                className="icon-button"
                aria-label={msg('maintenance.next')}
                disabled={busy || next == null}
                onClick={() => setOffset(next ?? 0)}
              >
                <ChevronRight size={16} />
              </button>
            </>
          )}
        </div>
        <button
          className="credential-secondary"
          disabled={busy}
          onClick={() => {
            setOffset(0)
            setTick((t) => t + 1)
          }}
        >
          <RefreshCw size={14} />
          {msg('maintenance.recheck')}
        </button>
        <button className="credential-primary" onClick={() => void copy()}>
          <Copy size={14} />
          {msg('maintenance.copy')}
        </button>
      </footer>
    </Dialog>
  )
}

export function ReviewDetails({ review: { input, summary } }: { review: ReviewPreview }) {
  const path = (id: string) => summary.documents.find((d) => d.id === id)?.path ?? id
  return (
    <section className="maintenance-body">
      <strong>{msg('maintenance.review')}</strong>
      <p>{msg('maintenance.evidence')}</p>
      {input.mainBranch && (
        <div className="maintenance-item">
          <strong>{msg('maintenance.primary')}</strong>
          {summary.previousMain ?? '—'} → {input.mainBranch}
        </div>
      )}
      {input.planId && (
        <div className="maintenance-item">
          <strong>{input.branch}</strong>
          <span>
            {summary.base?.slice(0, 12) ?? '—'} → {summary.head?.slice(0, 12) ?? '—'}
          </span>
          <small>
            {msg('maintenance.reviewed', { n: summary.checked })} · {msg('maintenance.pending', { n: summary.pending })}
          </small>
        </div>
      )}
      {input.bindings?.map((b) => (
        <div className="maintenance-item" key={b.documentId}>
          <strong>{path(b.documentId)}</strong>
          <span>
            {summary.priorBindings.find((x) => x.documentId === b.documentId)?.paths.join(', ') || '—'} →{' '}
            {b.paths.join(', ') || '—'} {b.headingPath?.join(' / ')}
          </span>
        </div>
      ))}
      {input.reviews?.map((r) => (
        <div className="maintenance-item" key={r.documentId}>
          <strong>{msg(`maintenance.${r.result}`)}</strong>
          <span>
            {path(r.documentId)} · v{r.revision}
          </span>
        </div>
      ))}
      {summary.dismissed?.map((f) => (
        <div className="maintenance-item" key={f.id}>
          <strong>{msg('maintenance.dismiss')}</strong>
          <span>
            {msg(`maintenance.${f.code}`)} · {f.path} · L{f.line}
          </span>
        </div>
      ))}
      {input.acknowledgeUnmapped && (
        <p>
          {msg('maintenance.accepted')} ({summary.unmapped?.length})
        </p>
      )}
      <details>
        <summary>{msg('maintenance.details')}</summary>
        <pre className="asset-diff">
          {JSON.stringify(
            { input, summary },
            (key, value) => (['readReceipt', 'requestKey', 'snapshot', 'planId'].includes(key) ? undefined : value),
            2,
          )}
        </pre>
      </details>
    </section>
  )
}
