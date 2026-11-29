import clsx from 'clsx'
import type { FeedState } from '@/lib/arcFeed'
import { feedIsOld } from '@/lib/arcFeed'
import { fmtDate } from '@/content/arcContent'

const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/**
 * Where the Arc content on screen came from, and when. Three honest states: live (received just now), cached (the
 * live feed could not be reached, so the last good copy stays up) and built-in (nothing has ever been received).
 */
export function FeedStatus({ state, refreshing, onRetry }: { state: FeedState; refreshing: boolean; onRetry?: () => void }) {
  const { origin } = state
  const label = origin === 'live' ? 'Live' : origin === 'cached' ? 'Cached' : 'Built-in copy'
  const detail =
    origin === 'built-in'
      ? `retrieved ${fmtDate(state.builtAt)}`
      : state.fetchedAt
        ? `updated ${fmtDateTime(state.fetchedAt)}`
        : ''
  const old = origin !== 'built-in' && feedIsOld(state.builtAt)
  const title =
    origin === 'live'
      ? `Received from the Arc feed at ${state.fetchedAt ? fmtDateTime(state.fetchedAt) : 'just now'}. The feed itself read Arc's sites at ${fmtDateTime(state.builtAt)}.`
      : origin === 'cached'
        ? `The live feed could not be reached, so this is the last copy this device received (${state.fetchedAt ? fmtDateTime(state.fetchedAt) : 'earlier'}). ${state.error ?? ''}`
        : `No live feed has been received on this device yet, so this is the copy built into the app (${fmtDate(state.builtAt)}). ${state.error ?? ''}`
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-testid="feed-status">
      <span className="pill !text-[11px]" data-source={origin} title={title}>
        <span className={clsx('relative h-1.5 w-1.5 rounded-full', origin === 'live' ? 'bg-flux-green dot-live' : origin === 'cached' ? 'bg-amber-300' : 'bg-slate-400')} />
        {label}
        {detail ? ` · ${detail}` : ''}
        {refreshing ? ' · updating…' : ''}
      </span>
      {origin !== 'live' && onRetry && !refreshing && (
        <button type="button" onClick={onRetry} className="min-h-[32px] px-1 text-[11px] font-semibold text-[var(--a)] underline underline-offset-2" data-testid="feed-retry">
          Retry
        </button>
      )}
      {old && (
        <span className="text-[11px] text-amber-200" data-testid="feed-old">
          Source feed last read Arc {fmtDateTime(state.builtAt)}
        </span>
      )}
    </span>
  )
}
