import { isAddress, type Hex } from 'viem'
import { NETWORKS, networkById } from '@/config/networks'

/** Arc keeps this much USDC back for the final payment's network fee (about 3 times a typical fee, in raw 6-decimal USDC). */
export const ARC_FEE_ALLOWANCE_RAW = 5_000n

export type Route =
  | { kind: 'direct'; needOnArc: bigint }
  /** Not enough USDC on Arc, and Arc is the chosen source: nothing can be moved */
  | { kind: 'short-on-arc'; needOnArc: bigint; shortfall: bigint }
  /** USDC has to come from another chain first. `bridgeRaw` is how much to bridge so that the shortfall still arrives after Circle's fee (undefined until the fee is known). */
  | { kind: 'cctp'; needOnArc: bigint; shortfall: bigint; bridgeRaw?: bigint }

/**
 * Decides how a payment of `amountRaw` USDC reaches the merchant, from REAL balances: if the Arc wallet already holds the
 * payment plus a fee allowance, no CCTP transfer is needed at all. Otherwise the shortfall must be bridged. Circle's
 * forwarding fee comes out of the bridged amount, so it is added on top of the shortfall.
 */
export function planRoute(o: { amountRaw: bigint; arcBalance: bigint | undefined; sourceChainId: number; arcChainId: number; forwardFeeRaw?: bigint; protocolFeeBps?: number; allowance?: bigint }): Route {
  const needOnArc = o.amountRaw + (o.allowance ?? ARC_FEE_ALLOWANCE_RAW)
  const have = o.arcBalance ?? 0n
  if (o.arcBalance !== undefined && have >= needOnArc) return { kind: 'direct', needOnArc }
  const shortfall = needOnArc - have
  if (o.sourceChainId === o.arcChainId) return { kind: 'short-on-arc', needOnArc, shortfall }
  if (o.forwardFeeRaw === undefined) return { kind: 'cctp', needOnArc, shortfall }
  const bps = BigInt(Math.max(0, Math.min(o.protocolFeeBps ?? 0, 9_999)))
  const gross = shortfall + o.forwardFeeRaw
  // fee in basis points of the bridged amount: arrive = bridged - bridged*bps/10000 - forward  =>  bridged = (shortfall + forward) / (1 - bps/10000)
  const bridgeRaw = bps === 0n ? gross : (gross * 10_000n + (10_000n - bps) - 1n) / (10_000n - bps)
  return { kind: 'cctp', needOnArc, shortfall, bridgeRaw }
}

/** The Bridge page can be opened with a plan filled in. Only valid, known values are used; anything else is ignored. */
export function bridgePresets(params: URLSearchParams | undefined): { from?: number; to?: number; amount?: string } {
  if (!params) return {}
  const id = (v: string | null) => (v && /^\d{1,10}$/.test(v) && networkById(Number(v)) ? Number(v) : undefined)
  const from = id(params.get('from'))
  const to = id(params.get('to'))
  const amountRaw = params.get('amount')
  const amount = amountRaw && /^\d{1,9}(\.\d{1,6})?$/.test(amountRaw) && Number(amountRaw) > 0 ? amountRaw : undefined
  if (from !== undefined && to !== undefined && from === to) return { amount }
  return { from, to, amount }
}

export const isBurnHash = (v: string): v is Hex => /^0x[0-9a-fA-F]{64}$/.test(v.trim())
export const isWalletAddress = (v: string) => isAddress(v, { strict: false })
export const SOURCE_NETWORKS = NETWORKS

/**
 * Which chain to pay from. Arc itself if it already holds enough; otherwise the chain with the most USDC that can cover
 * what has to be bridged. Balances that could not be read are never treated as zero or as enough.
 */
export function detectSource(chains: readonly { id: number; raw: bigint | undefined }[], arcId: number, route: Route): number | undefined {
  const arc = chains.find((c) => c.id === arcId)
  if (route.kind === 'direct') return arcId
  const need = route.kind === 'cctp' ? (route.bridgeRaw ?? route.shortfall) : route.shortfall
  if (route.kind === 'short-on-arc' && arc?.raw !== undefined && arc.raw >= route.needOnArc) return arcId
  const able = chains.filter((c) => c.id !== arcId && c.raw !== undefined && c.raw >= need).sort((a, b) => (a.raw! < b.raw! ? 1 : -1))
  return able[0]?.id
}
