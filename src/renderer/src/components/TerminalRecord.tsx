import type { Operation } from '../../../shared/contracts'
import { getLocale, msg } from '../../../shared/i18n'

export function TerminalRecord({ operation }: { operation: Operation }) {
  const time = (n: number) => new Date(n).toLocaleString(getLocale())
  return <>
    <dl className="operation-details">
      <dt>{msg('historyPage.serverAccess')}</dt><dd>{operation.serverName} / {operation.profileName}</dd>
      <dt>{msg('historyPage.targetSnapshot')}</dt>
      <dd>{operation.routeServers.map(s => s.username + '@' + s.host + ':' + s.port).join(' ← ')}</dd>
      <dt>{msg('historyPage.submitted')}</dt><dd>{time(operation.createdAt)}</dd>
      <dt>{msg('historyPage.dispatchedLastUpdated')}</dt>
      <dd>{operation.intentAt ? time(operation.intentAt) : '—'} / {time(operation.updatedAt)}</dd>
    </dl>
    <p className="agent-hint">{msg('terminal.audit')}</p>
  </>
}
