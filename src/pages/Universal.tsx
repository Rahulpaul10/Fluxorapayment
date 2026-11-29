import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Compass, Link2, Wallet } from 'lucide-react'
import { useAccount, usePublicClient } from 'wagmi'
import { toast } from 'sonner'
import { useArcWallet } from '@/hooks/useWallet'
import { ARC_CHAIN_ID, NETWORKS, explorerTx } from '@/config/networks'
import { useAddressBook } from '@/lib/addressBook'
import { useActivityLog } from '@/lib/activity'
import { STATUS_LABEL as CCTP_STATUS, CCTP_DOMAINS, fetchIris } from '@/lib/cctpHistory'
import { verifyDelivery } from '@/lib/circleUsdc'
import { fmtToken, shortAddr } from '@/lib/format'
import { detectSource, isBurnHash, planRoute } from '@/lib/universalRoute'
import { readIntent, saveIntent, type UniversalIntent } from '@/lib/paymentRecords'
import type { View } from '@/lib/router'
import { useCctpProgress, useChainUsdc, useForwardFee } from '@/hooks/useUniversal'
import { usePaymentTransfer } from '@/hooks/useUsdcPayment'
import { ArcGate } from '@/components/Gate'
import { PaymentSteps, type PaymentStep } from '@/components/PaymentSteps'
import { TxStatus } from '@/components/TxStatus'
import { Card, Notice, PageTitle, Row, Spinner } from '@/components/ui'
import { Amount } from '@/onchain-money'

