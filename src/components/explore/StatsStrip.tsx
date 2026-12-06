import type { ReactNode } from 'react'
import { useRpcHealth } from '@/hooks/useRpcHealth'
import { useArcContent } from '@/hooks/useArcContent'
import { ARC_CHAIN_ID } from '@/config/networks'
import { CountUp } from '@/components/fx/CountUp'
import { CopyIconButton } from '@/components/CopyIconButton'
import { OFFICIAL_MAINNET_RPC } from './NetworkInfo'

function Stat({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="min-w-0 px-5 py-4 sm:px-6">
      <p className="label !text-[11px]">{label}</p>
      <div className="mt-1.5 flex min-h-[36px] items-center gap-2 font-display text-[1.6rem] font-bold leading-none tracking-[-0.03em] text-white" data-testid={testId}>
        {children}
      </div>
    </div>
  )
}

const Skeleton = ({ w = 'w-28' }: { w?: string }) => <span className={`skeleton inline-block h-7 ${w}`} role="status" aria-busy="true" aria-label="Loading" />

/**
 * Live numbers from the Arc RPC this app uses: block, chain ID, gas token and latency, with the two RPC addresses
 * underneath (the endpoint in use and Arc's public one), each with a copy button.
 */
export function StatsStrip() {
  const h = useRpcHealth()
  const { state } = useArcContent()
  // Arc's documented public endpoint, from the feed; the constant is only the fallback when the feed has no RPC section
  const publicRpc = state.content.rpc?.mainnetPrimary ?? OFFICIAL_MAINNET_RPC
  const idOk = h.servedChain === ARC_CHAIN_ID
  return (
    <section aria-label="Live Arc network numbers" className="glass overflow-hidden rounded-3xl">
      <div className="grid grid-cols-2 divide-white/10 max-lg:divide-y lg:grid-cols-4 lg:divide-x">
        <Stat label="Current block" testId="stat-block">
          {h.block !== undefined ? <CountUp value={Number(h.block)} /> : <Skeleton />}
        </Stat>
        <Stat label="Chain ID" testId="stat-chain">
          <CountUp value={ARC_CHAIN_ID} format={(n) => String(Math.round(n))} />
          <CopyIconButton value={String(ARC_CHAIN_ID)} label="Copy chain ID" />
        </Stat>
        <Stat label="Gas token">
          <span>USDC</span>
        </Stat>
        <Stat label="RPC latency" testId="stat-latency">
          {h.latency !== undefined ? (
            <span className="inline-flex items-baseline gap-1">
              <CountUp value={h.latency} />
              <span className="text-sm font-medium text-slate-400">ms</span>
            </span>
          ) : (
            <Skeleton w="w-20" />
          )}
        </Stat>
      </div>
      <dl className="grid gap-x-8 gap-y-2 border-t border-white/10 px-5 py-3 text-sm sm:px-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <dt className="text-slate-400">RPC used by this app</dt>
          <dd className="min-w-0 break-all font-mono text-[13px] text-white">
            {h.host || '—'}
            {h.custom ? <span className="font-sans text-xs text-slate-400"> · custom endpoint</span> : null}
          </dd>
          <dd className="text-xs text-slate-400" data-testid="rpc-chain-check">
            {h.servedChain === undefined ? 'checking the RPC…' : idOk ? 'the RPC reports the same chain' : `the RPC reports ${h.servedChain}`}
          </dd>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <dt className="text-slate-400">Arc public RPC</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 break-all font-mono text-[13px] text-white" data-testid="official-rpc">{publicRpc}</span>
            <CopyIconButton value={publicRpc} label="Copy RPC URL" />
          </dd>
        </div>
      </dl>
    </section>
  )
}
