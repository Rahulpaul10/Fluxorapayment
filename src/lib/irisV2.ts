import { IRIS_MAINNET } from '@/config/sui'
import { isHex } from '@/lib/cctpMessage'
import { HttpStatusError, withRetry, type RetryOptions } from '@/lib/retry'

/**
 * Circle's Iris attestation service (CCTP V2), the documented endpoints only:
 *   GET /v2/messages/{sourceDomain}?transactionHash=...   the attestation for a burn
 *   GET /v2/burn/USDC/fees/{src}/{dst}                    the fee tiers for a route
 * Nothing is trusted on its own: the caller still decodes the message and checks it against the confirmed burn.
 */
export type AttestationResult =
  | { state: 'pending' }
  | { state: 'ready'; message: string; attestation: string; eventNonce?: string }
  | { state: 'error'; message: string; retryable: boolean; status?: number }

type Fetch = typeof fetch

const EVM_HASH = /^0x[0-9a-fA-F]{64}$/
const SUI_DIGEST = /^[1-9A-HJ-NP-Za-km-z]{32,50}$/

/** A burn transaction hash (EVM, 0x...) or digest (Sui, base58 with no 0x) is the only thing sent to Iris. */
export const isBurnReference = (domain: number, ref: string) => (domain === 8 ? SUI_DIGEST.test(ref) : EVM_HASH.test(ref))

export async function fetchAttestation(sourceDomain: number, burnRef: string, fetchImpl: Fetch = fetch, signal?: AbortSignal): Promise<AttestationResult> {
  if (!isBurnReference(sourceDomain, burnRef)) return { state: 'error', message: 'That is not a valid burn transaction reference.', retryable: false }
  let res: Response
  try {
    res = await fetchImpl(`${IRIS_MAINNET}/v2/messages/${sourceDomain}?transactionHash=${encodeURIComponent(burnRef)}`, { signal })
  } catch (e) {
    if (signal?.aborted) throw e
    return { state: 'error', message: "Could not reach Circle's attestation service.", retryable: true }
  }
  if (res.status === 404) return { state: 'pending' }
  if (res.status === 429) return { state: 'error', message: "Circle's attestation service is rate limiting requests. Waiting before the next check.", retryable: true, status: 429 }
  if (!res.ok) return { state: 'error', message: `Circle's attestation service answered HTTP ${res.status}.`, retryable: res.status >= 500, status: res.status }
  let data: unknown
  try {
    data = await res.json()
  } catch {
    return { state: 'error', message: "Circle's attestation service sent an unreadable answer.", retryable: true }
  }
  const m = (data as { messages?: Array<{ message?: unknown; attestation?: unknown; status?: unknown; eventNonce?: unknown }> }).messages?.[0]
  if (!m) return { state: 'pending' }
  if (m.status !== 'complete' || !isHex(m.attestation) || m.attestation === '0x' || !isHex(m.message) || m.message === '0x') return { state: 'pending' }
  return { state: 'ready', message: m.message, attestation: m.attestation, eventNonce: typeof m.eventNonce === 'string' ? m.eventNonce : undefined }
}

export type FeeResult = { ok: true; standardFeeBps: number } | { ok: false; message: string }

/** The Standard Transfer (finality 2000) fee tier for a route. Anything unreadable is a failure, never a guessed zero. */
let feeRetryOptions: RetryOptions = {}
/** Tests use this to avoid real waiting between attempts. */
export const setFeeRetryOptions = (o: RetryOptions) => {
  feeRetryOptions = o
}

export async function fetchStandardFee(srcDomain: number, dstDomain: number, fetchImpl: Fetch = fetch): Promise<FeeResult> {
  let res: Response
  try {
    // A read: retried a few times on a rate limit, a server error or a dropped connection.
    res = await withRetry(async () => {
      const r = await fetchImpl(`${IRIS_MAINNET}/v2/burn/USDC/fees/${srcDomain}/${dstDomain}`)
      if (r.status === 429 || r.status >= 500) throw new HttpStatusError("Circle's fee service", r.status)
      return r
    }, feeRetryOptions)
  } catch (e) {
    return { ok: false, message: e instanceof HttpStatusError ? `Circle's fee service answered HTTP ${e.status} after several tries.` : "Could not reach Circle's fee service." }
  }
  if (!res.ok) return { ok: false, message: `Circle's fee service answered HTTP ${res.status}.` }
  let tiers: unknown
  try {
    tiers = await res.json()
  } catch {
    return { ok: false, message: "Circle's fee service sent an unreadable answer." }
  }
  const tier = Array.isArray(tiers) ? (tiers as Array<{ finalityThreshold?: unknown; minimumFee?: unknown }>).find((t) => t.finalityThreshold === 2000) : undefined
  if (!tier || typeof tier.minimumFee !== 'number' || !Number.isFinite(tier.minimumFee) || tier.minimumFee < 0) return { ok: false, message: 'Circle does not list a Standard Transfer fee for this route.' }
  return { ok: true, standardFeeBps: tier.minimumFee }
}
