import { useWriteReview, type ReviewProps } from './useWriteReview'
import { X } from 'lucide-react'
import { msg, errorText } from '../../../shared/i18n'
import type { AssetWriteReview } from '../../../shared/assets'
import { Dialog } from './Dialog'
import { Toast } from './Toast'
const api = window.hostharbor
// Linear bounded line alignment: removed and added lines stay literal text.
export function AssetDiff({ before, after }: { before: string; after: string }) {
  const old = before.split('\n'),
    next = after.split('\n')
  let start = 0,
    end = 0
  if (old.length + next.length > 2000)
    return (
      <div>
        <h4>{msg('assetWrite.before')}</h4>
        <pre className="asset-diff">{before}</pre>
        <h4>{msg('assetWrite.after')}</h4>
        <pre className="asset-diff">{after}</pre>
      </div>
    )
  while (start < old.length && start < next.length && old[start] === next[start]) start++
  while (
    end < old.length - start &&
    end < next.length - start &&
    old[old.length - 1 - end] === next[next.length - 1 - end]
  )
    end++
  const context = 3,
    lines = [
      ...old.slice(Math.max(0, start - context), start).map((text) => ({ kind: 'same', text })),
      ...old.slice(start, old.length - end).map((text) => ({ kind: 'removed', text })),
      ...next.slice(start, next.length - end).map((text) => ({ kind: 'added', text })),
      ...next.slice(next.length - end, next.length - end + context).map((text) => ({ kind: 'same', text })),
    ]
  return (
    <pre className="asset-diff">
      {lines.map((line, i) => (
        <span className={line.kind} key={i}>
          {line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '- ' : '  '}
          {line.text}
          {'\n'}
        </span>
      ))}
    </pre>
  )
}
async function loadWrite(id: string): Promise<AssetWriteReview> {
  const result = await api.getAssetWriteReview(id)
  if (!result.ok) throw new Error(errorText(result.error))
  return result.value
}
async function submitWrite(id: string, approve: boolean) {
  const result = await api.decideAssetWrite({ id, approve })
  if (!result.ok) throw new Error(errorText(result.error))
}
export function AssetWriteApprovals(props: ReviewProps) {
  const { review, error, busy, decide, setError } = useWriteReview(props, loadWrite, submitWrite)
  return (
    <>
      {error && <Toast message={error} error onDismiss={() => (review ? setError('') : props.onDismiss())} />}
      {review && (
        <Dialog
          className="asset-document-dialog"
          labelledBy="asset-write-title"
          onDismiss={() => {
            if (!busy) props.onDismiss()
          }}
        >
          <header className="asset-document-heading">
            <h2 id="asset-write-title">{msg('assetWrite.review')}</h2>
            <button
              className="icon-button"
              disabled={busy}
              aria-label={msg('agentWorkspace.cancel')}
              onClick={() => props.onDismiss()}
            >
              <X size={18} />
            </button>
          </header>
          <div className="asset-document-body">
            <p className="asset-exposure-warning">{msg('assetWrite.reviewHelp')}</p>
            <p>
              {msg('lan.source')} · {review.request.profileName} · {msg(`assetWrite.state.${review.request.state}`)}
            </p>
            <strong>{review.request.name}</strong>
            <p>{review.request.reason}</p>
            {review.contentAvailable ? (
              <>
                <h3>{msg('assets.name')}</h3>
                <AssetDiff before={review.before?.name ?? ''} after={review.after.name} />
                <h3>{msg('assets.tags')}</h3>
                <AssetDiff
                  before={review.beforeTags.map((t) => t.name).join(', ')}
                  after={review.afterTags.map((t) => t.name).join(', ')}
                />
                <h3>{msg('assets.content')}</h3>
                <AssetDiff before={review.before?.markdown ?? ''} after={review.after.markdown} />
              </>
            ) : (
              <p>{msg('assetWrite.bodyCleared')}</p>
            )}
          </div>
          <footer className="asset-document-footer">
            <span />
            {review.request.state === 'awaiting_approval' ? (
              <>
                <button className="destructive-button" disabled={busy} onClick={() => void decide(false)}>
                  {msg('assetWrite.reject')}
                </button>
                <button className="credential-primary" disabled={busy} onClick={() => void decide(true)}>
                  {msg('assetWrite.approve')}
                </button>
              </>
            ) : (
              <button className="quiet-button" onClick={() => props.onDismiss()}>
                {msg('agentWorkspace.cancel')}
              </button>
            )}
          </footer>
        </Dialog>
      )}
    </>
  )
}
