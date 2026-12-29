import { useMemo, useState } from 'react'
import { ConnectKitButton } from 'connectkit'
import { useAccount, useSwitchChain } from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import { Amount } from '@/onchain-money'
import { ARC_CHAIN_ID, NETWORKS, asChainId } from '@/config/networks'
import { ARC_DOMAIN, MIN_ARC_USDC_FOR_GAS, SUI_CCTP, SUI_DOMAIN } from '@/config/sui'
import { shortAddr, fmtToken } from '@/lib/format'
import { fetchStandardFee } from '@/lib/irisV2'
import { suiRoute, type RouteEnd } from '@/lib/suiCctp'
import { checkArcRecipient, checkSuiRecipient } from '@/lib/bridgeAddress'
import { USDC } from '@/lib/tokens'
import type { View } from '@/lib/router'
import { useSuiBridge } from '@/hooks/useSuiBridge'
import { Card, Notice, PageTitle, Row, Spinner, TokenIcon } from '@/components/ui'
import { NetworkLogo } from '@/components/NetworkLogo'
import { useSuiWallet } from './suiWallet'
import { SuiStepper, suiSteps } from './SuiStepper'

const NAME: Record<RouteEnd, string> = { arc: 'Arc', sui: 'Sui' }
const GAS: Record<RouteEnd, string> = { arc: 'USDC', sui: 'SUI' }

/** A From/To selector in the bridge's existing style. Only Arc <-> Sui is possible here; choosing another network leaves this panel. */
function SidePick({ label, side, onPickEvm }: { label: string; side: RouteEnd; onPickEvm: (id: number) => void }) {
  const others = NETWORKS.filter((n) => n.id !== ARC_CHAIN_ID)
  return (
    <div className="glass-inner rounded-2xl p-4">
      <label className="label" htmlFor={`sui-net-${label}`}>{label}</label>
      <select
        id={`sui-net-${label}`}
        value={side}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (Number.isFinite(v)) onPickEvm(v)
        }}
        className="field mt-2 !bg-navy-900"
      >
        <option value={side}>{NAME[side]}</option>
        {side === 'sui' ? others.map((n) => <option key={n.id} value={n.id}>{n.name}</option>) : others.map((n) => <option key={n.id} value={n.id} disabled>{n.name} (not available with Sui)</option>)}
      </select>
      <p className="mt-2 flex items-center gap-2 text-xs text-slate-400">
        <NetworkLogo network={NAME[side]} size={18} /> {NAME[side]} Mainnet · gas token {GAS[side]}
      </p>
    </div>
  )
}

function ArcWalletChip() {
  const { address, chainId } = useAccount()
  const { switchChainAsync, isPending } = useSwitchChain()
  return (
    <ConnectKitButton.Custom>
      {({ show }) => (
        <div className="glass-inner flex items-center gap-3 rounded-2xl p-3" data-testid="arc-wallet">
          <NetworkLogo network="Arc" size={26} />
          <div className="min-w-0 flex-1">
            <p className="label">Arc wallet</p>
            <p className="truncate font-mono text-sm text-white">{address ? shortAddr(address) : 'Not connected'}</p>
          </div>
          {address && chainId !== ARC_CHAIN_ID ? (
            <button className="btn-ghost !min-h-[40px] px-3 text-sm" disabled={isPending} onClick={() => void switchChainAsync({ chainId: asChainId(ARC_CHAIN_ID) }).catch(() => toast.error('Could not switch to Arc.'))}>
              {isPending ? 'Check wallet…' : 'Switch to Arc'}
            </button>
          ) : (
            <button className="btn-ghost !min-h-[40px] px-3 text-sm" onClick={() => show?.()}>{address ? 'Switch wallet' : 'Connect'}</button>
          )}
        </div>
      )}
    </ConnectKitButton.Custom>
  )
}