export function Universal({ navigate }: { navigate: (v: View, search?: string) => void }) {
  const { address, isConnected } = useAccount()
  const { switchToArc, switching } = useArcWallet()
  const book = useAddressBook()
  const activity = useActivityLog(address)
  const balances = useChainUsdc(address)
  const arcClient = usePublicClient({ chainId: ARC_CHAIN_ID })
  const [saved, setSaved] = useState<UniversalIntent | undefined>(() => readIntent())
  const [merchantId, setMerchantId] = useState(() => (saved ? book.find((e) => e.address.toLowerCase() === saved.merchantAddress.toLowerCase())?.id ?? '' : ''))
  const [amount, setAmount] = useState(() => (saved ? (Number(saved.amountRaw) / 1e6).toString() : ''))
  const [sourceId, setSourceId] = useState(() => saved?.sourceChainId ?? ARC_CHAIN_ID)
  const [linkText, setLinkText] = useState('')
  const [linkError, setLinkError] = useState<string>()
  const [detected, setDetected] = useState<string>()

  const merchant = book.find((e) => e.id === merchantId)
  const amountRaw = useMemo(() => { try { const a = Amount.parse(amount.trim() || '0', 6); return a.isPositive() ? a.raw : undefined } catch { return undefined } }, [amount])
  const arcBalance = balances.data?.find((c) => c.chain.id === ARC_CHAIN_ID)?.raw
  const sourceRaw = balances.data?.find((c) => c.chain.id === sourceId)?.raw
  const sourceNet = NETWORKS.find((n) => n.id === sourceId)
  const fee = useForwardFee(sourceId, Boolean(amountRaw))
  const route = amountRaw ? planRoute({ amountRaw, arcBalance, sourceChainId: sourceId, arcChainId: ARC_CHAIN_ID, forwardFeeRaw: fee.data?.high, protocolFeeBps: fee.data?.minimumFeeBps }) : undefined

  // The bridge this plan follows: the one the user linked, or the newest bridge from this app on the chosen chain since the plan was saved (read from this app's own log, nothing guessed).
  const candidate = saved && !saved.burnHash ? activity.find((r) => r.kind === 'bridge' && r.chainId === saved.sourceChainId && r.createdAt >= saved.createdAt - 5) : undefined
  const burnHash = saved?.burnHash ?? candidate?.hash
  const burnChain = saved?.sourceChainId
  const cctp = useCctpProgress(route?.kind === 'cctp' || burnHash ? burnHash : undefined, burnChain)

  const pay = usePaymentTransfer({ recipient: merchant?.address, amountRaw, merchantName: merchant?.name, merchantLabel: merchant?.label, kind: 'universal', burnHash, sourceChainId: burnHash ? burnChain : undefined, purpose: merchant?.label })
  const receipt = useQuery({
    queryKey: ['universal-receipt', pay.hash],
    enabled: Boolean(pay.hash && arcClient),
    refetchInterval: (q) => (q.state.data ? false : 2_000),
    queryFn: async () => { try { return (await arcClient?.getTransactionReceipt({ hash: pay.hash as `0x${string}` })) ?? null } catch { return null } },
  })
  const confirmed = receipt.data?.status === 'success'
  const reverted = receipt.data?.status === 'reverted'
  const delivery = receipt.data && pay.delivery ? verifyDelivery(receipt.data.logs, pay.delivery) : undefined
  const verified = delivery?.status === 'verified'

  const needOnArc = route && route.kind !== undefined ? route.needOnArc : undefined
  const arrived = needOnArc !== undefined && arcBalance !== undefined && arcBalance >= needOnArc
  const cctpDone = cctp.data?.status === 'completed'
  const cctpFailed = cctp.data?.status === 'failed' || cctp.data?.status === 'burn-failed'

  const persist = (extra?: Partial<UniversalIntent>) => {
    if (!merchant || !amountRaw) return undefined
    const next: UniversalIntent = { ref: saved?.ref ?? `ux-${Date.now().toString(36)}`, merchantAddress: merchant.address, merchantName: merchant.name, merchantLabel: merchant.label, amountRaw: amountRaw.toString(), sourceChainId: sourceId, createdAt: saved?.createdAt ?? Math.floor(Date.now() / 1000), burnHash: saved?.burnHash, ...extra }
    saveIntent(next)
    setSaved(next)
    return next
  }
  const bridgeAmount = route?.kind === 'cctp' && route.bridgeRaw ? route.bridgeRaw : undefined
  const bridgeAmountText = bridgeAmount ? (() => { const cents = (bridgeAmount + 9_999n) / 10_000n; return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}` })() : undefined
  const openBridge = () => {
    if (!persist()) return
    navigate('bridge', `?from=${sourceId}&to=${ARC_CHAIN_ID}${bridgeAmountText ? `&amount=${bridgeAmountText}` : ''}`)
  }
  const linkBurn = async () => {
    setLinkError(undefined)
    const hash = linkText.trim()
    const domain = CCTP_DOMAINS[sourceId]
    if (!isBurnHash(hash)) return setLinkError('A transaction hash is 66 characters starting with 0x.')
    if (domain === undefined || sourceId === ARC_CHAIN_ID) return setLinkError('Choose the chain you bridged from first.')
    try {
      const iris = await fetchIris(domain, hash)
      if (!iris) return setLinkError(`Circle's message service does not know this transaction on ${sourceNet?.name ?? 'that chain'}. Check the chain and the hash.`)
      persist({ burnHash: hash, sourceChainId: sourceId })
      setLinkText('')
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : 'Circle could not be reached.')
    }
  }

  const cctpLabel = cctp.data ? (cctp.data.status === 'burn-failed' ? 'The burn failed' : !cctp.data.known ? "Waiting for Circle to see the burn" : CCTP_STATUS[cctp.data.status]) : undefined
  const direct = route?.kind === 'direct'
  const steps: PaymentStep[] = [
    { key: 'source', label: `Source USDC${sourceNet ? ` on ${sourceNet.name}` : ''}`, detail: !amountRaw ? 'Enter a merchant and an amount' : direct ? `Your Arc wallet already holds ${arcBalance !== undefined ? fmtToken(arcBalance, 6, 6) : ''} USDC` : sourceRaw === undefined ? 'Reading your balance…' : `${fmtToken(sourceRaw, 6, 6)} USDC${route?.kind === 'cctp' && route.bridgeRaw && sourceRaw < route.bridgeRaw ? ` (not enough: about ${fmtToken(route.bridgeRaw, 6, 6)} needed)` : ''}`, state: !amountRaw || !merchant ? 'todo' : direct ? 'done' : sourceRaw === undefined ? 'active' : route?.kind === 'cctp' && route.bridgeRaw && sourceRaw < route.bridgeRaw || route?.kind === 'short-on-arc' ? 'failed' : 'done' },
    { key: 'cctp', label: 'CCTP bridge (transaction 1)', detail: direct ? 'Not needed: your USDC is already on Arc' : !burnHash ? 'Not started. It is a separate transaction that you sign on the source chain.' : `${cctpLabel ?? 'Checking…'}${cctp.data?.destinationTx ? ` · arrival ${shortAddr(cctp.data.destinationTx, 8, 6)}` : ''}`, state: direct ? 'unavailable' : !amountRaw || !merchant ? 'todo' : cctpDone ? 'done' : cctpFailed ? 'failed' : burnHash ? 'active' : 'todo' },
    { key: 'arrive', label: 'USDC in your Arc wallet', detail: arcBalance === undefined ? 'Reading your Arc balance…' : needOnArc !== undefined ? `${fmtToken(arcBalance, 6, 6)} USDC now, ${fmtToken(needOnArc, 6, 6)} needed (payment plus fee)` : undefined, state: !amountRaw || !merchant ? 'todo' : arrived ? 'done' : burnHash && !cctpFailed ? 'active' : 'todo' },
    { key: 'pay', label: 'Merchant payment (transaction 2)', detail: pay.hash ? (reverted ? 'The payment reverted onchain' : confirmed ? 'Confirmed on Arc' : 'Sent, waiting for confirmation') : arrived && pay.ready ? 'Ready: you confirm it in your wallet' : 'A separate transaction on Arc, signed by you', state: reverted ? 'failed' : confirmed ? 'done' : pay.hash || pay.busy ? 'active' : arrived && pay.ready ? 'active' : 'todo' },
    { key: 'receipt', label: 'Verified receipt', detail: verified ? 'The receipt shows the merchant received exactly this amount' : delivery ? 'The receipt does not match the expected amount. Check the explorer.' : 'Read from the confirmed transaction', state: verified ? 'done' : delivery ? 'failed' : confirmed ? 'active' : 'todo' },
  ]

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageTitle title="Universal Pay" subtitle="Move, pay, and settle USDC across the Circle ecosystem" />
      <Notice tone="info">
        Source USDC → CCTP bridge → USDC in your Arc wallet → merchant payment → verified receipt. The bridge and the payment are two separate onchain transactions. Each one needs your signature, has its own network fee and has its own transaction hash. Nothing is sent automatically.
      </Notice>
      {!isConnected ? (
        <ArcGate feature="Universal Pay"><span /></ArcGate>
      ) : (
        <>
        <Card>
          <div className="space-y-4">
            {book.length === 0 ? (
              <div className="space-y-2" data-testid="uni-empty">
                <p className="text-sm text-slate-300">No merchants yet. A merchant is an address you saved with a name. FLUXORA does not list merchants of its own.</p>
                <button type="button" className="btn-primary !min-h-[44px]" onClick={() => navigate('settings')}>Save a merchant in Settings</button>
              </div>
            ) : (
              <label className="block">
                <span className="label">Merchant</span>
                <select className="field mt-1.5" value={merchantId} onChange={(e) => { setMerchantId(e.target.value); pay.reset() }} data-testid="uni-merchant">
                  <option value="">Choose a saved merchant</option>
                  {book.map((e) => <option key={e.id} value={e.id}>{e.name}{e.label ? ` · ${e.label}` : ''} ({shortAddr(e.address)})</option>)}
                </select>
              </label>
            )}
            <label className="block">
              <span className="label">Amount the merchant receives (USDC)</span>
              <input className="field mt-1.5" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); pay.reset() }} placeholder="0.00" data-testid="uni-amount" />
            </label>
            <div>
              <span className="label">Pay from</span>
              <div className="mt-1.5 flex gap-2">
                <select className="field flex-1" value={sourceId} onChange={(e) => setSourceId(Number(e.target.value))} aria-label="Source chain" data-testid="uni-source">
                  {NETWORKS.map((n) => {
                    const b = balances.data?.find((c) => c.chain.id === n.id)
                    return <option key={n.id} value={n.id}>{n.name}{b?.raw !== undefined ? ` · ${fmtToken(b.raw, 6, 4)} USDC` : b ? ' · balance unavailable' : ''}</option>
                  })}
                </select>
                <button
                  type="button"
                  className="btn-ghost !min-h-[44px] gap-1.5"
                  disabled={!route || !balances.data}
                  onClick={() => {
                    if (!route || !balances.data) return
                    const id = detectSource(balances.data.map((c) => ({ id: c.chain.id, raw: c.raw })), ARC_CHAIN_ID, route)
                    if (id === undefined) setDetected('No chain I can read holds enough USDC for this payment.')
                    else { setSourceId(id); setDetected(`Using ${NETWORKS.find((n) => n.id === id)?.name}: it holds enough USDC.`) }
                  }}
                  data-testid="uni-detect"
                >
                  <Compass size={15} aria-hidden="true" /> Detect
                </button>
              </div>
              {detected && <p className="mt-1.5 text-xs text-slate-400" role="status" data-testid="uni-detected">{detected}</p>}
              {balances.isError && <p className="mt-1.5 text-xs text-amber-200">Balances on other chains could not be read right now.</p>}
            </div>

            {route && merchant && (
              <dl className="glass-inner divide-y divide-white/5 rounded-2xl" data-testid="uni-route">
                <Row label="Route" value={route.kind === 'direct' ? 'Pay on Arc (no bridge needed)' : `${sourceNet?.name ?? 'Source'} → Circle CCTP → Arc → ${merchant.name}`} />
                {route.kind === 'cctp' && <Row label="Bridge" value={route.bridgeRaw ? `about ${fmtToken(route.bridgeRaw, 6, 6)} USDC (includes Circle's forwarding fee of ${fee.data ? fmtToken(fee.data.high, 6, 6) : '…'} USDC)` : fee.isError ? "Circle's fee could not be read" : 'reading Circle fee…'} />}
                <Row label="Merchant receives" value={`${fmtToken(amountRaw ?? 0n, 6, 6)} USDC`} />
                <Row label="Arc network fee (estimate)" value={pay.gas ? `${fmtToken(pay.gas.cost.raw, 6, 6)} USDC` : 'estimated once the USDC is on Arc'} />
              </dl>
            )}
            {route?.kind === 'short-on-arc' && <Notice tone="warn">Your Arc wallet does not hold enough USDC (needs {fmtToken(route.needOnArc, 6, 6)}). Choose another chain to pay from, or add USDC on Arc.</Notice>}
          </div>
        </Card>

        <Card>
          <PaymentSteps steps={steps} label="Universal Pay progress" />
          <div className="mt-4 space-y-3">
            {route?.kind === 'cctp' && !burnHash && merchant && (
              <div className="space-y-2">
                <button type="button" className="btn-primary !min-h-[48px] w-full gap-2" disabled={!route.bridgeRaw || (sourceRaw !== undefined && route.bridgeRaw !== undefined && sourceRaw < route.bridgeRaw)} onClick={openBridge} data-testid="uni-open-bridge">
                  <Link2 size={16} aria-hidden="true" /> Step 1: open the Bridge
                </button>
                <p className="text-xs text-slate-400">The Bridge is filled in for you. Come back here when it finishes: this page follows the transfer using Circle and the Arc network, and unlocks the payment when the USDC has arrived.</p>
                <details className="text-xs text-slate-400">
                  <summary className="min-h-[32px] cursor-pointer">Already bridged? Link the burn transaction</summary>
                  <div className="mt-2 flex gap-2">
                    <input className="field font-mono text-xs" value={linkText} onChange={(e) => setLinkText(e.target.value)} placeholder="0x… burn transaction hash" aria-label="Burn transaction hash" />
                    <button type="button" className="btn-ghost !min-h-[44px]" onClick={() => void linkBurn()}>Link</button>
                  </div>
                  {linkError && <p className="mt-1 text-flux-pink" role="alert">{linkError}</p>}
                </details>
              </div>
            )}
            {burnHash && burnChain !== undefined && (
              <div className="glass-inner space-y-1 rounded-2xl p-3 text-xs text-slate-300" data-testid="uni-cctp">
                <p>Following the CCTP burn <a className="font-mono underline underline-offset-2" href={explorerTx(burnChain, burnHash)} target="_blank" rel="noopener noreferrer">{shortAddr(burnHash, 10, 8)}</a> on {NETWORKS.find((n) => n.id === burnChain)?.name}. {cctpLabel ?? 'Checking…'}.</p>
                {cctp.data?.note && <p className="text-amber-200">{cctp.data.note}</p>}
                {cctp.isError && <p className="text-amber-200">Circle or the network could not be reached just now. This page keeps trying.</p>}
              </div>
            )}
            {merchant && amountRaw !== undefined && !pay.hash && (arrived || direct) && (
              <div className="space-y-2">
                {!pay.onArc && (
                  <button type="button" className="btn-ghost !min-h-[44px] w-full" disabled={switching} onClick={() => { switchToArc().catch(() => toast.error('Network switch was cancelled or failed.')) }}>
                    {switching ? 'Check your wallet…' : 'Switch your wallet to Arc to pay'}
                  </button>
                )}
                {pay.problem && <Notice tone="error">{pay.problem}</Notice>}
                {pay.error && <Notice tone="error">{pay.error}</Notice>}
                <button type="button" className="btn-primary !min-h-[52px] w-full gap-2" disabled={!pay.ready || pay.busy} onClick={() => void pay.send()} data-testid="uni-pay">
                  {pay.busy ? <><Spinner /> Confirm in your wallet…</> : pay.checking ? <><Spinner /> Checking…</> : <><Wallet size={16} aria-hidden="true" /> {route?.kind === 'cctp' ? 'Step 2: ' : ''}Pay {merchant.name} {fmtToken(amountRaw, 6, 6)} USDC</>}
                </button>
              </div>
            )}
            {merchant && amountRaw !== undefined && !pay.hash && !arrived && !direct && route?.kind === 'cctp' && <p className="text-xs text-slate-400">The payment unlocks when {fmtToken(route.needOnArc, 6, 6)} USDC is in your Arc wallet. That has not happened yet, so no payment can be made.</p>}
            {pay.hash && (
              <div className="space-y-3">
                <TxStatus hash={pay.hash} chainId={ARC_CHAIN_ID} title="Merchant payment" expect={pay.delivery} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-primary !min-h-[44px]" onClick={() => navigate('tx', `?hash=${pay.hash}&chain=${ARC_CHAIN_ID}`)}>View receipt</button>
                  <button type="button" className="btn-ghost !min-h-[44px]" onClick={() => { pay.reset(); saveIntent(undefined); setSaved(undefined); setAmount(''); setMerchantId('') }}>New payment</button>
                </div>
              </div>
            )}
          </div>
        </Card>
        </>
      )}
    </div>
  )
}
