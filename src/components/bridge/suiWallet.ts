import { createContext, useContext, type ComponentType } from 'react'
import type { Transaction } from '@mysten/sui/transactions'

/**
 * What the bridge needs from a connected Sui wallet. The real implementation (SuiRuntime) wraps Mysten's dApp Kit; the
 * tests provide a fake that only records the requests it is asked to sign and never broadcasts anything.
 * The app never sees a Sui private key: the wallet signs.
 */
export interface SuiExecResult {
  ok: boolean
  digest?: string
  error?: string
  /** The person declined in the wallet */
  rejected?: boolean
}

export interface SuiWalletApi {
  address?: string
  walletName?: string
  /** Combined balance (coin objects plus address balance) of a coin type, in base units */
  getBalance: (coinType: string) => Promise<bigint>
  signAndExecute: (tx: Transaction) => Promise<SuiExecResult>
  /**
   * Waits until the digest is final and reports whether it succeeded. `failed` is true only when Sui reports the
   * transaction as executed and failed. A network error while waiting is NOT a failure: ok is false and failed is not set,
   * so the transfer stays open and can be checked again instead of being written off.
   */
  waitForTx: (digest: string, timeoutMs?: number) => Promise<{ ok: boolean; failed?: boolean; error?: string }>
  /** The wallet connect / switch / disconnect control */
  ConnectControl: ComponentType
}

export const SuiWalletContext = createContext<SuiWalletApi | undefined>(undefined)
export const useSuiWallet = (): SuiWalletApi => {
  const v = useContext(SuiWalletContext)
  if (!v) throw new Error('The Sui wallet provider is not mounted')
  return v
}
