import { ARC_CHAIN_ID, NETWORKS, explorerTx } from '@/config/networks'
import { STATUS_LABEL as CCTP_STATUS } from '@/lib/cctpHistory'
import { fmtDate, fmtToken, shortAddr } from '@/lib/format'
import { nameFor, useAddressBook } from '@/lib/addressBook'
import { paymentRecordFor, usePaymentRecords } from '@/lib/paymentRecords'
import { paymentTransfer, verifyPayment } from '@/lib/paymentView'
import type { TxDetails } from '@/lib/txDetails'
import { useCctpProgress } from '@/hooks/useUniversal'
import { Card, CopyButton, Row } from '@/components/ui'

const STATUS_TEXT = { success: 'Confirmed', failed: 'Failed', pending: 'Pending', 'not-found': 'Not found' } as const
const KIND_TEXT = { universal: 'Universal Pay', nanopay: 'NanoPay', agent: 'Agent Pay (Local Payment Assistant)' } as const

/**
 * One payment in one place. Every value is read from the transaction, the CCTP services or the plan this app recorded for it;
 * a field with no source says so ("—" or "not applicable") rather than showing something made up.
 */
export function PaymentSummary({ tx, chainId }: { tx: TxDetails; chainId: number }) {
  const records = usePaymentRecords()
  const names = useAddressBook()
  const record = paymentRecordFor(records, tx.hash)
  const transfer = paymentTransfer(tx, record)
  const cctp = useCctpProgress(record?.burnHash, record?.sourceChainId)
  if (chainId !== ARC_CHAIN_ID || (!record && !transfer)) return null

  const verification = verifyPayment(tx, record)
  const merchantAddr = record?.merchantAddress ?? transfer?.to
  const merchantName = record?.merchantName ?? nameFor(names, merchantAddr)
  const amount = record ? BigInt(record.amountRaw) : transfer?.amount
  const srcName = record?.burnHash && record.sourceChainId ? NETWORKS.find((n) => n.id === record.sourceChainId)?.name : undefined
  const cctpText = !record ? 'Not applicable: not paid through Universal Pay' : !record.burnHash ? 'Not used: paid from USDC already on Arc' : cctp.isLoading ? 'Checking…' : cctp.isError ? 'Could not be read right now' : cctp.data ? (cctp.data.status === 'burn-failed' ? 'The burn failed' : !cctp.data.known ? "Circle has not seen the burn" : CCTP_STATUS[cctp.data.status]) : 'Checking…'
  const verifyText =
    verification.kind === 'verified' ? `Verified: the merchant received exactly ${fmtToken(verification.received, 6, 6)} USDC`
      : verification.kind === 'mismatch' ? `Does not match: the receipt shows ${fmtToken(verification.received, 6, 6)} USDC to the merchant, not the ${fmtToken(amount ?? 0n, 6, 6)} prepared`
        : verification.kind === 'no-transfer' ? 'The receipt shows no USDC transfer to the merchant'
          : verification.kind === 'pending' ? 'Waiting for confirmation'
            : verification.kind === 'failed' ? 'Not verified: the transaction did not succeed'
              : 'Not compared: this app has no expected amount on record for it'

  return (
    <div data-testid="payment-summary"><Card className="space-y-1">
      <h2 className="font-display text-base font-semibold text-white">Payment details</h2>
      <dl className="divide-y divide-white/5">
        <Row label="Payment ID" value={tx.paymentId !== undefined ? <span data-testid="pay-id">#{tx.paymentId.toString()} (FluxoraPay)</span> : <span data-testid="pay-id">— (a plain USDC transfer has no payment ID)</span>} />
        {record && <Row label="Made with" value={KIND_TEXT[record.kind]} />}
        <Row label="Amount" value={amount !== undefined ? `${fmtToken(amount, 6, 6)} USDC` : '—'} />
        <Row label="Token" value="USDC" />
        <Row label="Source chain" value={srcName ?? (record ? 'Arc (no bridge used)' : '—')} />
        <Row label="Destination chain" value="Arc Mainnet (5042)" />
        <Row label="Arc transaction" value={<span className="inline-flex items-center gap-1.5"><a className="font-mono underline underline-offset-2" href={explorerTx(chainId, tx.hash)} target="_blank" rel="noopener noreferrer">{shortAddr(tx.hash, 10, 8)}</a><CopyButton value={tx.hash} label="Copy" className="!min-h-[32px]" /></span>} />
        <Row label="CCTP status" value={<span data-testid="pay-cctp">{cctpText}</span>} />
        <Row label="Payment status" value={STATUS_TEXT[tx.status]} />
        <Row label="Time" value={tx.timestamp !== undefined ? fmtDate(tx.timestamp) : '—'} />
        <Row label="Merchant" value={merchantAddr ? `${merchantName ?? 'Not in your address book'}${record?.merchantLabel ? ` · ${record.merchantLabel}` : ''} (${shortAddr(merchantAddr)})` : '—'} />
        <Row label="Verification" value={<span data-testid="pay-verification" data-kind={verification.kind}>{verifyText}</span>} />
      </dl>
      {record?.burnHash && record.sourceChainId && (
        <p className="pt-2 text-xs text-slate-400">
          The CCTP burn on {srcName} is a separate transaction:{' '}
          <a className="font-mono underline underline-offset-2" href={explorerTx(record.sourceChainId, record.burnHash)} target="_blank" rel="noopener noreferrer">{shortAddr(record.burnHash, 10, 8)}</a>
          {cctp.data?.destinationTx && <> and its arrival on Arc: <a className="font-mono underline underline-offset-2" href={explorerTx(ARC_CHAIN_ID, cctp.data.destinationTx)} target="_blank" rel="noopener noreferrer">{shortAddr(cctp.data.destinationTx, 10, 8)}</a></>}.
        </p>
      )}
    </Card></div>
  )
}
