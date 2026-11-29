import { useMemo, useState } from 'react'
import { Bot, ShieldCheck } from 'lucide-react'
import { useAddressBook } from '@/lib/addressBook'
import { parseInstruction } from '@/lib/agentParse'
import type { View } from '@/lib/router'
import { ArcGate } from '@/components/Gate'
import { PaymentSteps, type PaymentStep } from '@/components/PaymentSteps'
import { TxStatus } from '@/components/TxStatus'
import { Card, Notice, PageTitle, Row, Spinner } from '@/components/ui'
import { usePaymentTransfer } from '@/hooks/useUsdcPayment'
import { ARC_CHAIN_ID } from '@/config/networks'
import { fmtToken, shortAddr } from '@/lib/format'
import { Amount } from '@/onchain-money'

export const ASSISTANT_NAME = 'Fluxora Local Payment Assistant'

/**
 * Reads a payment instruction and prepares it. It runs in this browser with fixed rules: no AI model, no Circle agent
 * wallet. It can only pay addresses you saved, up to the limit you set, and it cannot send anything until you press
 * Approve and then confirm in your own wallet.
 */
export function AgentPay({ navigate }: { navigate: (v: View, search?: string) => void }) {
  const book = useAddressBook()
  const [text, setText] = useState('')
  const [limit, setLimit] = useState('10')
  // The instruction that was handed to the assistant (typing alone prepares nothing and checks nothing onchain)
  const [submitted, setSubmitted] = useState<string>()
  const [settled, setSettled] = useState<boolean>()

  const parsed = useMemo(() => (submitted !== undefined ? parseInstruction(submitted, book) : undefined), [submitted, book])
  const instruction = parsed?.ok ? parsed : undefined
  const limitRaw = useMemo(() => { try { const a = Amount.parse(limit.trim() || '0', 6); return a.isPositive() ? a.raw : 0n } catch { return 0n } }, [limit])
  const overLimit = instruction ? instruction.amountRaw > limitRaw : false

  const pay = usePaymentTransfer({
    recipient: instruction && !overLimit ? instruction.merchant.address : undefined,
    amountRaw: instruction && !overLimit ? instruction.amountRaw : undefined,
    merchantName: instruction?.merchant.name,
    merchantLabel: instruction?.merchant.label,
    purpose: instruction?.purpose,
    kind: 'agent',
  })

  const merchantOk = Boolean(instruction)
  const amountOk = Boolean(instruction) && !overLimit && !pay.problem && !pay.checking
  const steps: PaymentStep[] = [
    { key: 'received', label: 'Instruction received', detail: submitted ? `“${submitted}”` : 'Type an instruction below', state: submitted === undefined ? 'active' : 'done' },
    { key: 'merchant', label: 'Merchant verified', detail: instruction ? `${instruction.merchant.name}, saved as ${shortAddr(instruction.merchant.address)}` : parsed && !parsed.ok ? parsed.reason : undefined, state: submitted === undefined ? 'todo' : merchantOk ? 'done' : 'failed' },
    { key: 'amount', label: 'Amount verified', detail: !instruction ? undefined : overLimit ? `Over your limit of ${fmtToken(limitRaw, 6, 6)} USDC` : pay.problem ?? (pay.checking ? 'Checking balance and fee…' : `${fmtToken(instruction.amountRaw, 6, 6)} USDC, within your limit and balance`), state: !instruction ? 'todo' : overLimit || pay.problem ? 'failed' : pay.checking ? 'active' : 'done' },
    { key: 'prepared', label: 'Payment prepared', detail: amountOk && instruction ? 'A USDC transfer is ready. Nothing has been sent.' : undefined, state: amountOk ? 'done' : 'todo' },
    { key: 'approval', label: 'Your approval', detail: pay.hash ? 'You approved it' : amountOk ? 'Waiting for you. The assistant cannot continue without it.' : undefined, state: pay.hash ? 'done' : amountOk ? 'active' : 'todo' },
    { key: 'payment', label: 'USDC payment', detail: pay.hash ? 'Sent to Arc' : pay.busy ? 'Confirm it in your wallet' : undefined, state: pay.hash ? 'done' : pay.busy ? 'active' : 'todo' },
    { key: 'settlement', label: 'Settlement complete', detail: settled === true ? 'Confirmed on Arc' : settled === false ? 'The transaction failed onchain' : pay.hash ? 'Waiting for confirmation' : undefined, state: settled === true ? 'done' : settled === false ? 'failed' : pay.hash ? 'active' : 'todo' },
  ]

  const exampleName = book[0]?.name
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageTitle title="Agent Pay" subtitle={ASSISTANT_NAME} />
      <Notice tone="info">
        <span className="flex items-start gap-2">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            The {ASSISTANT_NAME} runs only in your browser, with fixed rules. It is not a Circle Agent Wallet and not a Circle AI agent. It can pay only addresses you saved, never more than your limit, and it cannot send anything until you press Approve and confirm in your wallet.
          </span>
        </span>
      </Notice>
      <ArcGate feature="Agent Pay">
        <Card>
          <form
            className="space-y-3"
            onSubmit={(e) => { e.preventDefault(); pay.reset(); setSettled(undefined); setSubmitted(text.trim()) }}
          >
            <label className="block">
              <span className="label">Payment instruction</span>
              <input className="field mt-1.5" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder={exampleName ? `Pay ${exampleName} $2.50 for API usage` : 'Save a merchant first, then say who to pay and how much'} data-testid="agent-input" />
            </label>
            {exampleName && (
              <button type="button" className="text-xs font-semibold text-[var(--a)] underline underline-offset-2" onClick={() => setText(`Pay ${exampleName} $2.50 for API usage`)}>
                Use the example: Pay {exampleName} $2.50 for API usage
              </button>
            )}
            <label className="block">
              <span className="label">Most this assistant may prepare per payment (USDC)</span>
              <input className="field mt-1.5" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} aria-label="Spending limit in USDC" data-testid="agent-limit" />
            </label>
            <button type="submit" className="btn-primary !min-h-[48px] w-full gap-2" disabled={!text.trim() || pay.busy || Boolean(pay.hash)} data-testid="agent-prepare">
              <Bot size={16} aria-hidden="true" /> Prepare payment
            </button>
          </form>
        </Card>

        {submitted !== undefined && (
          <Card>
            <PaymentSteps steps={steps} label="Agent Pay progress" />
            {instruction && amountOk && !pay.hash && (
              <div className="mt-4 space-y-3">
                <dl className="glass-inner divide-y divide-white/5 rounded-2xl" data-testid="agent-summary">
                  <Row label="Pay" value={`${fmtToken(instruction.amountRaw, 6, 6)} USDC`} />
                  <Row label="To" value={`${instruction.merchant.name} (${shortAddr(instruction.merchant.address, 10, 8)})`} />
                  {instruction.purpose && <Row label="For" value={instruction.purpose} />}
                  <Row label="Network fee (estimate)" value={pay.gas ? `${fmtToken(pay.gas.cost.raw, 6, 6)} USDC` : 'unavailable'} />
                </dl>
                {pay.error && <Notice tone="error">{pay.error}</Notice>}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button type="button" className="btn-primary !min-h-[52px] flex-1" disabled={!pay.ready || pay.busy} onClick={() => void pay.send()} data-testid="agent-approve">
                    {pay.busy ? <><Spinner /> Confirm in your wallet…</> : 'Approve and pay'}
                  </button>
                  <button type="button" className="btn-ghost !min-h-[52px]" disabled={pay.busy} onClick={() => { setSubmitted(undefined); pay.reset() }} data-testid="agent-reject">Reject</button>
                </div>
                <p className="text-xs text-slate-400">Approve opens your wallet. The payment is sent only if you confirm there too.</p>
              </div>
            )}
            {parsed && !parsed.ok && <p className="mt-3 text-sm text-flux-pink" role="alert">{parsed.reason}</p>}
            {pay.hash && (
              <div className="mt-4 space-y-3">
                <TxStatus hash={pay.hash} chainId={ARC_CHAIN_ID} title="Agent payment" expect={pay.delivery} onSettled={(ok) => setSettled(ok)} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-primary !min-h-[44px]" onClick={() => navigate('tx', `?hash=${pay.hash}&chain=${ARC_CHAIN_ID}`)}>View receipt</button>
                  <button type="button" className="btn-ghost !min-h-[44px]" onClick={() => { setSubmitted(undefined); setText(''); pay.reset(); setSettled(undefined) }}>New instruction</button>
                </div>
              </div>
            )}
          </Card>
        )}
        {book.length === 0 && (
          <Notice tone="warn" action={<button className="underline" onClick={() => navigate('settings')}>Open Settings</button>}>
            No merchants are saved yet. The assistant only pays addresses you saved with a name.
          </Notice>
        )}
      </ArcGate>
    </div>
  )
}
