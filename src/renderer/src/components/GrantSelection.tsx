import { msg } from '../../../shared/i18n'

/** Only change the filtered rows. Removing access must also revoke edits. */
export function GrantSelection({ visible, reads, writes, onChange, knowledge = false }: {
  visible: string[]
  reads: string[]
  writes: string[]
  onChange: (read: string[], write: string[]) => void
  knowledge?: boolean
}) {
  const scope = new Set(visible)
  const selected = new Set(reads)
  const writable = new Set(writes)
  const allRead = visible.length > 0 && visible.every(id => selected.has(id))
  const allWrite = allRead && visible.every(id => writable.has(id))
  const withoutVisible = (ids: string[]) => ids.filter(id => !scope.has(id))
  const includeVisible = (ids: string[]) => [...new Set([...ids, ...visible])]
  return <>
    <button type="button" className="credential-secondary grant-reads" disabled={!visible.length}
      onClick={() => allRead ? onChange(withoutVisible(reads), withoutVisible(writes)) : onChange(includeVisible(reads), writes)}>
      {msg(allRead ? 'grants.clearRead' : 'grants.allRead')}
    </button>
    <button type="button" className="credential-secondary grant-writes" disabled={!visible.length}
      onClick={() => allWrite ? onChange(reads, withoutVisible(writes)) : onChange(includeVisible(reads), includeVisible(writes))}>
      {msg(knowledge ? (allWrite ? 'grants.clearMaintain' : 'grants.allMaintain') : (allWrite ? 'grants.clearWrite' : 'grants.allWrite'))}
    </button>
  </>
}
