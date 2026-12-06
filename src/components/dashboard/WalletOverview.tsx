import { ConnectKitButton } from 'connectkit'
import { useAccount } from 'wagmi'
import { Plug, Wallet } from 'lucide-react'
import { useValuedBalances } from '@/hooks/useValuedBalances'
import { useHistoryRows } from '@/hooks/useHistoryRows'
import { useArcWallet } from '@/hooks/useWallet'
import { fmtUsd } from '@/lib/format'
import { USDC } from '@/lib/tokens'
import type { View } from '@/lib/router'
import { Card, ExplorerLink, Notice } from '@/components/ui'
import { WalletIdentity } from '@/components/WalletIdentity'
import { AssetCard } from '@/components/AssetCard'
import { ArcNetworkCard, GasInsight } from '@/components/ArcStatusCards'
import { ActivityTimeline } from '@/components/ActivityTimeline'
import { Reveal } from '@/components/fx/Reveal'
import { SectionHeader } from '@/components/explore/SectionHeader'
import { ARC_CHAIN_ID, explorerAddress } from '@/config/networks'

type Navigate = (v: View, search?: string) => void

/** Everything that needs a connected wallet: balance, assets, network and gas, recent activity. Only mounted when connected. */
function ConnectedOverview({ address, navigate }: { address: `0x${string}`; navigate: Navigate }) {
  const { onArc, switchToArc } = useArcWallet()
  const { rows: assets, total, unpriced, unreadable, loading, pricesLoading, refetch: refetchBalances } = useValuedBalances()
  const { rows, transfers } = useHistoryRows()
  return (
    <div className="space-y-5">
      {!onArc && (
        <Notice tone="warn" action={<button className="btn-ghost !min-h-[44px]" onClick={() => void switchToArc()}>Switch to Arc</button>}>
          Your wallet is not on Arc mainnet. Balances below are Arc balances.
        </Notice>
      )}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="space-y-5">
          {/* The balance is the one dominant object: wallet identity above it, nothing between it and the assets below */}
          <section className="surface-hero soft-glow rounded-3xl p-5" aria-label="Wallet balance">
            <WalletIdentity address={address} />
            <div className="mt-5 pb-1 text-center">
              <p className="label">Total balance</p>
              <p className="mt-1.5 break-words font-display text-5xl font-bold tracking-[-0.04em] text-white tabular sm:text-6xl" data-testid="total-balance">
                {loading ? <span className="skeleton inline-block h-12 w-48 align-middle" aria-busy="true" aria-label="Loading balance" /> : unreadable ? <>—</> : <>${fmtUsd(total, USDC.decimals)}</>}
              </p>
              <p className="mt-1 text-sm text-slate-400">USDC value of your Arc assets</p>
              {unreadable && (
                <p className="mt-1 text-xs text-amber-200" role="status">
                  Some balances could not be read right now (the network is busy). Trying again automatically.{' '}
                  <button className="min-h-[44px] px-1 font-semibold underline" onClick={() => void refetchBalances()}>
                    Retry now
                  </button>
                </p>
              )}
              {unpriced.length > 0 && <p className="mt-1 text-xs text-amber-200">No live price for {unpriced.map((u) => u.token.symbol).join(', ')}. Held, but not in the total.</p>}
            </div>
          </section>
          <section aria-labelledby="assets-title">
            <h3 id="assets-title" className="label mb-2 px-1">Assets</h3>
            <ul className="space-y-2.5">
              {assets.map((r) => (
                <AssetCard key={r.token.address} row={r} pricesLoading={pricesLoading} navigate={navigate} />
              ))}
            </ul>
          </section>
        </div>
        <div className="space-y-5">
          <Card className="!p-4">
            <div className="flex items-center justify-between px-1 pb-1">
              <h3 className="label">Recent activity</h3>
              <button className="-my-2 min-h-[44px] px-1 text-sm font-medium text-[var(--g2)] hover:brightness-125" onClick={() => navigate('history')}>
                View all
              </button>
            </div>
            <ActivityTimeline rows={rows} loading={transfers.isLoading} limit={5} onOpenTx={(hash, chainId) => navigate('tx', `?hash=${hash}&chain=${chainId}`)} empty="No activity in the recent blocks scanned. Older history is on the History page." />
            <div className="border-t border-white/5 px-1 pt-1">
              <ExplorerLink href={explorerAddress(ARC_CHAIN_ID, address)}>View on Arc Explorer</ExplorerLink>
            </div>
          </Card>
          {/* Network and gas: both read from Arc */}
          <div className="grid gap-4 sm:grid-cols-2">
            <ArcNetworkCard />
            <GasInsight rows={rows} />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <button className="glass lift rounded-2xl p-4 text-left" onClick={() => navigate('analytics')}>
          <p className="label">Portfolio</p>
          <p className="mt-1 font-display text-base font-semibold text-white">Analytics</p>
          <p className="mt-0.5 text-sm text-slate-400">Counts, volume, fees</p>
        </button>
        <button className="glass lift rounded-2xl p-4 text-left" onClick={() => navigate('bridges')}>
          <p className="label">CCTP</p>
          <p className="mt-1 font-display text-base font-semibold text-white">Bridge history</p>
          <p className="mt-0.5 text-sm text-slate-400">Verified transfers</p>
        </button>
      </div>
    </div>
  )
}

/** Balances and recent activity with a wallet connected; a short Connect wallet prompt without one. */
export function WalletOverview({ navigate }: { navigate: Navigate }) {
  const { isConnected, address } = useAccount()
  return (
    <section id="balances" aria-labelledby="balances-h" className="scroll-mt-28 space-y-6">
      <Reveal>
        <SectionHeader id="balances-h" title="Balances and activity" />
      </Reveal>
      {isConnected && address ? (
        <ConnectedOverview address={address} navigate={navigate} />
      ) : (
        <Reveal>
          <div className="glass flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5 sm:p-6" data-testid="connect-prompt">
            <div className="flex items-center gap-4">
              <span className="badge-grad flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[var(--g2)]"><Wallet size={22} aria-hidden="true" /></span>
              <p className="text-[15px] text-slate-300">Connect a wallet to see your balances and recent activity.</p>
            </div>
            <ConnectKitButton.Custom>
              {({ show, isConnecting }) => (
                <button type="button" className="btn-primary !min-h-[48px] px-6" onClick={show} disabled={isConnecting}>
                  <Plug size={17} aria-hidden="true" /> {isConnecting ? 'Connecting…' : 'Connect wallet'}
                </button>
              )}
            </ConnectKitButton.Custom>
          </div>
        </Reveal>
      )}
    </section>
  )
}
