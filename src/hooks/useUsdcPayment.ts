import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { erc20Abi, getAddress, isAddress, type Hex } from 'viem'
import { useAccount, usePublicClient } from 'wagmi'
import { ARC_CHAIN_ID } from '@/config/networks'
import { useTokenBalances } from '@/hooks/useBalances'
import { useGuardedWrite } from '@/hooks/useGuardedWallet'
import { useArcWallet } from '@/hooks/useWallet'
import { useSingleFlight } from '@/hooks/useSingleFlight'
import { useUsdcCompliance } from '@/hooks/useUsdcCompliance'
import { arcGasCostUsdc, getFees, prepaidGasReserveUsdc } from '@/lib/fees'
import { checkSend } from '@/lib/sendReserve'
import { parseTxError } from '@/lib/errors'
import { recordActivity } from '@/lib/activity'
import { fmtToken } from '@/lib/format'
import { USDC } from '@/lib/tokens'
import type { DeliveryExpectation } from '@/lib/circleUsdc'
import { addPaymentRecord, type PaymentKind } from '@/lib/paymentRecords'

export interface PaymentTarget {
  recipient?: string
  /** USDC, raw 6 decimals */
  amountRaw?: bigint
  merchantName?: string
  merchantLabel?: string
  purpose?: string
  kind: PaymentKind
  /** Universal Pay: the CCTP burn that funded this payment */
  burnHash?: Hex
  sourceChainId?: number
}

/**
 * One real USDC payment on Arc: a plain ERC-20 transfer from the connected wallet to the recipient. Everything it
 * reports (balance, fee, compliance, status) is read from the chain; it never signs or sends anything until `send()`
 * is called by a person pressing a button, and it refuses to send twice at once.
 */
export function usePaymentTransfer(t: PaymentTarget) {
  const { address } = useAccount()
  const { onArc } = useArcWallet()
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })
  const balances = useTokenBalances()
  const { writeContractAsync } = useGuardedWrite({ walletManagedFees: true })
  const once = useSingleFlight()
  const [hash, setHash] = useState<Hex>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const recipient = t.recipient && isAddress(t.recipient) ? getAddress(t.recipient) : undefined
  const amount = t.amountRaw !== undefined && t.amountRaw > 0n ? t.amountRaw : undefined
  const usdcRaw = balances.rows.find((r) => r.token.symbol === 'USDC')?.raw
  const compliance = useUsdcCompliance({ sender: address, recipient }, Boolean(recipient))

  const gas = useQuery({
    queryKey: ['usdc-payment-gas', address, recipient, amount?.toString()],
    enabled: Boolean(client && address && recipient && amount && onArc),
    staleTime: 15_000,
    retry: 1,
    queryFn: async () => {
      if (!client || !address || !recipient || !amount) throw new Error('not ready')
      const [units, fees] = await Promise.all([client.estimateContractGas({ account: address, address: USDC.address, abi: erc20Abi, functionName: 'transfer', args: [recipient, amount] }), getFees(client, ARC_CHAIN_ID)])
      return { units, cost: arcGasCostUsdc(units, fees.maxFeePerGas), reserve: prepaidGasReserveUsdc(units, fees.maxFeePerGas) }
    },
  })

  const verdict = amount ? checkSend({ isUsdc: true, amount, tokenBalance: usdcRaw, usdcBalance: usdcRaw, reserve: gas.data?.reserve }) : undefined
  let problem: string | undefined
  if (!address) problem = 'Connect your wallet.'
  else if (!onArc) problem = 'Switch your wallet to Arc.'
  else if (recipient && address.toLowerCase() === recipient.toLowerCase()) problem = 'You cannot pay your own address.'
  else if (compliance.blocked) problem = compliance.blocked.message
  else if (verdict?.kind === 'insufficient-balance') problem = `Not enough USDC. You have ${usdcRaw !== undefined ? fmtToken(usdcRaw, 6, 6) : '0'} USDC on Arc.`
  else if (verdict?.kind === 'insufficient-gas') problem = `Not enough USDC once the network fee (about ${fmtToken(verdict.reserve, 6, 6)} USDC) is kept back. The most you can pay is ${fmtToken(verdict.max, 6, 6)} USDC.`
  else if (gas.isError) problem = `The payment could not be checked: ${parseTxError(gas.error).message}`
  const checking = Boolean(recipient && amount && !problem && (gas.isLoading || verdict?.kind === 'fee-unknown' || usdcRaw === undefined))
  const ready = Boolean(recipient && amount && !problem && !checking && verdict?.kind === 'ok')

  const delivery: DeliveryExpectation | undefined = recipient && amount ? { tokenAddress: USDC.address, symbol: 'USDC', decimals: 6, to: recipient, amount } : undefined

  const send = () =>
    once(async () => {
      if (!ready || !address || !recipient || !amount || busy) return undefined
      setBusy(true)
      setError(undefined)
      try {
        // The guard estimates first (a payment that would revert never reaches the wallet) and refuses a wallet on another account.
        const h = await writeContractAsync({ chainId: ARC_CHAIN_ID, account: address, address: USDC.address, abi: erc20Abi, functionName: 'transfer', args: [recipient, amount] })
        recordActivity({ hash: h, kind: 'payment', chainId: ARC_CHAIN_ID, account: address, summary: `Paid ${fmtToken(amount, 6, 6)} USDC to ${t.merchantName ?? recipient}`, note: t.purpose })
        addPaymentRecord({ hash: h, kind: t.kind, merchantAddress: recipient, merchantName: t.merchantName, merchantLabel: t.merchantLabel, amountRaw: amount.toString(), createdAt: Date.now(), burnHash: t.burnHash, sourceChainId: t.sourceChainId, purpose: t.purpose })
        setHash(h)
        return h
      } catch (e) {
        const p = parseTxError(e)
        setError(p.rejected ? 'You cancelled the payment in your wallet. Nothing was sent.' : p.message)
        return undefined
      } finally {
        setBusy(false)
      }
    })

  return {
    address, onArc, recipient, amount, usdcRaw, gas: gas.data, gasLoading: gas.isLoading, problem, checking, ready, busy, hash, error, delivery,
    reset: () => { setHash(undefined); setError(undefined) },
    send,
  }
}
