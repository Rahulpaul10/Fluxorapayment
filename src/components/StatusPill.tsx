import { useId } from 'react'
import clsx from 'clsx'
import { RefreshCw } from 'lucide-react'
import { useArcContent } from '@/hooks/useArcContent'
import { useRpcHealth } from '@/hooks/useRpcHealth'
import { feedIsOld } from '@/lib/arcFeed'
import { fmtDate } from '@/content/arcContent'
import { HOME_NETWORK } from '@/config/networks'

const time = (iso: string) => new Date(iso).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
const dateTime = (iso: string) => new Date(iso).toLocaleString('en', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/**
 * The one status indicator for the whole app: network health plus how fresh the Arc content is.
 * The details (where the Arc feed came from, when its source pages were last read, the RPC) sit in a tooltip that
 * opens on hover and on keyboard focus, so no section needs its own "Live" or "Source feed" badge.
 */
export function StatusPill() {
  const { state, refreshing, refresh } = useArcContent()
  const rpc = useRpcHealth()
  const tipId = useId()

  const rpcBad = rpc.status === 'offline' || rpc.status === 'wrong-chain'
  const rpcSlow = rpc.status === 'degraded'
  const stamp = state.fetchedAt
  let dot = 'bg-flux-green'
  let text: string
  if (rpcBad) {
    dot = 'bg-flux-pink'
    text = rpc.status === 'wrong-chain' ? 'Wrong chain' : 'Network unreachable'
  } else if (state.origin === 'live' && stamp) {
    text = `${rpcSlow ? 'Slow' : 'Live'} · updated ${time(stamp)}`
    if (rpcSlow) dot = 'bg-amber-300'
  } else if (state.origin === 'cached') {
    dot = 'bg-amber-300'
    text = stamp ? `Cached · updated ${time(stamp)}` : 'Cached'
  } else if (rpc.status === 'checking' || refreshing) {
    dot = 'bg-slate-400'
    text = 'Connecting…'
  } else {
    dot = 'bg-slate-400'
    text = `Saved copy · ${fmtDate(state.builtAt)}`
  }

  const feedLine =
    state.origin === 'live'
      ? `Arc content received from the feed${stamp ? ` at ${dateTime(stamp)}` : ''}.`
      : state.origin === 'cached'
        ? `The live feed could not be reached, so this is the last copy this device received${stamp ? ` (${dateTime(stamp)})` : ''}.`
        : `No live feed has been received on this device yet. Showing the copy built into the app (${fmtDate(state.builtAt)}).`

  return (
    <div className="group relative" data-testid="status-pill" data-source={state.origin}>
      <button
        type="button"
        aria-describedby={tipId}
        className="glass flex min-h-[44px] items-center gap-2 rounded-full px-3.5 text-[13px] font-medium text-white"
      >
        <span className={clsx('relative h-2 w-2 shrink-0 rounded-full', dot, dot === 'bg-flux-green' && 'dot-live')} aria-hidden="true" />
        <span className="max-xl:hidden">{text}</span>
        <span className="xl:hidden max-sm:sr-only">{text.split(' · ')[0]}</span>
      </button>
      <div
        id={tipId}
        role="tooltip"
        className="glass invisible absolute right-0 top-[calc(100%+8px)] z-50 w-80 max-w-[calc(100vw-2rem)] translate-y-1 rounded-2xl bg-navy-800 p-4 text-left text-xs opacity-0 shadow-card transition duration-150 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100"
      >
        <p className="label !text-[10px]">Status</p>
        <p className="mt-1 text-sm font-semibold text-white">{text}</p>
        <dl className="mt-3 space-y-2 text-slate-300">
          <div>
            <dt className="font-semibold text-white">Arc network</dt>
            <dd>
              {HOME_NETWORK.name} RPC ({rpc.host || 'checking'}): {rpc.status === 'online' ? 'online' : rpc.status === 'degraded' ? 'slow' : rpc.status === 'checking' ? 'checking' : rpc.status === 'wrong-chain' ? 'serving a different chain' : 'unreachable'}
              {rpc.latency !== undefined ? ` · ${rpc.latency} ms` : ''}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-white">Source feed</dt>
            <dd>{feedLine}</dd>
            <dd>Source feed last read Arc's sites {dateTime(state.builtAt)}.{feedIsOld(state.builtAt) ? ' That is a while ago.' : ''}</dd>
            {state.error && state.origin !== 'live' && <dd className="text-amber-200">{state.error}</dd>}
          </div>
        </dl>
        {state.origin !== 'live' && (
          <button type="button" onClick={refresh} disabled={refreshing} className="btn-ghost mt-3 !min-h-[40px] w-full text-xs" data-testid="feed-retry">
            <RefreshCw size={13} className={clsx(refreshing && 'animate-spin')} aria-hidden="true" /> {refreshing ? 'Updating…' : 'Try the feed again'}
          </button>
        )}
      </div>
    </div>
  )
}
