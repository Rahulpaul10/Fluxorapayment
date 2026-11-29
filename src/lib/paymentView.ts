import type { TxDetails, TxTransfer } from '@/lib/txDetails'
import type { PaymentRecord } from '@/lib/paymentRecords'

export type PaymentVerification =
  /** The merchant received exactly the amount this app prepared */
  | { kind: 'verified'; received: bigint }
  /** A receipt exists but the merchant's transfer differs from what was prepared */
  | { kind: 'mismatch'; received: bigint }
  | { kind: 'no-transfer' }
  | { kind: 'pending' }
  | { kind: 'failed' }
  /** Not paid through Universal Pay, NanoPay or Agent Pay: there is no expected amount to compare with */
  | { kind: 'no-record' }

const isUsdc = (t: TxTransfer) => t.token?.symbol === 'USDC'

/** Compares the receipt of a payment with the plan this app recorded. All inputs are real; nothing is assumed. */
export function verifyPayment(tx: Pick<TxDetails, 'status' | 'transfers'>, record: Pick<PaymentRecord, 'merchantAddress' | 'amountRaw'> | undefined): PaymentVerification {
  if (!record) return { kind: 'no-record' }
  if (tx.status === 'pending') return { kind: 'pending' }
  if (tx.status !== 'success') return { kind: 'failed' }
  const received = tx.transfers.filter((t) => isUsdc(t) && t.to.toLowerCase() === record.merchantAddress.toLowerCase()).reduce((n, t) => n + t.amount, 0n)
  const has = tx.transfers.some((t) => isUsdc(t) && t.to.toLowerCase() === record.merchantAddress.toLowerCase())
  if (!has) return { kind: 'no-transfer' }
  return received === BigInt(record.amountRaw) ? { kind: 'verified', received } : { kind: 'mismatch', received }
}

/** The USDC transfer a payment page should talk about: the merchant's when a record exists, otherwise the transaction's first USDC transfer. */
export function paymentTransfer(tx: Pick<TxDetails, 'transfers'>, record: Pick<PaymentRecord, 'merchantAddress'> | undefined): TxTransfer | undefined {
  const usdc = tx.transfers.filter(isUsdc)
  return record ? usdc.find((t) => t.to.toLowerCase() === record.merchantAddress.toLowerCase()) : usdc[0]
}