function SuiWalletChip() {
  const sui = useSuiWallet()
  return (
    <div className="glass-inner flex items-center gap-3 rounded-2xl p-3" data-testid="sui-wallet">
      <NetworkLogo network="Sui" size={26} />
      <div className="min-w-0 flex-1">
        <p className="label">Sui wallet{sui.walletName ? ` · ${sui.walletName}` : ''}</p>
        <p className="truncate font-mono text-sm text-white">{sui.address ? shortAddr(sui.address) : 'Not connected'}</p>
      </div>
      <sui.ConnectControl />
    </div>
  )
}

export default function SuiBridgePanel({ initialFrom = 'arc', onPickEvm, navigate }: { initialFrom?: RouteEnd; onPickEvm: (from: number, to: number) => void; navigate?: (v: View, search?: string) => void }) {
  const sui = useSuiWallet()
  const { address: arcAddress, chainId } = useAccount()
  const engine = useSuiBridge()
  const [from, setFrom] = useState<RouteEnd>(initialFrom)
  const to: RouteEnd = from === 'arc' ? 'sui' : 'arc'
  const route = suiRoute(from, to)
  const [amount, setAmount] = useState('')
  const [useWallet, setUseWallet] = useState(true)
  const [other, setOther] = useState('')
  // What was on screen when Review was pressed. If anything changes afterwards (amount, recipient, a switched wallet account),
  // the review closes by itself and the tick box resets, so a confirmation always applies to exactly what is shown.
  const [reviewedKey, setReviewedKey] = useState<string>()
  const [ack, setAck] = useState(false)
  const onArc = chainId === ARC_CHAIN_ID
  const t = engine.active
  const busy = engine.phase !== 'idle'

  const bal = useQuery({
    queryKey: ['sui-bridge-balance', from, from === 'arc' ? arcAddress : sui.address],
    enabled: Boolean(from === 'arc' ? arcAddress : sui.address),
    refetchInterval: 20_000,
    retry: 1,
    queryFn: () => (from === 'arc' ? engine.arcUsdcBalance() : sui.getBalance(SUI_CCTP.usdcType)),
  })
  const fee = useQuery({ queryKey: ['sui-bridge-fee', from], retry: 1, staleTime: 60_000, queryFn: () => fetchStandardFee(from === 'arc' ? ARC_DOMAIN : SUI_DOMAIN, from === 'arc' ? SUI_DOMAIN : ARC_DOMAIN) })

  // Funds on Arc also pay for Arc gas, so a little is kept back from Max.
  const spendable = bal.data === undefined ? undefined : from === 'arc' ? (bal.data > MIN_ARC_USDC_FOR_GAS ? bal.data - MIN_ARC_USDC_FOR_GAS : 0n) : bal.data
  const parsed = useMemo(() => {
    if (!amount) return { raw: undefined, error: undefined }
    try {
      const a = Amount.parse(amount, USDC.decimals)
      if (!a.isPositive()) return { error: 'Amount must be greater than zero.' }
      if (spendable !== undefined && a.raw > spendable) return { error: from === 'arc' ? 'Insufficient USDC on Arc (a little is kept for network fees).' : 'Insufficient USDC on Sui.' }
      return { raw: a.raw }
    } catch {
      return { error: 'Enter a number with up to 6 decimals.' }
    }
  }, [amount, spendable, from])

  const walletDest = to === 'arc' ? arcAddress : sui.address
  const recipientText = useWallet ? (walletDest ?? '') : other
  const recipientCheck = recipientText ? (to === 'arc' ? checkArcRecipient(recipientText) : checkSuiRecipient(recipientText)) : undefined
  const recipientOk = recipientCheck?.ok ? recipientCheck.address : undefined
  const feeOk = fee.data?.ok === true && fee.data.standardFeeBps === 0
  const feeProblem = fee.isError ? "Circle's fee service could not be reached." : fee.data && !fee.data.ok ? fee.data.message : fee.data?.ok && fee.data.standardFeeBps !== 0 ? 'Circle now lists a fee for Standard Transfers here, so this route is paused.' : undefined
  const ready = Boolean(route && parsed.raw && recipientOk && feeOk && arcAddress && sui.address && onArc && !busy && !t)
  const liveKey = route && parsed.raw && recipientOk ? `${route.direction}|${parsed.raw.toString()}|${recipientOk}|${arcAddress ?? ''}|${sui.address ?? ''}` : undefined
  // Any change to what a review covers closes it and clears the tick, even if the values later return to what they were.
  const [seenKey, setSeenKey] = useState(liveKey)
  if (seenKey !== liveKey) {
    setSeenKey(liveKey)
    setReviewedKey(undefined)
    setAck(false)
  }
  const reviewing = liveKey !== undefined && reviewedKey === liveKey
  const setReviewing = (on: boolean) => {
    setReviewedKey(on ? liveKey : undefined)
    setAck(false)
  }
  const sameAsWallet = recipientOk && walletDest && recipientOk.toLowerCase() === walletDest.toLowerCase()

  const steps = suiSteps(route?.direction ?? 'arc-to-sui', t, engine.phase)
  const unfinished = engine.transfers.filter((x) => (x.status === 'burning' || x.status === 'attesting' || x.status === 'ready-to-mint' || x.status === 'minting') && x.id !== t?.id)
  const flip = () => { setFrom(to); setAmount(''); setReviewing(false) }
  const newTransfer = () => { engine.reset(); setAmount(''); setReviewing(false) }

  const confirm = () => {
    if (!route || !parsed.raw || !recipientOk || !ack || !reviewing) return
    setReviewing(false)
    void engine.start({ direction: route.direction, amount: parsed.raw, recipient: recipientOk })
  }

  return (
    <>
      <PageTitle title="Bridge" subtitle="Move USDC between Arc and Sui with Circle CCTP. Only networks officially supported by Circle are listed." />
      <div data-testid="sui-panel">
      <Card className="mx-auto max-w-xl space-y-4">
        <Notice tone="warn">Mainnet. Bridging burns USDC on the source network and mints it on the destination. It cannot be undone.</Notice>

        <SidePick label="From" side={from} onPickEvm={(id) => onPickEvm(from === 'sui' ? id : ARC_CHAIN_ID, from === 'sui' ? ARC_CHAIN_ID : id)} />
        <div className="relative z-10 -my-6 flex justify-center">
          <button onClick={flip} disabled={busy || Boolean(t)} className="rounded-xl border border-white/10 bg-navy-800 p-2.5 text-[var(--a)] shadow-cyan hover:bg-navy-700 disabled:opacity-40" aria-label="Swap direction">
            <ArrowDown size={18} />
          </button>
        </div>
        <SidePick label="To" side={to} onPickEvm={(id) => onPickEvm(to === 'sui' ? ARC_CHAIN_ID : id, to === 'sui' ? id : ARC_CHAIN_ID)} />

        <div className="grid gap-3 sm:grid-cols-2">
          <ArcWalletChip />
          <SuiWalletChip />
        </div>

        {!t && (
          <>
            <div className="glass-inner rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <label className="label" htmlFor="sui-amt">Amount</label>
                <button className="-my-3.5 py-3.5 text-xs font-semibold text-[var(--a)]" onClick={() => spendable !== undefined && setAmount(Amount.fromRaw(spendable, USDC.decimals).toString())}>
                  Balance {bal.data === undefined ? '—' : fmtToken(bal.data, USDC.decimals)} · Max
                </button>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <input id="sui-amt" inputMode="decimal" className="min-w-0 flex-1 bg-transparent font-display text-3xl font-semibold text-white outline-none placeholder:text-slate-600 tabular" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/,/g, '.'))} />
                <span className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 font-semibold"><TokenIcon token={USDC} size={22} /> USDC</span>
              </div>
              {parsed.error && <p className="mt-2 text-sm text-flux-pink">{parsed.error}</p>}
            </div>

            <div>
              <p className="label mb-2">Transfer mode</p>
              <div className="glass-inner flex items-center justify-between rounded-2xl p-3 text-sm" data-testid="sui-mode">
                <span className="font-semibold text-white">Standard Transfer</span>
                <span className="text-xs text-slate-400">The only mode Circle supports for Arc ↔ Sui</span>
              </div>
            </div>

            <div>
              <p className="label mb-2">Recipient on {NAME[to]}</p>
              <div className="flex gap-2 text-sm" role="radiogroup" aria-label="Recipient">
                <button role="radio" aria-checked={useWallet} className={`btn-ghost !min-h-[40px] flex-1 ${useWallet ? 'border-[var(--a)]' : ''}`} onClick={() => setUseWallet(true)}>My connected {NAME[to]} wallet</button>
                <button role="radio" aria-checked={!useWallet} className={`btn-ghost !min-h-[40px] flex-1 ${!useWallet ? 'border-[var(--a)]' : ''}`} onClick={() => setUseWallet(false)}>Another address</button>
              </div>
              {useWallet ? (
                <p className="mt-2 break-all font-mono text-xs text-slate-300">{walletDest ?? `Connect your ${NAME[to]} wallet, or choose Another address.`}</p>
              ) : (
                <input aria-label={`${NAME[to]} recipient address`} className="field mt-2 font-mono text-sm" placeholder={to === 'sui' ? '0x… (64 hex characters)' : '0x… (40 hex characters)'} value={other} onChange={(e) => setOther(e.target.value.trim())} spellCheck={false} />
              )}
              {recipientCheck && !recipientCheck.ok && <p className="mt-1.5 text-sm text-flux-pink">{recipientCheck.error}</p>}
            </div>

            {route && (
              <div className="glass-inner rounded-2xl p-4" data-testid="sui-route">
                <p className="label mb-1">Route details</p>
                <div className="divide-y divide-white/5">
                  <Row label="Route" value={`${NAME[from]} → Circle CCTP V2 → ${NAME[to]}`} />
                  <Row label="Mode" value="Standard (free)" />
                  <Row label="Circle protocol fee" value={fee.isFetching && !fee.data ? '…' : feeOk ? '0 USDC (live from Circle)' : 'unavailable'} />
                  <Row label="You receive" value={parsed.raw ? `${Amount.fromRaw(parsed.raw, USDC.decimals).toString()} USDC` : '—'} />
                  <Row label={`Gas on ${NAME[from]}`} value={`Paid in ${GAS[from]} by your wallet (shown when you sign)`} />
                  <Row label={`Gas on ${NAME[to]}`} value={`You submit the receive step, paid in ${GAS[to]}`} />
                  <Row label="Timing" value="Source finality about 0.5 s (Circle). Attestation time varies; live status is shown." />
                </div>
              </div>
            )}
            {feeProblem && <Notice tone="error">{feeProblem} The bridge stays off until the fee is verified. Nothing was sent.</Notice>}
            {!arcAddress || !sui.address ? <Notice tone="info">Connect both your Arc wallet and your Sui wallet. One signs the burn, the other signs the receive step.</Notice> : null}
            {engine.error && <Notice tone="error">{engine.error}</Notice>}

            {!reviewing ? (
              <button className="btn-primary w-full" disabled={!ready} onClick={() => setReviewing(true)}>
                Review transfer <ArrowRight size={18} />
              </button>
            ) : (
              <div className="glass-inner space-y-3 rounded-2xl p-4" data-testid="sui-review" role="group" aria-label="Review before you confirm">
                <p className="font-display text-lg font-semibold text-white">Confirm this transfer</p>
                <div className="divide-y divide-white/5">
                  <Row label="Send" value={`${Amount.fromRaw(parsed.raw ?? 0n, USDC.decimals).toString()} USDC from ${NAME[from]}`} />
                  <Row label="To" value={`${NAME[to]} Mainnet`} />
                  <Row label="Mode" value="Standard Transfer" />
                </div>
                <div>
                  <p className="label">Recipient</p>
                  <p className="mt-1 break-all rounded-xl bg-white/5 p-2 font-mono text-xs text-white" data-testid="sui-review-recipient">{recipientOk}</p>
                </div>
                {!sameAsWallet && <Notice tone="warn">This is not your connected {NAME[to]} wallet. Check every character: USDC sent to a wrong address cannot be recovered.</Notice>}
                {Number(amount) > 100 && <Notice tone="warn">Large transfer. Double-check the network and the recipient.</Notice>}
                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-200">
                  <input type="checkbox" className="mt-1 h-4 w-4" data-testid="sui-ack" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  <span>I have checked the recipient address and the amount. I understand this moves real USDC on mainnet and cannot be undone.</span>
                </label>
                <div className="flex gap-2">
                  <button className="btn-ghost flex-1" onClick={() => setReviewing(false)}>Back</button>
                  <button className="btn-primary flex-1" data-testid="sui-confirm" disabled={!ack || !ready || !reviewing} onClick={confirm}>Confirm and bridge</button>
                </div>
              </div>
            )}
          </>
        )}

        {(t || busy) && (
          <div className="space-y-3" data-testid="sui-progress" aria-live="polite">
            <SuiStepper steps={steps} />
            {engine.note && <p className="text-xs text-amber-200">{engine.note}</p>}
            {engine.error && <Notice tone="error">{engine.error}</Notice>}
            {t?.status === 'attesting' && <p className="flex items-center gap-2 text-sm text-slate-300"><Spinner className="!h-4 !w-4" /> Waiting for Circle's attestation. Keep this page open, or come back: it resumes from where it stopped.</p>}
            {(t?.status === 'ready-to-mint' || t?.status === 'minting') && (
              <button className="btn-primary w-full" data-testid="sui-receive" disabled={busy || t.status === 'minting' || (t.direction === 'sui-to-arc' && !onArc) || (t.direction === 'arc-to-sui' && !sui.address)} onClick={() => void engine.mint(t.id)}>
                {busy ? <><Spinner /> Follow your wallet prompt…</> : <>Receive on {t.direction === 'arc-to-sui' ? 'Sui' : 'Arc'} <ArrowRight size={18} /></>}
              </button>
            )}
            {t?.status === 'ready-to-mint' && t.error && <Notice tone="warn">{t.error}</Notice>}
            {t?.status === 'completed' && (
              <Notice tone="success" action={<button className="btn-ghost !min-h-[44px]" onClick={newTransfer}>New transfer</button>}>
                Transfer complete. USDC was received on {t.direction === 'arc-to-sui' ? 'Sui' : 'Arc'}.
              </Notice>
            )}
            {t?.status === 'failed' && (
              <Notice tone="error" action={<button className="btn-ghost !min-h-[44px]" onClick={newTransfer}>Start over</button>}>
                {t.error ?? 'The transfer failed.'}{t.failedAt === 'attestation' ? ' The burn is confirmed onchain: keep its transaction link.' : ''}
              </Notice>
            )}
          </div>
        )}

        {unfinished.length > 0 && (
          <div className="space-y-2" data-testid="sui-unfinished">
            <p className="label">Unfinished transfers</p>
            {unfinished.map((x) => (
              <div key={x.id} className="glass-inner flex items-center gap-3 rounded-2xl p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-white">{Amount.fromRaw(BigInt(x.amount), USDC.decimals).toString()} USDC · {x.direction === 'arc-to-sui' ? 'Arc → Sui' : 'Sui → Arc'}</p>
                  <p className="text-xs text-slate-400">{x.status === 'ready-to-mint' ? 'Ready to receive' : x.status === 'attesting' ? 'Waiting for attestation' : x.status === 'minting' ? 'Receiving' : 'Burning'}</p>
                </div>
                <button className="btn-ghost !min-h-[40px] px-3" disabled={busy} onClick={() => void engine.resume(x.id)}>Continue</button>
              </div>
            ))}
          </div>
        )}

        {navigate && (
          <button className="mx-auto block min-h-[44px] text-sm font-medium text-[var(--a)] hover:brightness-125" onClick={() => navigate('bridges')}>
            View bridge history
          </button>
        )}
        <p className="text-center text-xs text-slate-500">Powered by Circle CCTP V2. USDC is burned on one network and minted on the other; FLUXORA never holds your funds.</p>
      </Card>
      </div>
    </>
  )
}
