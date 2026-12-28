import type { LucideIcon } from 'lucide-react'
import { ArrowLeftRight, Droplets, Waypoints } from 'lucide-react'
import type { View } from '@/lib/router'

/**
 * The features shown on the dashboard, presented under FLUXORA's own name. `status` is a claim about THIS app: 'live' only when
 * the button does something real today. Anything that is not 'live' is left out of the list.
 */
export interface CircleFeature {
  /** Also the id of the card on the dashboard ("feature-<id>"), which the sidebar links to */
  id: 'cctp' | 'stablefx' | 'faucet'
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
    title: 'CCTP V2',
    description: 'Cross-chain USDC transfers.',
    note: 'Burns USDC on one network and mints it on another, using Circle’s CCTP V2.',
    icon: Waypoints,
    status: 'live',
    button: 'Transfer USDC',
    action: { view: 'bridge' },
  },
  {
    id: 'stablefx',
    title: 'StableFX',
    description: 'Swap between USDC and EURC.',
    note: 'Executed through Uniswap pools on Arc.',
    icon: ArrowLeftRight,
    status: 'live',
    button: 'Swap USDC to EURC',
    action: { view: 'swap' },
  },
  {
    id: 'faucet',
    title: 'Faucet',
    description: 'Get testnet tokens.',
    note: 'Opens Circle’s faucet. Testnet funds only, not usable on Arc mainnet.',
    icon: Droplets,
    status: 'live',
    button: 'Get test funds',
    action: { url: 'https://faucet.circle.com/' },
  },
]
