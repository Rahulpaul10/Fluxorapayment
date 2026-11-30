import { ARC_CHAIN_ID, HOME_NETWORK, NETWORKS } from '@/config/networks'
import { useRpcHealth, type RpcStatus } from '@/hooks/useRpcHealth'
import { Card, ExplorerLink, Row, Spinner } from '@/components/ui'

const STATUS_TEXT: Record<RpcStatus, { text: string; tone: string }> = {
  checking: { text: 'Checking…', tone: 'text-slate-300' },
  online: { text: 'Online', tone: 'text-flux-green' },
  degraded: { text: 'Slow', tone: 'text-amber-300' },
  offline: { text: 'Not answering', tone: 'text-flux-pink' },
  'wrong-chain': { text: 'Wrong network answered', tone: 'text-flux-pink' },
}

/** The networks this app knows, and the live state of the home network. */
export function NetworkSettings() {
  const health = useRpcHealth()
  const state = STATUS_TEXT[health.status]
  return (
    <Card className="space-y-4">
      <div>
        <p className="label">Network</p>
        <h2 className="mt-1 font-display text-xl font-semibold text-white">{HOME_NETWORK.name} mainnet</h2>
        <p className="mt-1 text-sm text-slate-400">Arc is the home network: Send, Swap and Pay run here. Bridge moves USDC between Arc and the other networks.</p>
      </div>
      <div className="divide-y divide-white/5">
        <Row label="Status" value={health.status === 'checking' ? <Spinner /> : <span className={state.tone}>{state.text}</span>} />
        <Row label="Chain ID" value={String(ARC_CHAIN_ID)} mono />
        <Row label="Latest block" value={health.block === undefined ? '…' : health.block.toLocaleString()} mono />
        <Row label="Response time" value={health.latency === undefined ? '…' : `${health.latency} ms`} />
        <Row label="Gas token" value="USDC" />
        <Row label="RPC" value={`${health.host}${health.custom ? ' (custom)' : ''}`} mono />
        <Row label="Explorer" value={<ExplorerLink href={HOME_NETWORK.explorerUrl}>{new URL(HOME_NETWORK.explorerUrl).host}</ExplorerLink>} />
      </div>
      <div>
        <p className="label">Supported networks</p>
        <ul className="mt-1 divide-y divide-white/5">
          {NETWORKS.map((n) => (
            <li key={n.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: n.color }} />
                <span className="truncate font-semibold text-white">{n.name}</span>
              </span>
              <span className="shrink-0 text-xs text-slate-400">chain {n.id} · {n.isHome ? 'all features' : 'bridge only'}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}
