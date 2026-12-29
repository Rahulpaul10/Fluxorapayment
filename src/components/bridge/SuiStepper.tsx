import clsx from 'clsx'
import { Check, X } from 'lucide-react'
import { ARC_CHAIN_ID, explorerTx } from '@/config/networks'
import { suiTxUrl } from '@/config/sui'
import { ExplorerLink, Spinner } from '@/components/ui'
import type { SuiTransfer } from '@/lib/suiTransfers'

type State = 'waiting' | 'processing' | 'confirmed' | 'failed'
export interface SuiStep {
  key: 'approve' | 'burn' | 'attestation' | 'mint'
  label: string
  detail: string
  state: State
  href?: string
}

const TEXT: Record<State, string> = { waiting: 'Waiting', processing: 'Processing', confirmed: 'Confirmed', failed: 'Failed' }
const STYLE: Record<State, string> = {
  waiting: 'bg-white/5 text-slate-400',
  processing: 'bg-amber-300/15 text-amber-300',
  confirmed: 'bg-flux-green/15 text-flux-green',
  failed: 'bg-flux-pink/15 text-flux-pink',
}

const arcLink = (hash?: string) => (hash ? explorerTx(ARC_CHAIN_ID, hash) : undefined)
const suiLink = (digest?: string) => (digest ? suiTxUrl(digest) : undefined)

/**
 * The steps of a transfer, derived only from the stored record and the live phase. A step is "confirmed" only when its
 * own transaction (or Circle's attestation) is confirmed. Receiving on the destination is confirmed last of all.
 */
export function suiSteps(direction: SuiTransfer['direction'], t: SuiTransfer | undefined, phase: 'idle' | 'approving' | 'burning' | 'attesting' | 'minting'): SuiStep[] {
  const arcToSui = direction === 'arc-to-sui'
  const status = t?.status
  const burnDone = status === 'attesting' || status === 'ready-to-mint' || status === 'minting' || status === 'completed'
  const attestDone = status === 'ready-to-mint' || status === 'minting' || status === 'completed'
  const burnState: State = burnDone ? 'confirmed' : status === 'failed' && t?.failedAt === 'burn' ? 'failed' : status === 'burning' || phase === 'burning' ? 'processing' : 'waiting'
  const attState: State = attestDone ? 'confirmed' : status === 'failed' && t?.failedAt === 'attestation' ? 'failed' : status === 'attesting' ? 'processing' : 'waiting'
  const mintState: State = status === 'completed' ? 'confirmed' : status === 'minting' ? 'processing' : 'waiting'
  const burnHref = arcToSui ? arcLink(t?.id) : suiLink(t?.id)
  const mintHref = arcToSui ? suiLink(t?.mintRef) : arcLink(t?.mintRef)
  const steps: SuiStep[] = []
  if (arcToSui) {
    steps.push({ key: 'approve', label: 'Approve USDC', detail: 'On Arc, for exactly this amount', state: t || phase === 'burning' ? 'confirmed' : phase === 'approving' ? 'processing' : 'waiting' })
  }
  steps.push({ key: 'burn', label: `Burn on ${arcToSui ? 'Arc' : 'Sui'}`, detail: `USDC is burned on ${arcToSui ? 'Arc' : 'Sui'}`, state: burnState, href: burnHref })
  steps.push({ key: 'attestation', label: "Circle's attestation", detail: 'Circle signs the burn so it can be received', state: attState })
  steps.push({ key: 'mint', label: `Receive on ${arcToSui ? 'Sui' : 'Arc'}`, detail: `USDC is minted on ${arcToSui ? 'Sui' : 'Arc'}. Done only when this confirms`, state: mintState, href: mintHref })
  return steps
}

export function SuiStepper({ steps }: { steps: SuiStep[] }) {
  return (
    <ol className="space-y-2" aria-label="Transfer progress" data-testid="sui-steps">
      {steps.map((s, i) => (
        <li key={s.key} data-step={s.key} data-state={s.state} className="glass-inner flex items-center gap-3 rounded-2xl p-3">
          <span
            className={clsx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-bold',
              s.state === 'confirmed' && 'border-flux-green/40 bg-flux-green/15 text-flux-green',
              s.state === 'failed' && 'border-flux-pink/40 bg-flux-pink/15 text-flux-pink',
              s.state === 'processing' && 'border-[var(--a)]/50 bg-[var(--a)]/15 text-[var(--a)]',
              s.state === 'waiting' && 'border-white/10 bg-white/5 text-slate-400',
            )}
            aria-hidden="true"
          >
            {s.state === 'confirmed' ? <Check size={16} /> : s.state === 'failed' ? <X size={16} /> : s.state === 'processing' ? <Spinner className="!h-4 !w-4" /> : i + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white">{s.label}</p>
            <p className="truncate text-xs text-slate-400">{s.detail}</p>
            {s.href && s.href !== '#' && s.state === 'confirmed' && <ExplorerLink href={s.href}>View transaction</ExplorerLink>}
          </div>
          <span className={clsx('shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold', STYLE[s.state])}>{TEXT[s.state]}</span>
        </li>
      ))}
    </ol>
  )
}
