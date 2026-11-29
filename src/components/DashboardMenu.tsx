import { useEffect, useRef, useState } from 'react'
import { ChevronRight, MoreVertical, X } from 'lucide-react'
import type { View } from '@/lib/router'
import { VIEW_THEMES } from '@/lib/theme'
import { prefetchView } from '@/lib/viewLoaders'

interface Item { view: View; label: string; hint: string }

/** The Circle and payment features, then the everyday pages. Each opens its own page; nothing here sends anything. */
const FEATURES: Item[] = [
  { view: 'universal', label: 'Universal Pay', hint: 'Bridge USDC to Arc, then pay a merchant' },
  { view: 'nanopay', label: 'NanoPay', hint: 'Small USDC payments' },
  { view: 'agent', label: 'Agent Pay', hint: 'Local payment assistant, with your approval' },
  { view: 'circle', label: 'Circle Integrations', hint: 'What FLUXORA uses, and what it does not' },
]
const PAGES: Item[] = [
  { view: 'history', label: 'Transaction History', hint: 'Everything onchain, in one list' },
  { view: 'settings', label: 'Settings', hint: 'Address book, FluxoraPay, preferences' },
]

function Row({ item, onPick }: { item: Item; onPick: (v: View) => void }) {
  const Icon = VIEW_THEMES[item.view].icon
  return (
    <button
      type="button"
      role="menuitem"
      onClick={() => onPick(item.view)}
      onPointerEnter={() => prefetchView(item.view)}
      onTouchStart={() => prefetchView(item.view)}
      className="tap flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-white/5 focus-visible:bg-white/10"
      data-testid="menu-item"
      data-view={item.view}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--a)]/15 text-[var(--a)]" aria-hidden="true"><Icon size={18} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-white">{item.label}</span>
        <span className="block truncate text-xs text-slate-400">{item.hint}</span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-slate-500" aria-hidden="true" />
    </button>
  )
}

/**
 * The vertical three-dot menu in the Dashboard's wallet header. A bottom sheet on a phone and a small card on wider
 * screens. It closes on a choice, on Escape and on a tap outside it, and returns focus to the button.
 */
export function DashboardMenu({ navigate }: { navigate: (v: View) => void }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
      if (e.key === 'Tab') {
        // keep keyboard focus inside the open menu
        const items = [...(sheet.current?.querySelectorAll<HTMLElement>('button') ?? [])]
        if (items.length === 0) return
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    sheet.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const button = trigger.current
    return () => {
      document.removeEventListener('keydown', onKey)
      button?.focus()
    }
  }, [open])

  const pick = (view: View) => {
    setOpen(false)
    navigate(view)
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="btn-ghost !min-h-[44px] !min-w-[44px] !px-0"
        onClick={() => setOpen(true)}
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="dashboard-menu-button"
      >
        <MoreVertical size={18} aria-hidden="true" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-start sm:justify-end sm:p-4 sm:pt-20" onClick={() => setOpen(false)} role="presentation" data-testid="dashboard-menu-backdrop">
          <div
            ref={sheet}
            role="menu"
            aria-label="More options"
            className="glass animate-rise w-full max-w-sm rounded-t-[28px] p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-[28px]"
            onClick={(e) => e.stopPropagation()}
            data-testid="dashboard-menu"
          >
            <div className="flex items-center justify-between px-2 pb-1">
              <p className="label">More</p>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="-m-1 flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:text-white">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-0.5">{FEATURES.map((i) => <Row key={i.view} item={i} onPick={pick} />)}</div>
            <div className="my-2 border-t border-white/10" role="separator" />
            <div className="space-y-0.5">{PAGES.map((i) => <Row key={i.view} item={i} onPick={pick} />)}</div>
          </div>
        </div>
      )}
    </>
  )
}
