import type { LucideIcon } from 'lucide-react'
import { ArrowLeftRight, Droplets, FileCode2, Landmark, Wallet } from 'lucide-react'
import type { View } from '@/lib/router'

/**
 * The Circle products shown on the dashboard. `status` is a claim about THIS app (see circleIntegrations.ts):
 * 'live' only when the button does something real today. Everything else says "Coming soon" and its button is off.
 */
export interface CircleFeature {
  /** Also the id of the card on the dashboard ("feature-<id>"), which the sidebar links to */
  id: 'cctp' | 'stablefx' | 'wallets' | 'contracts' | 'faucet'
  title: string
  description: string
  /** One short, honest line about what the app does with it today */
  note: string
  icon: LucideIcon
  status: 'live' | 'soon'
  button: string
  action?: { view: View; search?: string } | { url: string }
}

export const CIRCLE_FEATURES: CircleFeature[] = [
  {
    id: 'cctp',
    title: 'Cross-chain transfer (CCTP)',
    description: 'Move native USDC between chains.',
    note: 'Live between Arc and the other supported networks.',
    icon: Landmark,
    status: 'live',
    button: 'Transfer',
    action: { view: 'bridge' },
  },
  {
    id: 'stablefx',
    title: 'StableFX',
    description: 'Swap between USDC and EURC.',
    note: 'Runs through Uniswap pools on Arc, not Circle StableFX.',
    icon: ArrowLeftRight,
    status: 'live',
    button: 'Swap USDC to EURC',
    action: { view: 'swap' },
  },
  {
    id: 'wallets',
    title: 'Circle Wallets',
    description: 'Smart wallets, paymaster and account abstraction.',
    note: 'Not built in. On Arc gas is already USDC.',
    icon: Wallet,
    status: 'soon',
    button: 'Set up wallet',
  },
  {
    id: 'contracts',
    title: 'Contracts',
    description: 'Deploy pre-audited contract templates.',
    note: 'Not built into FLUXORA yet.',
    icon: FileCode2,
    status: 'soon',
    button: 'Deploy',
  },
  {
    id: 'faucet',
    title: 'Faucet',
    description: 'Get testnet USDC and EURC.',
    note: 'Opens Circle’s faucet. Testnet funds only, not for Arc mainnet.',
    icon: Droplets,
    status: 'live',
    button: 'Get test funds',
    action: { url: 'https://faucet.circle.com/' },
  },
]
