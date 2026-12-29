import { useEffect, useState } from 'react'
import type { KnowledgeReview } from '../../../shared/knowledge'
import type { AssetWriteReview } from '../../../shared/assets'

export interface ReviewProps {
  targetId: string
  onDismiss: () => void
  onRefresh: () => Promise<void>
}

// Mounted with a key per request. Only an open, pending review needs a live preview.
export function useWriteReview<T extends AssetWriteReview | KnowledgeReview>(
  { targetId, onRefresh }: ReviewProps,
  load: (id: string) => Promise<T>,
  submit: (id: string, approve: boolean) => Promise<unknown>,
) {
  const [review, setReview] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const state = review?.request.state
  useEffect(() => {
    if (busy || (state && state !== 'awaiting_approval')) return
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const next = await load(targetId)
        if (disposed) return
        if (state !== next.request.state) setReview(next)
        if (next.request.state === 'awaiting_approval') timer = setTimeout(refresh, 3000)
      } catch (e) {
        if (!disposed) {
          setReview(null)
          setError((e as Error).message)
        }
      }
    }
    if (state) timer = setTimeout(refresh, 3000)
    else void refresh()
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [targetId, state, busy, load])
  async function decide(approve: boolean) {
    if (busy || state !== 'awaiting_approval') return
    setBusy(true)
    try {
      await submit(targetId, approve)
      setReview(await load(targetId))
      await onRefresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { review, error, busy, decide, setError }
}
