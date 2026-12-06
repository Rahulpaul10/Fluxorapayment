import type { LucideIcon } from 'lucide-react'
import { ArrowLeftRight, Landmark } from 'lucide-react'
import type { View } from './router'

/** One entry in the main navigation. Every entry opens an existing page. */
export interface NavItem {
  view: View
  label: string
  /** Replaces the page's own icon (used by the Circle feature entries, which share the dashboard page) */
  icon?: LucideIcon
  /** Id of an element on that page to scroll to. An entry with an anchor opens the dashboard card, not a page of its own. */
  anchor?: string
}

/** Stable key for a menu entry (two entries can share a page when they point at different cards). */
export const navKey = (item: NavItem): string => item.anchor ?? item.view

/** The main menu, in order. Activity is the History page; Payments is the Pay page (requests, receipts, payment links). */
export const MAIN_NAV: NavItem[] = [
  { view: 'dashboard', label: 'Dashboard' },
  { view: 'send', label: 'Send' },
  { view: 'receive', label: 'Receive' },
  { view: 'swap', label: 'Swap' },
  { view: 'bridge', label: 'Bridge' },
  { view: 'history', label: 'Activity' },
  { view: 'pay', label: 'Payments' },
  { view: 'settings', label: 'Settings' },
]

/** Circle's features that work, each linking to its card on the dashboard. */
export const CIRCLE_NAV: NavItem[] = [
  { view: 'dashboard', label: 'Cross-chain', icon: Landmark, anchor: 'feature-cctp' },
  { view: 'dashboard', label: 'StableFX', icon: ArrowLeftRight, anchor: 'feature-stablefx' },
]

/** Scrolls to an element that may not be on screen yet (the page is still opening). Gives up after about a second. */
export function scrollToAnchor(id: string, tries = 0): void {
  const el = document.getElementById(id)
  if (el) {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' })
    el.focus({ preventScroll: true })
  } else if (tries < 16) window.setTimeout(() => scrollToAnchor(id, tries + 1), 60)
}

/** The pages that used to sit behind the three-dot menu or deeper in the app, still one tap away. */
export const MORE_NAV: NavItem[] = [
  { view: 'explore', label: 'Explore Arc' },
  { view: 'analytics', label: 'Analytics' },
  { view: 'bridges', label: 'Bridge history' },
]

/** The Payments group: Pay plus the three payment tools. They share one tab strip under the main menu. */
export const PAYMENT_NAV: NavItem[] = [
  { view: 'pay', label: 'Pay' },
  { view: 'universal', label: 'Universal Pay' },
  { view: 'nanopay', label: 'NanoPay' },
  { view: 'agent', label: 'Agent Pay' },
]

export const isPaymentView = (view: View): boolean => PAYMENT_NAV.some((i) => i.view === view)

/** Which menu entry is highlighted for a page. Detail pages light up the entry they belong to. */
export function activeNavView(view: View): View {
  if (isPaymentView(view)) return 'pay'
  if (view === 'tx') return 'history'
  if (view === 'asset') return 'dashboard'
  return view
}
