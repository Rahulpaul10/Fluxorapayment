import { useEffect, useRef } from 'react'
import clsx from 'clsx'
import type { View } from '@/lib/router'
import { MAIN_NAV, EXPLORE_NAV, activeNavView, type NavItem } from '@/lib/navigation'
import { VIEW_THEMES } from '@/lib/theme'
import { prefetchView } from '@/lib/viewLoaders'

function Tab({ item, active, onClick }: { item: NavItem; active: boolean; onClick: (v: View) => void }) {
  const Icon = VIEW_THEMES[item.view].icon
  return (
    <button
      type="button"
      onClick={() => onClick(item.view)}
      onTouchStart={() => prefetchView(item.view)}
      aria-current={active ? 'page' : undefined}
      data-view={item.view}
      data-testid="nav-item"
      className={clsx(
        'relative flex min-h-[56px] min-w-[72px] flex-1 shrink-0 snap-start flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition-colors',
        active ? 'text-white' : 'text-slate-400 hover:text-white',
      )}
    >
      {active && <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-[var(--a)]" aria-hidden="true" />}
      <Icon size={20} className={active ? 'text-[var(--a)]' : undefined} aria-hidden="true" />
      <span className="max-w-full truncate">{item.label}</span>
    </button>
  )
}

/**
 * The phone and tablet menu: one compact row pinned to the bottom of the screen. It scrolls sideways when the
 * items do not all fit, and the current page is always scrolled into view. Hidden on desktop, where the sidebar shows the same items.
 */
export function MobileNav({ view, navigate }: { view: View; navigate: (v: View) => void }) {
  const active = activeNavView(view)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const box = scroller.current
    const el = box?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!box || !el) return
    const left = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2
    box.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
  }, [active])

  return (
    <nav
      aria-label="Main"
      data-testid="mobile-nav"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-navy-900 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div ref={scroller} className="no-scrollbar flex snap-x overflow-x-auto">
        {MAIN_NAV.map((item) => (
          <Tab key={item.view} item={item} active={item.view === active} onClick={navigate} />
        ))}
        <span className="my-3 w-px shrink-0 bg-white/10" role="separator" aria-hidden="true" />
        {EXPLORE_NAV.map((item) => (
          <Tab key={item.view} item={item} active={item.view === active} onClick={navigate} />
        ))}
      </div>
    </nav>
  )
}
