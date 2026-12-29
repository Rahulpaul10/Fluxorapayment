import { SUI_CCTP, SUI_GRAPHQL_URL } from '@/config/sui'
import { nonceToU256 } from '@/lib/cctpMessage'
import { HttpStatusError, withRetry, type RetryOptions } from '@/lib/retry'

/**
 * Has this CCTP message already been received on Sui? MessageTransmitterV2's state holds a `used_nonces` table
 * (u256 -> bool). receive_message marks the nonce in the same programmable transaction that mints, so a used nonce
 * means the mint happened. Read-only, over Sui's GraphQL endpoint. Checked on Sui Mainnet against a real
 * MessageReceived event, and against Circle's Iris message for the same nonce (big-endian bytes32 = the u256 key).
 */
type Fetch = typeof fetch
const OBJECT_ID = /^0x[0-9a-fA-F]{64}$/
let tableId: string | undefined

let retryOptions: RetryOptions = {}
/** Tests use this to avoid real waiting between attempts. */
export const setSuiRetryOptions = (o: RetryOptions) => {
  retryOptions = o
}

async function gql<T>(query: string, variables: Record<string, unknown>, fetchImpl: Fetch): Promise<T> {
  // A read: a rate limit, a 5xx or a dropped connection is retried a few times with a growing pause.
  return withRetry(async () => {
    const res = await fetchImpl(SUI_GRAPHQL_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) })
    if (!res.ok) throw new HttpStatusError('Sui GraphQL', res.status)
    const body = (await res.json()) as { data?: T; errors?: unknown[] }
    if (body.errors?.length || !body.data) throw new Error('Sui GraphQL returned an error')
    return body.data
  }, retryOptions)
}

async function usedNoncesTable(fetchImpl: Fetch): Promise<string> {
  if (tableId) return tableId
  const data = await gql<{ object: { asMoveObject: { contents: { json: { used_nonces?: { id?: string } } } } } | null }>(
    'query($a:SuiAddress!){object(address:$a){asMoveObject{contents{json}}}}',
    { a: SUI_CCTP.states.messageTransmitterV2 },
    fetchImpl,
  )
  const id = data.object?.asMoveObject?.contents?.json?.used_nonces?.id
  if (!id || !OBJECT_ID.test(id)) throw new Error('Could not read the used-nonce table of the Sui MessageTransmitterV2')
  tableId = id
  return id
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

/** The BCS encoding of a u256 key: 32 bytes, little-endian. */
export function u256Key(n: bigint): Uint8Array {
  const out = new Uint8Array(32)
  let v = n
  for (let i = 0; i < 32; i++) {
    out[i] = Number(v & 0xffn)
    v >>= 8n
  }
  return out
}

export async function suiNonceUsed(nonceHex: string, fetchImpl: Fetch = fetch): Promise<boolean> {
  const key = toBase64(u256Key(nonceToU256(nonceHex)))
  const table = await usedNoncesTable(fetchImpl)
  const data = await gql<{ address: { dynamicField: { value: { json: unknown } } | null } | null }>(
    'query($a:SuiAddress!,$b:Base64!){address(address:$a){dynamicField(name:{type:"u256",bcs:$b}){value{... on MoveValue{json}}}}}',
    { a: table, b: key },
    fetchImpl,
  )
  return data.address?.dynamicField?.value?.json === true
}

export const resetSuiNonceCache = () => {
  tableId = undefined
}

/**
 * History: did a message burned elsewhere arrive on Sui? Used only for transfers whose destination is Sui. Anything that
 * cannot be read is reported as unconfirmed (never as completed).
 */
export async function verifySuiArrival(iris: { attestationReady: boolean; eventNonce?: string }, fetchImpl: Fetch = fetch): Promise<{ verified: boolean; via?: 'nonce'; txHash?: undefined; note?: string }> {
  if (!iris.attestationReady || !iris.eventNonce || !/^0x[0-9a-fA-F]{64}$/.test(iris.eventNonce)) return { verified: false }
  try {
    return (await suiNonceUsed(iris.eventNonce, fetchImpl)) ? { verified: true, via: 'nonce' } : { verified: false }
  } catch {
    return { verified: false, note: 'Sui could not be reached, so arrival is unconfirmed.' }
  }
}

/** The attesters Sui currently accepts and how many signatures a message needs, read from the MessageTransmitterV2 state (read-only). */
export async function readSuiAttesters(fetchImpl: Fetch = fetch): Promise<{ attesters: string[]; threshold: number }> {
  const data = await gql<{ object: { asMoveObject: { contents: { json: { enabled_attesters?: { contents?: unknown }; signature_threshold?: unknown; paused?: unknown } } } } | null }>(
    'query($a:SuiAddress!){object(address:$a){asMoveObject{contents{json}}}}',
    { a: SUI_CCTP.states.messageTransmitterV2 },
    fetchImpl,
  )
  const j = data.object?.asMoveObject?.contents?.json
  const list = j?.enabled_attesters?.contents
  const threshold = Number(j?.signature_threshold)
  if (!Array.isArray(list) || !list.every((a) => typeof a === 'string' && /^0x[0-9a-fA-F]{40,64}$/.test(a)) || !Number.isInteger(threshold) || threshold < 1) throw new Error('Could not read the Sui attester set')
  if (j?.paused === true) throw new Error('Circle has paused receiving messages on Sui')
  return { attesters: list as string[], threshold }
}
