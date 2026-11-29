import { useQuery } from '@tanstack/react-query'
import { erc20Abi, type Address, type Hex } from 'viem'
import { getPublicClient } from 'wagmi/actions'
import { config } from '@/config/wallet'
import { ARC_CHAIN_ID, NETWORKS, asChainId, type NetworkInfo } from '@/config/networks'
import { getUsdc } from '@/onchain-facts'
import { CCTP_DOMAINS, deriveStatus, fetchIris, verifyDestination, type CctpStatus, type IrisMessage } from '@/lib/cctpHistory'
import { fetchOfficialFeeTiers, tierFor, type FeeTier } from '@/lib/cctpFees'

export interface ChainUsdc { chain: NetworkInfo; raw: bigint | undefined; error?: string }

/** The wallet's USDC on every supported chain, each read from that chain's own RPC. A chain that cannot be read says so; it is never shown as zero. */
export function useChainUsdc(address: Address | undefined) {
  return useQuery<ChainUsdc[]>({
    queryKey: ['universal-chain-usdc', address],
    enabled: Boolean(address),
    staleTime: 20_000,
    refetchInterval: 30_000,
    retry: 1,
    queryFn: () =>
      Promise.all(
        NETWORKS.map(async (chain): Promise<ChainUsdc> => {
          try {
            const usdc = getUsdc(chain.id)
            const client = getPublicClient(config, { chainId: asChainId(chain.id) })
            if (!usdc || !client) return { chain, raw: undefined, error: 'No USDC contract is configured for this network.' }
            const raw = (await client.readContract({ address: usdc.address as Address, abi: erc20Abi, functionName: 'balanceOf', args: [address as Address] })) as bigint
            return { chain, raw }
          } catch (e) {
            return { chain, raw: undefined, error: e instanceof Error ? e.message.split('\n')[0] : 'unreadable' }
          }
        }),
      ),
  })
}

/** Circle's published forwarding fee (the high tier the bridge kit uses) for moving USDC from a chain to Arc. */
export function useForwardFee(sourceChainId: number, enabled: boolean) {
  const src = CCTP_DOMAINS[sourceChainId]
  const dst = CCTP_DOMAINS[ARC_CHAIN_ID]
  return useQuery<FeeTier | undefined>({
    queryKey: ['universal-forward-fee', src, dst],
    enabled: enabled && src !== undefined && dst !== undefined && sourceChainId !== ARC_CHAIN_ID,
    staleTime: 30_000,
    retry: 1,
    queryFn: async () => tierFor(await fetchOfficialFeeTiers(src, dst), 'FAST'),
  })
}

export interface CctpProgress {
  /** False while Circle has not indexed the burn (or it is not a CCTP burn at all) */
  known: boolean
  status: CctpStatus | 'burn-failed'
  iris?: IrisMessage | null
  destinationTx?: Hex
  note?: string
}

/**
 * Follows one real CCTP burn: Circle's message service for the attestation, the source chain for the burn receipt, and the
 * Arc chain for the arrival. "completed" only when the destination check passes.
 */
export function useCctpProgress(burnHash: Hex | undefined, sourceChainId: number | undefined) {
  return useQuery<CctpProgress>({
    queryKey: ['universal-cctp', burnHash],
    enabled: Boolean(burnHash && sourceChainId !== undefined),
    refetchInterval: (q) => (q.state.data && (q.state.data.status === 'completed' || q.state.data.status === 'failed' || q.state.data.status === 'burn-failed') ? false : 10_000),
    retry: 1,
    queryFn: async (): Promise<CctpProgress> => {
      const domain = sourceChainId !== undefined ? CCTP_DOMAINS[sourceChainId] : undefined
      if (!burnHash || domain === undefined || sourceChainId === undefined) throw new Error('This network is not a CCTP network known to FLUXORA.')
      const source = getPublicClient(config, { chainId: asChainId(sourceChainId) })
      let burnFailed = false
      try {
        const receipt = await source?.getTransactionReceipt({ hash: burnHash })
        burnFailed = receipt?.status === 'reverted'
      } catch {
        // not mined yet, or the source RPC is busy: Circle's answer below decides what is shown
      }
      if (burnFailed) return { known: true, status: 'burn-failed', note: 'The burn transaction reverted, so no USDC left the source chain.' }
      const iris = await fetchIris(domain, burnHash)
      if (!iris) return { known: false, status: 'attesting', iris, note: "Circle's message service has not seen this transaction yet." }
      const dest = await verifyDestination(getPublicClient(config, { chainId: asChainId(ARC_CHAIN_ID) }) as never, iris)
      return { known: true, status: deriveStatus({ iris, destinationVerified: dest.verified }), iris, destinationTx: dest.txHash, note: dest.note }
    },
  })
}
