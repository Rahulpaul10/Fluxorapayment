/**
 * Which Sui wallets this app has been checked with. "Verified" means a real Arc <-> Sui transfer was completed with that
 * wallet and recorded in docs/sui-bridge-audit.md. Nothing is verified yet, so the list is empty. Reading a vendor's
 * documentation is NOT verification: it only sets the expectation shown to the person.
 */
export const VERIFIED_SUI_WALLETS: readonly string[] = []

export type SuiWalletSupport = 'unsupported' | 'documented' | 'unverified'

export interface SuiWalletStatus {
  support: SuiWalletSupport
  /** short text shown next to the connected wallet */
  label: string
  /** whether the app lets a transfer start with this wallet */
  canTransfer: boolean
}

/**
 * Phantom: Phantom's own developer documentation says "Sui support has been deprecated", so the app does not start
 * transfers with it. Slush: Mysten's official wallet, documented to implement signTransaction and
 * signAndExecuteTransaction through the Wallet Standard. Nightly and every other wallet: unverified.
 */
export function suiWalletStatus(name: string | undefined): SuiWalletStatus | undefined {
  if (!name) return undefined
  const n = name.trim().toLowerCase()
  if (VERIFIED_SUI_WALLETS.some((w) => w.toLowerCase() === n)) return { support: 'documented', label: `${name} (verified)`, canTransfer: true }
  if (n.startsWith('phantom')) return { support: 'unsupported', label: `${name}: Phantom has deprecated Sui support`, canTransfer: false }
  if (n.startsWith('slush')) return { support: 'documented', label: `${name}: documented as compatible, not yet verified with a real transfer`, canTransfer: true }
  return { support: 'unverified', label: `${name}: not yet verified with a real transfer`, canTransfer: true }
}
