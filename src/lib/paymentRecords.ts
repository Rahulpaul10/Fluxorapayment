import { useSyncExternalStore } from 'react'
import { isAddress, type Address, type Hex } from 'viem'

/**
 * Local notes about payments made from the Universal Pay, NanoPay and Agent Pay pages. They add context (which merchant,
 * which CCTP transfer funded it) to a REAL Arc transaction hash; they never stand in for chain data, and the
 * status of a payment is always read from its receipt. Public data only, kept in this browser.
 */
export type PaymentKind = 'universal' | 'nanopay' | 'agent'

export interface PaymentRecord {
  /** The Arc transaction that paid the merchant (a real hash returned by the wallet) */
  hash: Hex
  kind: PaymentKind
  merchantAddress: Address
  merchantName?: string
  merchantLabel?: string
  /** USDC, raw 6 decimals, as a decimal string (JSON cannot hold a bigint) */
  amountRaw: string
  createdAt: number
  /** Universal Pay: the CCTP burn transaction on the source chain that moved the USDC to Arc, if the user linked one */
  burnHash?: Hex
  sourceChainId?: number
  /** What the payment was for, as typed by the user */
  purpose?: string
}

const KEY = 'fluxora:payments:v1'
const listeners = new Set<() => void>()
let cache: PaymentRecord[] | null = null

const isHash = (v: unknown): v is Hex => typeof v === 'string' && /^0x[0-9a-fA-F]{64}$/.test(v)
export const isPaymentRecord = (r: unknown): r is PaymentRecord => {
  const x = r as Partial<PaymentRecord> | null
  return Boolean(x && isHash(x.hash) && (x.kind === 'universal' || x.kind === 'nanopay' || x.kind === 'agent') && typeof x.merchantAddress === 'string' && isAddress(x.merchantAddress) && typeof x.amountRaw === 'string' && /^\d+$/.test(x.amountRaw) && typeof x.createdAt === 'number' && (x.burnHash === undefined || isHash(x.burnHash)))
}

function read(): PaymentRecord[] {
  if (cache) return cache
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    cache = Array.isArray(parsed) ? parsed.filter(isPaymentRecord) : []
  } catch {
    cache = []
  }
  return cache
}
function write(next: PaymentRecord[]) {
  cache = next.slice(0, 200)
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // storage blocked or full: the in-memory copy still works for this visit
  }
  listeners.forEach((l) => l())
}
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export const usePaymentRecords = (): PaymentRecord[] => useSyncExternalStore(subscribe, read, read)
export const paymentRecordFor = (records: readonly PaymentRecord[], hash: string | undefined) => (hash ? records.find((r) => r.hash.toLowerCase() === hash.toLowerCase()) : undefined)

export function addPaymentRecord(r: PaymentRecord) {
  if (!isPaymentRecord(r)) return
  write([r, ...read().filter((x) => x.hash.toLowerCase() !== r.hash.toLowerCase())])
}
export function resetPaymentRecordsCache() {
  cache = null
  listeners.forEach((l) => l())
}

/* ---- Universal Pay: the plan the user is working through (not a transaction, never shown as one) ---- */
export interface UniversalIntent {
  /** Local reference for this plan, only so the page can find it again */
  ref: string
  merchantAddress: Address
  merchantName?: string
  merchantLabel?: string
  amountRaw: string
  sourceChainId: number
  createdAt: number
  /** The CCTP burn the user is following (found from this app's own bridge log, or pasted by the user) */
  burnHash?: Hex
}
const INTENT_KEY = 'fluxora:universal-intent:v1'
export const readIntent = (store: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): UniversalIntent | undefined => {
  try {
    const x = JSON.parse(store?.getItem(INTENT_KEY) ?? 'null') as Partial<UniversalIntent> | null
    if (x && typeof x.ref === 'string' && typeof x.merchantAddress === 'string' && isAddress(x.merchantAddress) && typeof x.amountRaw === 'string' && /^\d+$/.test(x.amountRaw) && typeof x.sourceChainId === 'number' && typeof x.createdAt === 'number' && (x.burnHash === undefined || isHash(x.burnHash))) return x as UniversalIntent
  } catch {
    // damaged: treated as no plan
  }
  return undefined
}
export function saveIntent(i: UniversalIntent | undefined, store: Pick<Storage, 'setItem' | 'removeItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage) {
  try {
    if (i) store?.setItem(INTENT_KEY, JSON.stringify(i))
    else store?.removeItem(INTENT_KEY)
  } catch {
    // storage blocked: the plan lives for this visit only
  }
}
