import type { View } from './router'

/** One entry in the main navigation. Every entry opens an existing page. */
export interface NavItem {
  view: View
  label: string
}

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

/** The pages that used to sit behind the three-dot menu or deeper in the app, still one tap away. */
export const MORE_NAV: NavItem[] = [
  { view: 'explore', label: 'Explore Arc' },
  { view: 'circle', label: 'Circle' },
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
