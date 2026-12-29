import { useSyncExternalStore } from 'react'
import { isBurnReference } from '@/lib/irisV2'
import { isHex } from '@/lib/cctpMessage'

/**
 * Local record of Arc <-> Sui transfers started from this app. It holds public data only (hashes, addresses, amounts and
 * the attestation Circle returns), so a transfer can be finished after a reload or a wallet switch. "completed" is set
 * only after the destination transaction is confirmed or the destination nonce is seen as used, never earlier.
 */
export type SuiTransferStatus = 'burning' | 'attesting' | 'ready-to-mint' | 'minting' | 'completed' | 'failed'

export interface SuiTransfer {
  /** The burn reference: an Arc transaction hash (0x...) or a Sui digest (base58) */
  id: string
  direction: 'arc-to-sui' | 'sui-to-arc'
  /** Amount in USDC base units (6 decimals) */
  amount: string
  sender: string
  recipient: string
  approveHash?: string
  message?: string
  attestation?: string
  nonce?: string
  mintRef?: string
  status: SuiTransferStatus
  /** Which step stopped a failed transfer. A failed mint is not a failed transfer: it returns to ready-to-mint. */
  failedAt?: 'burn' | 'attestation'
  error?: string
  createdAt: number
  updatedAt: number
}

const KEY = 'fluxora:bridge-sui:v1'
const MAX = 100
const STATUSES: SuiTransferStatus[] = ['burning', 'attesting', 'ready-to-mint', 'minting', 'completed', 'failed']
const listeners = new Set<() => void>()
let cache: SuiTransfer[] | null = null

const domainOf = (d: SuiTransfer['direction']) => (d === 'arc-to-sui' ? 26 : 8)

function valid(r: unknown): r is SuiTransfer {
  if (!r || typeof r !== 'object') return false
  const t = r as Record<string, unknown>
  return (
    (t.direction === 'arc-to-sui' || t.direction === 'sui-to-arc') &&
    typeof t.id === 'string' &&
    isBurnReference(domainOf(t.direction), t.id) &&
    typeof t.amount === 'string' &&
    /^\d+$/.test(t.amount) &&
    typeof t.sender === 'string' &&
    typeof t.recipient === 'string' &&
    STATUSES.includes(t.status as SuiTransferStatus) &&
    (t.failedAt === undefined || t.failedAt === 'burn' || t.failedAt === 'attestation') &&
    typeof t.createdAt === 'number' &&
    typeof t.updatedAt === 'number' &&
    (t.message === undefined || isHex(t.message)) &&
    (t.attestation === undefined || isHex(t.attestation))
  )
}

function read(): SuiTransfer[] {
  if (cache) return cache
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    cache = Array.isArray(parsed) ? parsed.filter(valid) : []
  } catch {
    cache = []
  }
  return cache
}

function write(next: SuiTransfer[]) {
  cache = next.slice(0, MAX)
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // storage full or blocked: the in-memory copy still works for this session
  }
  listeners.forEach((l) => l())
}

export const listSuiTransfers = (): SuiTransfer[] => read()
export const getSuiTransfer = (id: string) => read().find((t) => t.id === id)

export function saveSuiTransfer(t: Omit<SuiTransfer, 'createdAt' | 'updatedAt'> & Partial<Pick<SuiTransfer, 'createdAt' | 'updatedAt'>>): SuiTransfer {
  const now = Date.now()
  const rec: SuiTransfer = { ...t, createdAt: t.createdAt ?? now, updatedAt: now }
  if (!valid(rec)) throw new Error('Refusing to store an invalid transfer record')
  write([rec, ...read().filter((x) => x.id !== rec.id)])
  return rec
}

export function updateSuiTransfer(id: string, patch: Partial<Omit<SuiTransfer, 'id' | 'createdAt'>>): SuiTransfer | undefined {
  const cur = getSuiTransfer(id)
  if (!cur) return undefined
  const next = { ...cur, ...patch, updatedAt: Date.now() }
  if (!valid(next)) throw new Error('Refusing to store an invalid transfer record')
  write(read().map((x) => (x.id === id ? next : x)))
  return next
}

export const resetSuiTransfersCache = () => {
  cache = null
}

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
export const useSuiTransfers = (): SuiTransfer[] => useSyncExternalStore(subscribe, read, read)
