import {
  terminalGroup,
  localTarget,
  activityTypes,
  type ActivityType,
  type Activity,
  type ActivityPage,
  type ActivityQuery,
} from '../../../shared/activity'
import { msg, getLocale, errorText } from '../../../shared/i18n'
import { operationApproval } from '../catalog'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw, Search, SlidersHorizontal } from 'lucide-react'
import type { Operation, OperationState } from '../../../shared/contracts'
import { isTerminalOperation } from '../../../shared/operation-states'
export const operationStateLabels: Record<OperationState, string> = {
  get awaiting_approval() {
    return msg('historyPage.awaitingApproval')
  },
  get queued() {
    return msg('historyPage.queued')
  },
  get connecting() {
    return msg('historyPage.connecting')
  },
  get dispatching() {
    return msg('historyPage.dispatching')
  },
  get running() {
    return msg('historyPage.running')
  },
  get succeeded() {
    return msg('historyPage.completed')
  },
  get failed() {
    return msg('historyPage.executionFailed')
  },
  get denied() {
    return msg('historyPage.denied')
  },
  get interrupted() {
    return msg('historyPage.notDispatchedInterrupted')
  },
  get unknown() {
    return msg('historyPage.outcomeUnknown')
  },
  get expired() {
    return msg('historyPage.approvalExpired')
  },
}
function displayRow(row: Activity) {
  if (row.kind === 'knowledge' || row.kind === 'asset') {
    const r = row.item
    const k = row.kind === 'knowledge' ? row.item : null
    const target = [k?.moduleName, k?.path || r.name].filter(Boolean).join(' / ')
    const prefix = k?.maintenance
      ? msg('maintenance.review')
      : k?.createsModule
        ? msg('knowledge.tool.create_module.title')
        : ''
    return {
      target,
      source: r.profileName,
      summary: [prefix, r.reason].filter(Boolean).join(' · '),
      label: row.item.state === 'rejected' ? msg('historyPage.denied') : msg(`assetWrite.state.${row.item.state}`),
      detail: '',
      automatic: false,
    }
  }
  const o = row.item
  const local = o.snapshot === 'desktop-local'
  const approval = operationApproval(o)
  return {
    target: local ? msg('terminal.local') : o.serverName,
    source: o.desktopTerminal ? msg(local ? 'terminal.localShell' : 'operationList.desktopSsh') : o.profileName,
    summary: local ? msg('terminal.local') + ' · PTY' : o.input.command,
    label: operationStateLabels[o.state],
    detail: o.desktopTerminal || o.state === 'awaiting_approval' ? '' : approval.label,
    automatic: approval.automatic,
  }
}
const blank = { kind: '', search: '', serverId: '', profileId: '', state: '', since: '', until: '' }
export function OperationList({
  onSelect,
  onWrite,
  revision,
  history = false,
}: {
  onWrite: (kind: 'asset' | 'knowledge', id: string) => void
  onSelect: (o: Operation) => void
  revision: number
  history?: boolean
}) {
  const [draft, setDraft] = useState(blank),
    [query, setQuery] = useState<ActivityQuery>({
      offset: 0,
      pageSize: 20,
      stateGroup: history ? 'terminal' : 'active',
    })
  const [page, setPage] = useState<ActivityPage | null>(null),
    [options, setOptions] = useState<NonNullable<ActivityPage['options']>>({ servers: [], profiles: [] })
  const [error, setError] = useState(''),
    [validation, setValidation] = useState(''),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0),
    [jump, setJump] = useState('')
  const [expanded, setExpanded] = useState(false)
  const epoch = useRef(0)
  useEffect(() => {
    const current = ++epoch.current
    let pending = false,
      first = true
    setPage(null)
    setBusy(true)
    setJump('')
    const refresh = async () => {
      if (pending) return
      pending = true
      try {
        const result = await window.hostharbor.queryActivity(query)
        if (current !== epoch.current) return
        if (!result.ok) throw new Error(errorText(result.error))
        const next = result.value,
          size = query.pageSize ?? 20,
          lastOffset = Math.max(0, Math.floor((next.total - 1) / size) * size)
        if ((query.offset ?? 0) > lastOffset) {
          setQuery((q) => ({ ...q, offset: lastOffset }))
          return
        }
        setPage(next)
        if (next.options) setOptions(next.options)
        setError('')
      } catch (e) {
        if (current === epoch.current) {
          setError(e instanceof Error ? e.message : msg('operationList.cannotQueryOperations'))
          if (first) setPage(null)
        }
      } finally {
        if (current === epoch.current) setBusy(false)
        first = false
        pending = false
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 3000)
    return () => {
      epoch.current++
      window.clearInterval(timer)
    }
  }, [query, reload, revision, history])
  function filter(event: FormEvent) {
    event.preventDefault()
    const since = draft.since ? new Date(draft.since).getTime() : undefined,
      until = draft.until ? new Date(draft.until).getTime() : undefined
    if (
      (since !== undefined && !Number.isFinite(since)) ||
      (until !== undefined && !Number.isFinite(until)) ||
      (since !== undefined && until !== undefined && since > until)
    ) {
      setValidation(msg('operationList.enterValidTimesStartMustNotBeAfter'))
      return
    }
    setValidation('')
    setQuery({
      offset: 0,
      pageSize: query.pageSize,
      kind: (draft.kind as ActivityType) || undefined,
      search: draft.search.trim() || undefined,
      serverId: draft.serverId || undefined,
      profileId: draft.profileId || undefined,
      stateGroup: history ? 'terminal' : 'active',
      state: history ? (draft.state as ActivityQuery['state']) || undefined : query.state,
      since,
      until,
    })
    setReload((n) => n + 1)
  }
  const size = query.pageSize ?? 20,
    index = Math.floor((query.offset ?? 0) / size) + 1,
    pages = Math.max(1, Math.ceil((page?.total ?? 0) / size))
  function go(n: number) {
    if (!Number.isInteger(n) || n < 1 || n > pages) return
    setQuery((q) => ({ ...q, offset: (n - 1) * size }))
    setJump('')
  }
  function reset() {
    setDraft(blank)
    setValidation('')
    setQuery({ offset: 0, pageSize: size, stateGroup: history ? 'terminal' : 'active' })
    setReload((n) => n + 1)
  }
  return (
    <div className="operation-query compact-operation-query history-query">
      <form className={history ? 'operation-filters activity-history' : 'operation-filters'} onSubmit={filter}>
        <label className="operation-search">
          {msg('operationList.keyword')}
          <input
            maxLength={200}
            placeholder={msg('activity.search')}
            value={draft.search}
            onChange={(e) => setDraft({ ...draft, search: e.target.value })}
          />
        </label>
        <label>
          {msg('activity.type')}
          <select
            value={draft.kind}
            onChange={(e) =>
              setDraft({
                ...draft,
                kind: e.target.value,
                serverId: ['asset', 'knowledge'].includes(e.target.value) ? '' : draft.serverId,
              })
            }
          >
            <option value="">{msg('activity.allTypes')}</option>
            {activityTypes.map((t) => (
              <option value={t} key={t}>
                {msg(`activity.${t}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {msg('operationList.accessSource')}
          <select value={draft.profileId} onChange={(e) => setDraft({ ...draft, profileId: e.target.value })}>
            <option value="">{msg('operationList.allSources')}</option>
            {options.profiles.map((p) => (
              <option value={p.id} key={p.id}>
                {p.id === terminalGroup ? msg('activity.terminal') : p.name}
              </option>
            ))}
          </select>
        </label>
        <label hidden={!expanded}>
          {msg('approvalSettings.server')}
          <select
            disabled={['asset', 'knowledge'].includes(draft.kind)}
            value={draft.serverId}
            onChange={(e) => setDraft({ ...draft, serverId: e.target.value })}
          >
            <option value="">{msg('operationList.allServers')}</option>
            {options.servers.map((s) => (
              <option value={s.id} key={s.id}>
                {s.id === localTarget ? msg('terminal.local') : s.name}
              </option>
            ))}
          </select>
        </label>
        <label hidden={!expanded}>
          {msg('operationList.submittedFrom')}
          <input
            type="datetime-local"
            value={draft.since}
            onChange={(e) => setDraft({ ...draft, since: e.target.value })}
          />
        </label>
        <label hidden={!expanded}>
          {msg('operationList.submittedUntil')}
          <input
            type="datetime-local"
            value={draft.until}
            onChange={(e) => setDraft({ ...draft, until: e.target.value })}
          />
        </label>
        {history && (
          <label hidden={!expanded}>
            {msg('operationList.status')}
            <select value={draft.state} onChange={(e) => setDraft({ ...draft, state: e.target.value })}>
              <option value="">{msg('operationList.allFinished')}</option>
              {Object.entries(operationStateLabels)
                .filter(([state]) => isTerminalOperation(state as OperationState))
                .map(([state, label]) => (
                  <option value={state} key={state}>
                    {label}
                  </option>
                ))}
              <option value="invalidated">{msg('assetWrite.state.invalidated')}</option>
            </select>
          </label>
        )}
        <div className="operation-filter-actions">
          <button
            type="button"
            className="credential-secondary"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            <SlidersHorizontal size={14} />
            {expanded ? msg('operationList.fewerFilters') : msg('operationList.moreFilters')}
            {!expanded &&
            (query.serverId || (history && query.state) || query.since !== undefined || query.until !== undefined)
              ? msg('operationList.applied')
              : ''}
          </button>
          <button className="credential-primary" disabled={busy}>
            <Search size={14} />
            {msg('operationList.search')}
          </button>
          <button type="button" className="credential-secondary" onClick={reset}>
            {msg('operationList.reset')}
          </button>
        </div>
      </form>
      {(validation || error) && (
        <p className="drawer-error" role="alert">
          {validation || error}
        </p>
      )}
      <div className="operation-list-heading">
        {history ? (
          <span>
            {busy
              ? msg('operationList.searching')
              : page
                ? msg(page.total === 1 ? 'operationList.single' : 'operationList.valueOperations', {
                    value0: page.total,
                  })
                : msg('operationList.operationSearch')}
          </span>
        ) : (
          <div className="activity-tabs" role="group" aria-label={msg('operationList.status')}>
            {(
              [
                ['all', undefined],
                ['pending', 'awaiting_approval'],
                ['ongoing', 'in_progress'],
              ] as const
            ).map(([name, state]) => (
              <button
                type="button"
                key={name}
                aria-pressed={query.state === state}
                onClick={() => setQuery((q) => ({ ...q, state, offset: 0 }))}
              >
                {msg(`activity.${name}`)}
                <span>{page?.counts[name] ?? '–'}</span>
              </button>
            ))}
          </div>
        )}
        <small>{msg('activity.updated')}</small>
        <button className="credential-secondary" disabled={busy} onClick={() => setReload((n) => n + 1)}>
          <RefreshCw size={14} />
          {msg('operationList.refresh')}
        </button>
      </div>
      <div className={`operation-table-scroll${!page?.rows.length ? ' is-empty' : ''}`} aria-busy={busy}>
        <table className="operation-query-table">
          <thead>
            <tr>
              <th>{msg('historyPage.submitted')}</th>
              <th>{msg('activity.type')}</th>
              <th>{msg('activity.target')}</th>
              <th>{msg('lan.source')}</th>
              <th>{msg('activity.summary')}</th>
              <th>{msg('operationList.status')}</th>
              <th>{msg('credentialsPage.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {page?.rows.map((row) => {
              const o = row.item
              const created = new Date(o.createdAt)
              const { target, source, summary, label, detail, automatic } = displayRow(row)
              const pending = o.state === 'awaiting_approval'
              const state = o.state === 'rejected' ? 'denied' : o.state === 'invalidated' ? 'expired' : o.state
              function open() {
                if (row.kind === 'knowledge' || row.kind === 'asset') onWrite(row.kind, o.id)
                else onSelect(row.item)
              }
              return (
                <tr key={row.kind + o.id} data-kind={row.kind}>
                  <td className="operation-time" title={created.toLocaleString(getLocale())}>
                    {created.toLocaleDateString(getLocale(), { month: '2-digit', day: '2-digit' })}
                    <small>
                      {created.toLocaleTimeString(getLocale(), {
                        hour: '2-digit',
                        minute: '2-digit',
                        hourCycle: 'h23',
                      })}
                    </small>
                  </td>
                  <td className="activity-type">{msg(`activity.${row.kind}`)}</td>
                  <td className="operation-origin">
                    <strong title={target}>{target}</strong>
                  </td>
                  <td className="operation-origin">
                    <strong title={source}>{source}</strong>
                  </td>
                  <td className="operation-command-cell">
                    <code title={summary}>{summary}</code>
                    {history && 'outputBytes' in o && (o.replayClearedAt || o.outputBytes > 0) ? (
                      <small>
                        {o.replayClearedAt ? msg('historyPage.cleared') : msg('operationList.replayAvailable')}
                      </small>
                    ) : null}
                  </td>
                  <td>
                    <span className={`operation-state state-${state}`}>{label}</span>
                    {detail && (
                      <small
                        className={`operation-approval ${automatic ? 'is-automatic' : ''}`}
                        title={'decision' in o ? o.decision?.reason : undefined}
                      >
                        {detail}
                      </small>
                    )}
                  </td>
                  <td>
                    <button
                      className="operation-detail-link"
                      onClick={open}
                      aria-label={(pending ? msg('activity.review') : msg('operationList.details')) + ' · ' + target}
                    >
                      {pending ? msg('activity.review') : msg('operationList.details')}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!page?.rows.length && (
          <div className="operation-query-empty" role="status">
            {busy ? (
              msg('operationList.loadingOperations')
            ) : error ? (
              msg('operationList.queryFailedRetry')
            ) : (
              <>
                <strong>
                  {history ? msg('operationList.noMatchingOperationLogs') : msg('operationList.noPendingOperations')}
                </strong>
                <span>
                  {history
                    ? msg('operationList.finishedOperationsAppearHere')
                    : msg('operationList.pendingAndRunningOperationsAppearHere')}
                </span>
              </>
            )}
          </div>
        )}
      </div>
      <div className="operation-query-footer">
        <label>
          {msg('operationList.perPage')}
          <select
            aria-label={msg('operationList.pageSize')}
            value={size}
            disabled={busy}
            onChange={(e) => setQuery((q) => ({ ...q, pageSize: Number(e.target.value) as 20 | 50 | 100, offset: 0 }))}
          >
            {[20, 50, 100].map((n) => (
              <option value={n} key={n}>
                {n} {msg('operationList.records')}
              </option>
            ))}
          </select>
        </label>
        <span>
          {page?.total
            ? `${(query.offset ?? 0) + 1}–${Math.min((query.offset ?? 0) + size, page.total)} / ${page.total}`
            : msg('operationList.0Records')}
        </span>
        <nav aria-label={msg('operationList.operationPagination')}>
          <button
            className="credential-secondary"
            aria-label={msg('operationList.previous')}
            disabled={busy || index <= 1 || !page}
            onClick={() => go(index - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          <span>{msg('pagination.pageOf', { page: index, pages })}</span>
          <button
            className="credential-secondary"
            aria-label={msg('operationList.next')}
            disabled={busy || index >= pages || !page}
            onClick={() => go(index + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </nav>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            go(Number(jump))
          }}
        >
          <label>
            {msg('operationList.goTo')}
            <input
              aria-label={msg('operationList.targetPage')}
              type="number"
              min={1}
              max={pages}
              value={jump}
              onChange={(e) => setJump(e.target.value)}
            />
          </label>
          <button className="credential-secondary" disabled={busy || !page || !jump}>
            {msg('operationList.go')}
          </button>
        </form>
      </div>
    </div>
  )
}
