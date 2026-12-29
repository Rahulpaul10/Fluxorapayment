import { useMemo, type ReactNode } from 'react'
import { createDAppKit, DAppKitProvider, useCurrentAccount, useCurrentClient, useCurrentWallet, useDAppKit } from '@mysten/dapp-kit-react'
import { ConnectButton } from '@mysten/dapp-kit-react/ui'
import { SuiGrpcClient } from '@mysten/sui/grpc'
import { SUI_GRPC_URL } from '@/config/sui'
import { withRetry } from '@/lib/retry'
import { SuiWalletContext, type SuiWalletApi } from './suiWallet'

/**
 * Mysten's official dApp Kit (React) on Sui Mainnet only. Any wallet that implements the Sui Wallet Standard is listed by
 * the connect dialog (Slush; Nightly and Phantom when their Sui Wallet Standard support is installed). The burner wallet
 * stays off. This file is loaded lazily, only when the Sui route is used, so it costs nothing elsewhere.
 */
const dAppKit = createDAppKit({
  networks: ['mainnet'],
  createClient: (network) => new SuiGrpcClient({ network, baseUrl: SUI_GRPC_URL }),
  slushWalletConfig: { appName: 'FLUXORA' },
  enableBurnerWallet: false,
})

declare module '@mysten/dapp-kit-react' {
  interface Register {
    dAppKit: typeof dAppKit
  }
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const DECLINED = /reject|declin|denied|cancel|user closed|refus/i

function Binding({ children }: { children: ReactNode }) {
  const kit = useDAppKit()
  const account = useCurrentAccount()
  const wallet = useCurrentWallet()
  const client = useCurrentClient()
  const api = useMemo<SuiWalletApi>(
    () => ({
      address: account?.address,
      walletName: wallet?.name,
      getBalance: async (coinType) => {
        if (!account) throw new Error('Connect a Sui wallet first')
        // A read: retried on a rate limit or a dropped connection. Never used for signing or sending.
        const r = await withRetry(() => client.core.getBalance({ owner: account.address, coinType }))
        return BigInt(r.balance.balance)
      },
      signAndExecute: async (tx) => {
        try {
          const r = await kit.signAndExecuteTransaction({ transaction: tx })
          if (r.$kind === 'FailedTransaction') return { ok: false, digest: r.FailedTransaction.digest, error: r.FailedTransaction.status.error?.message ?? 'The transaction failed on Sui.' }
          return { ok: true, digest: r.Transaction.digest }
        } catch (e) {
          const msg = errorText(e)
          return { ok: false, error: msg, rejected: DECLINED.test(msg) }
        }
      },
      waitForTx: async (digest, timeoutMs = 90_000) => {
        try {
          const r = await client.core.waitForTransaction({ digest, timeout: timeoutMs })
          if (r.$kind === 'FailedTransaction') return { ok: false, failed: true, error: r.FailedTransaction.status.error?.message ?? 'The transaction failed on Sui.' }
          return { ok: true }
        } catch (e) {
          return { ok: false, error: errorText(e) }
        }
      },
      ConnectControl: ConnectButton,
    }),
    [kit, account, wallet, client],
  )
  return <SuiWalletContext.Provider value={api}>{children}</SuiWalletContext.Provider>
}

export default function SuiRuntime({ children }: { children: ReactNode }) {
  return (
    <DAppKitProvider dAppKit={dAppKit}>
      <Binding>{children}</Binding>
    </DAppKitProvider>
  )
}
