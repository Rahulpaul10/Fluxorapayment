import clsx from 'clsx'
import { ExternalLink, Radio } from 'lucide-react'
import { useRpcHealth, type RpcStatus } from '@/hooks/useRpcHealth'
import { ARC_CHAIN_ID, HOME_NETWORK } from '@/config/networks'
import { useArcContent } from '@/hooks/useArcContent'
import { CopyIconButton } from '@/components/CopyIconButton'
import { Reveal } from '@/components/fx/Reveal'
import { SectionHeader } from './SectionHeader'

const STATUS: Record<RpcStatus, { dot: string; label: string }> = {
  checking: { dot: 'bg-slate-400', label: 'Checking' },
  online: { dot: 'bg-flux-green', label: 'Online' },
  degraded: { dot: 'bg-amber-300', label: 'Slow' },
  offline: { dot: 'bg-flux-pink', label: 'Unreachable' },
  'wrong-chain': { dot: 'bg-flux-pink', label: 'Wrong chain' },
}

/** The public endpoint Arc's documentation lists for mainnet (https://docs.arc.io/arc/references/rpc-endpoints). */
export const OFFICIAL_MAINNET_RPC = 'https://rpc.mainnet.arc.io'

function Item({ label, children, testId, index }: { label: string; children: React.ReactNode; testId?: string; index: number }) {
  return (
    <Reveal index={index}>
      <div className="glass h-full min-w-0 rounded-3xl p-5">
        <dt className="label !text-[11px]">{label}</dt>
        <dd className="mt-2 min-w-0 break-words text-lg font-semibold text-white" data-testid={testId}>{children}</dd>
      </div>
    </Reveal>
  )
}

export function NetworkInfo() {
  const h = useRpcHealth()
  const { state } = useArcContent()
  // Arc's documented public endpoint, from the feed; the constant is only the fallback when the feed has no RPC section
  const publicRpc = state.content.rpc?.mainnetPrimary ?? OFFICIAL_MAINNET_RPC
  const s = STATUS[h.status]
  const idOk = h.servedChain === ARC_CHAIN_ID
  return (
    <section id="network" aria-labelledby="net-h" className="scroll-mt-28 space-y-8">
      <Reveal className="flex flex-wrap items-end justify-between gap-4">
        <SectionHeader id="net-h" icon={Radio} title="Arc network" />
        <span className="glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium text-white" role="status" aria-label={`Arc network ${s.label}`}>
          <span className={clsx('relative h-2 w-2 rounded-full', s.dot, h.status === 'online' && 'dot-live')} aria-hidden="true" /> {s.label}
        </span>
      </Reveal>
      <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <Item index={0} label="Network">Arc Mainnet</Item>
        <Item index={1} label="Chain ID" testId="explore-chain-id">
          <span className="inline-flex flex-wrap items-center gap-2">
            {ARC_CHAIN_ID}
            <CopyIconButton value={String(ARC_CHAIN_ID)} label="Copy chain ID" />
          </span>
          <span className="mt-1 block text-xs font-normal text-slate-400">
            {h.servedChain === undefined ? 'checking the RPC…' : idOk ? 'the RPC reports the same chain' : `the RPC reports ${h.servedChain}`}
          </span>
        </Item>
        <Item index={2} label="Current block" testId="explore-block">
          {h.block !== undefined ? h.block.toLocaleString() : <span className="skeleton inline-block h-6 w-28 align-middle" role="status" aria-busy="true" aria-label="Loading" />}
        </Item>
        <Item index={3} label="Gas token">
          USDC<span className="mt-1 block text-xs font-normal text-slate-400">6 decimals as a token, 18 as native gas</span>
        </Item>
        <Item index={4} label="RPC used by this app">
          <span className="break-all font-mono text-sm">{h.host || '—'}</span>
          <span className="mt-1 block text-xs font-normal text-slate-400">{h.latency !== undefined ? `${h.latency} ms` : ''}{h.custom ? ' · custom endpoint' : ''}</span>
        </Item>
        <Item index={5} label="Arc's public RPC">
          <span className="inline-flex max-w-full items-center gap-2">
            <span className="break-all font-mono text-sm" data-testid="official-rpc">{publicRpc}</span>
            <CopyIconButton value={publicRpc} label="Copy RPC URL" />
          </span>
        </Item>
      </dl>
      <Reveal className="flex flex-wrap gap-3">
        <a href={HOME_NETWORK.explorerUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost !min-h-[44px] gap-1.5 text-sm"><ExternalLink size={15} aria-hidden="true" /> Arc Explorer</a>
        {state.content.docs.network.slice(0, 3).map((d) => (
          <a key={d.url} href={d.url} target="_blank" rel="noopener noreferrer" className="btn-ghost !min-h-[44px] gap-1.5 text-sm"><ExternalLink size={15} aria-hidden="true" /> {d.title}</a>
        ))}
      </Reveal>
    </section>
  )
}
