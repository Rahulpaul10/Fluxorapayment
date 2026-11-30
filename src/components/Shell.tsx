import { memo, type ReactNode } from 'react'
import clsx from 'clsx'
import type { View } from '@/lib/router'
import { ViewContext, VIEW_THEMES } from '@/lib/theme'
import { MAIN_NAV, MORE_NAV, activeNavView, isPaymentView, type NavItem } from '@/lib/navigation'
import { Header } from './Header'
import { Wordmark } from './Logo'
import { ConnectionStatus } from './ConnectionStatus'
import { BackButton } from './BackButton'
import { NetworkBanner } from './NetworkBanner'
import { MobileNav } from './MobileNav'
import { PaymentsTabs } from './PaymentsTabs'
import { prefetchView } from '@/lib/viewLoaders'

const NavButton = memo(function NavButton({ item, active, onClick }: { item: NavItem; active: boolean; onClick: (v: View) => void }) {
  const Icon = VIEW_THEMES[item.view].icon
  const view = item.view
  return (
    <button
      type="button"
      onClick={() => onClick(view)}
      // Start loading the page as soon as the user shows intent, so the click lands on a page that is ready.
      onPointerEnter={() => prefetchView(view)}
      onFocus={() => prefetchView(view)}
      onTouchStart={() => prefetchView(view)}
      aria-current={active ? 'page' : undefined}
      data-view={view}
      data-testid="nav-item"
      className={clsx(
        'flex items-center rounded-2xl font-semibold transition-colors',
        'min-h-[48px] w-full gap-3 px-3 text-sm',
        active ? 'bg-white/[0.08] text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white',
      )}
    >
      <Icon size={18} className={active ? 'text-[var(--a)]' : undefined} />
      <span>{item.label}</span>
    </button>
  )
})

export function Shell({ view, navigate, children }: { view: View; navigate: (v: View) => void; children: ReactNode }) {
  const active = activeNavView(view)
  return (
    <ViewContext.Provider value={view}>
      <div className="min-h-dvh">
        <div className="lg:flex">
          {/* Desktop sidebar: the main menu, then the other pages */}
          <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col justify-between overflow-y-auto border-r border-white/5 bg-navy-900 p-5 lg:flex">
            <div>
              <button type="button" onClick={() => navigate('dashboard')} className="mb-6 mt-1 px-1" aria-label="FLUXORA home">
                <Wordmark size={34} />
              </button>
              <nav className="flex flex-col gap-1" aria-label="Main" data-testid="sidebar-nav">
                {MAIN_NAV.map((item) => (
                  <NavButton key={item.view} item={item} active={item.view === active} onClick={navigate} />
                ))}
                <p className="label px-3 pb-1 pt-5">More</p>
                {MORE_NAV.map((item) => (
                  <NavButton key={item.view} item={item} active={item.view === active} onClick={navigate} />
                ))}
              </nav>
            </div>
            <ConnectionStatus variant="card" />
          </aside>

          <div className="min-w-0 flex-1">
            <Header onHome={() => navigate('dashboard')} />
            {/* On phones the bottom menu sits over the end of the page, so the page keeps room for it. */}
            <main className="mx-auto w-full max-w-5xl px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-4 lg:px-8 lg:pb-16 lg:pt-6">
              <NetworkBanner />
              {view !== 'dashboard' && <BackButton navigate={navigate} />}
              {isPaymentView(view) && <PaymentsTabs view={view} navigate={navigate} />}
              {children}
            </main>
          </div>
        </div>
        <MobileNav view={view} navigate={navigate} />
      </div>
    </ViewContext.Provider>
  )
}
