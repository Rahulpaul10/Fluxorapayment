import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { Zap } from 'lucide-react'
import { useAddressBook } from '@/lib/addressBook'
import type { View } from '@/lib/router'
import { ArcGate } from '@/components/Gate'
import { PaymentSteps, type PaymentStep } from '@/components/PaymentSteps'
import { TxStatus } from '@/components/TxStatus'
import { Card, Notice, PageTitle, Row, Spinner } from '@/components/ui'
import { usePaymentTransfer } from '@/hooks/useUsdcPayment'
import { fmtToken, shortAddr } from '@/lib/format'
import { ARC_CHAIN_ID } from '@/config/networks'
import { nanoCost, NANO_PRESETS } from '@/lib/nanoPay'

export function NanoPay({ navigate }: { navigate: (v: View, search?: string) => void }) {
  const book = useAddressBook()
  const [merchantId, setMerchantId] = useState('')
  const [units, setUnits] = useState('1')
  const [price, setPrice] = useState('0.05')
  const merchant = book.find((e) => e.id === merchantId)
  const cost = useMemo(() => nanoCost(units, price), [units, price])
  const pay = usePaymentTransfer({ recipient: merchant?.address, amountRaw: cost, merchantName: merchant?.name, merchantLabel: merchant?.label, kind: 'nanopay', purpose: merchant?.label })
  const feeShare = pay.gas && cost ? Number((pay.gas.cost.raw * 10_000n) / cost) / 100 : undefined

  const steps: PaymentStep[] = [
    { key: 'service', label: 'Service selected', detail: merchant ? `${merchant.name}${merchant.label ? ` · ${merchant.label}` : ''}` : 'Choose a saved merchant', state: merchant ? 'done' : 'active' },
    { key: 'usage', label: 'Usage amount', detail: cost ? `${units} unit${units === '1' ? '' : 's'}` : 'Enter the units used', state: !merchant ? 'todo' : cost ? 'done' : 'active' },
    { key: 'cost', label: 'USDC cost', detail: cost ? `${fmtToken(cost, 6, 6)} USDC` : undefined, state: !cost ? 'todo' : pay.checking ? 'active' : pay.problem ? 'failed' : 'done' },
    { key: 'confirm', label: 'Confirm', detail: pay.hash ? 'Confirmed by you in your wallet' : pay.ready ? 'Ready: you approve it in your wallet' : undefined, state: pay.hash ? 'done' : pay.ready || pay.busy ? 'active' : 'todo' },
    { key: 'payment', label: 'Payment', detail: pay.hash ? 'Sent to Arc' : undefined, state: pay.hash ? 'done' : pay.busy ? 'active' : 'todo' },
    { key: 'receipt', label: 'Receipt', detail: 'Read from the confirmed transaction', state: pay.hash ? 'active' : 'todo' },
  ]

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageTitle title="FLUXORA NanoPay" subtitle="Small USDC payments for pay-per-use services" />
      <Notice tone="info">
        FLUXORA NanoPay is FLUXORA's own small-value payment feature. Each payment is an ordinary USDC transfer on Arc, with a real network fee. It is not Circle's Gateway Nanopayments (x402), which FLUXORA does not use.
      </Notice>
      <ArcGate feature="NanoPay">
        <Card>
          <div className="space-y-4">
            {book.length === 0 ? (
              <div className="space-y-2" data-testid="nano-empty">
                <p className="text-sm text-slate-300">No merchants yet. A merchant is an address you saved with a name. FLUXORA does not list merchants of its own.</p>
                <button type="button" className="btn-primary !min-h-[44px]" onClick={() => navigate('settings')}>Save a merchant in Settings</button>
              </div>
            ) : (
              <>
                <label className="block">
                  <span className="label">Merchant or service</span>
                  <select className="field mt-1.5" value={merchantId} onChange={(e) => { setMerchantId(e.target.value); pay.reset() }} data-testid="nano-merchant">
                    <option value="">Choose a saved merchant</option>
                    {book.map((e) => (
                      <option key={e.id} value={e.id}>{e.name}{e.label ? ` · ${e.label}` : ''} ({shortAddr(e.address)})</option>
                    ))}
                  </select>
                </label>
                <div>
                  <span className="label">Price per unit (USDC)</span>
                  <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="Price per unit">
                    {NANO_PRESETS.map((p) => (
                      <button key={p} type="button" aria-pressed={price === p} onClick={() => setPrice(p)} className={clsx('min-h-[44px] rounded-full border px-4 text-sm font-semibold', price === p ? 'border-[var(--a)] bg-[var(--a)]/15 text-white' : 'border-white/10 bg-white/5 text-slate-300')}>
                        ${p}
                      </button>
                    ))}
                  </div>
                  <input className="field mt-2" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Price per unit in USDC" data-testid="nano-price" />
                </div>
                <label className="block">
                  <span className="label">Units used (API calls, minutes, pages…)</span>
                  <input className="field mt-1.5" inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} aria-label="Units used" data-testid="nano-units" />
                </label>
              </>
            )}

            <PaymentSteps steps={steps} label="NanoPay progress" />

            {merchant && cost !== undefined && (
              <dl className="glass-inner divide-y divide-white/5 rounded-2xl" data-testid="nano-summary">
                <Row label="You pay" value={`${fmtToken(cost, 6, 6)} USDC`} />
                <Row label="To" value={`${merchant.name} (${shortAddr(merchant.address)})`} />
                <Row label="USDC balance" value={pay.usdcRaw !== undefined ? `${fmtToken(pay.usdcRaw, 6, 6)} USDC` : 'reading…'} />
                <Row label="Network fee (estimate)" value={pay.gas ? `${fmtToken(pay.gas.cost.raw, 6, 6)} USDC` : pay.gasLoading ? 'estimating…' : 'unavailable'} />
                <Row label="Fee as a share of this payment" value={feeShare !== undefined ? `${feeShare.toFixed(feeShare < 10 ? 1 : 0)}%` : '—'} />
              </dl>
            )}
            {feeShare !== undefined && feeShare >= 10 && (
              <Notice tone="warn">
                The network fee is {feeShare.toFixed(0)}% of this payment. Every payment here is a separate transfer on Arc with its own fee, so many tiny payments cost more in fees than a few larger ones.
              </Notice>
            )}
            {pay.problem && cost !== undefined && merchant && <Notice tone="error">{pay.problem}</Notice>}
            {pay.error && <Notice tone="error">{pay.error}</Notice>}

            {!pay.hash && (
              <button type="button" className="btn-primary w-full !min-h-[52px] gap-2" disabled={!pay.ready || pay.busy} onClick={() => void pay.send()} data-testid="nano-pay">
                {pay.busy ? <><Spinner /> Confirm in your wallet…</> : pay.checking ? <><Spinner /> Checking…</> : <><Zap size={16} aria-hidden="true" /> {cost ? `Pay ${fmtToken(cost, 6, 6)} USDC` : 'Pay'}</>}
              </button>
            )}
            {pay.hash && (
              <div className="space-y-3">
                <TxStatus hash={pay.hash} chainId={ARC_CHAIN_ID} title="NanoPay payment" expect={pay.delivery} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-primary !min-h-[44px]" onClick={() => navigate('tx', `?hash=${pay.hash}&chain=${ARC_CHAIN_ID}`)}>View receipt</button>
                  <button type="button" className="btn-ghost !min-h-[44px]" onClick={pay.reset}>Make another payment</button>
                </div>
              </div>
            )}
          </div>
        </Card>
      </ArcGate>
    </div>
  )
}
