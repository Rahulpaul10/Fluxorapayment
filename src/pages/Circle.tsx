import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { usePublicClient } from 'wagmi'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import type { View } from '@/lib/router'
import { ARC_CHAIN_ID, explorerAddress } from '@/config/networks'
import { useRpcHealth } from '@/hooks/useRpcHealth'
import { INTEGRATIONS, STATUS_LABEL, type IntegrationStatus } from '@/lib/circleIntegrations'
import { ARC_TOKEN_MESSENGER, CCTP_DOMAINS } from '@/lib/cctpHistory'
import { checkUsdcCompliance } from '@/lib/circleUsdc'
import { USDC } from '@/lib/tokens'
import { shortAddr } from '@/lib/format'
import { PageTitle } from '@/components/ui'
import { IntegrationCard, StatusPill } from '@/components/circle/IntegrationCard'

const Fact = ({ label, children, testId }: { label: string; children: React.ReactNode; testId?: string }) => (
  <div className="glass-inner flex items-center justify-between gap-3 rounded-2xl px-3 py-2 text-xs">
    <span className="text-slate-400">{label}</span>
    <span className="min-w-0 truncate text-right font-semibold text-white" data-testid={testId}>{children}</span>
  </div>
)

/** Facts read from Arc right now, shown under the cards they belong to. Nothing here is typed in. */
function ArcFacts() {
  const h = useRpcHealth()
  const label = { checking: 'Checking', online: 'Online', degraded: 'Slow', offline: 'Unreachable', 'wrong-chain': 'Wrong chain' }[h.status]
  return (
    <div className="space-y-1.5" aria-label="Live Arc status">
      <Fact label="Network status" testId="hub-arc-status">{label}</Fact>
      <Fact label="Current block" testId="hub-arc-block">{h.block !== undefined ? h.block.toLocaleString() : 'reading…'}</Fact>
    </div>
  )
}

function UsdcFacts() {
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })
  const q = useQuery({ queryKey: ['hub-usdc-state'], enabled: Boolean(client), staleTime: 60_000, retry: 1, queryFn: () => (client ? checkUsdcCompliance(client, USDC.address, {}) : Promise.resolve({ status: 'unverified' as const })) })
  const state = !q.data ? 'reading…' : q.data.status === 'clear' ? 'Active (not paused)' : q.data.status === 'blocked' ? 'Paused by Circle' : 'Could not be read'
  return (
    <div className="space-y-1.5" aria-label="Live USDC contract">
      <Fact label="Contract on Arc">
        <a href={explorerAddress(ARC_CHAIN_ID, USDC.address)} target="_blank" rel="noopener noreferrer" className="font-mono underline underline-offset-2">{shortAddr(USDC.address, 6, 4)}</a>
      </Fact>
      <Fact label="Contract state" testId="hub-usdc-state">{state}</Fact>
    </div>
  )
}

function CctpFacts() {
  return (
    <div className="space-y-1.5" aria-label="CCTP on Arc">
      <Fact label="Arc CCTP domain">{CCTP_DOMAINS[ARC_CHAIN_ID]}</Fact>
      <Fact label="TokenMessenger V2">
        <a href={explorerAddress(ARC_CHAIN_ID, ARC_TOKEN_MESSENGER)} target="_blank" rel="noopener noreferrer" className="font-mono underline underline-offset-2">{shortAddr(ARC_TOKEN_MESSENGER, 6, 4)}</a>
      </Fact>
    </div>
  )
}

const ORDER: IntegrationStatus[] = ['live', 'testnet', 'needs-credentials', 'not-applicable', 'not-integrated']

export function Circle({ navigate }: { navigate: (v: View, search?: string) => void }) {
  const used = ORDER.filter((s) => INTEGRATIONS.some((i) => i.status === s))
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageTitle title="Circle integrations" subtitle="What FLUXORA really uses, and what it does not" />
      <section className="glass rounded-3xl p-4" aria-label="Status key">
        <p className="flex items-start gap-2 text-sm text-slate-300">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-flux-green" aria-hidden="true" />
          A card says Live only when the feature works in this app today. Circle offering a product does not make it Live here.
        </p>
        <ul className="mt-3 flex flex-wrap gap-2" data-testid="status-key">
          {used.map((s) => (
            <li key={s} className="flex items-center gap-2 text-xs text-slate-400">
              <StatusPill status={s} />
              <span>{INTEGRATIONS.filter((i) => i.status === s).length}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-500">
          Statuses in use: {used.map((s) => STATUS_LABEL[s]).join(', ')}. Testnet and Needs credentials are not used today because FLUXORA runs on Arc Mainnet and calls no Circle API that needs a key.
        </p>
      </section>
      <ul className="grid gap-3 md:grid-cols-2" data-testid="integration-list">
        {INTEGRATIONS.map((i) => (
          <IntegrationCard key={i.id} item={i} navigate={navigate} facts={i.id === 'arc' ? <ArcFacts /> : i.id === 'usdc' ? <UsdcFacts /> : i.id === 'cctp' ? <CctpFacts /> : undefined} />
        ))}
      </ul>
      <button type="button" onClick={() => navigate('universal')} className={clsx('surface-hero lift flex w-full items-center justify-between gap-3 rounded-3xl p-4 text-left')}>
        <span>
          <span className="block font-display text-base font-semibold text-white">Universal USDC Payments</span>
          <span className="text-xs text-slate-300">Move USDC to Arc with CCTP, then pay a saved merchant.</span>
        </span>
        <ArrowRight size={18} className="shrink-0 text-[var(--a)]" aria-hidden="true" />
      </button>
    </div>
  )
}
