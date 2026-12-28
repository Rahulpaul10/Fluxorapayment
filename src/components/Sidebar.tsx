import { memo, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { ExternalLink, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import type { View } from '@/lib/router'
import { EXPLORE_NAV, INFRA_NAV, MAIN_NAV, TOOLS_NAV, activeNavView, navKey, scrollToAnchor, type ExternalNavItem, type NavItem } from '@/lib/navigation'
import { VIEW_THEMES } from '@/lib/theme'
import { prefetchView } from '@/lib/viewLoaders'
import { Wordmark, LogoMark } from './Logo'
import { ConnectionStatus } from './ConnectionStatus'

const NavButton = memo(function NavButton({ item, active, collapsed, onClick }: { item: NavItem; active: boolean; collapsed: boolean; onClick: (item: NavItem) => void }) {
  const Icon = item.icon ?? VIEW_THEMES[item.view].icon
  const view = item.view
  return (
    <button
      type="button"
      onClick={() => onClick(item)}
      // Start loading the page as soon as the user shows intent, so the click lands on a page that is ready.
      onPointerEnter={() => prefetchView(view)}
      onFocus={() => prefetchView(view)}
      onTouchStart={() => prefetchView(view)}
      aria-current={active ? 'page' : undefined}
      aria-label={item.label}
      title={collapsed ? item.label : undefined}
      data-view={view}
      data-anchor={item.anchor}
      data-testid="nav-item"
      className={clsx(
        ROW,
        collapsed && 'lg:justify-center lg:px-0',
        active ? 'nav-active text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white',
      )}
    >
      {active && <span className="absolute -left-3 top-2.5 h-[calc(100%-20px)] w-1 rounded-full bg-gradient-to-b from-[var(--g1)] to-[var(--g2)] max-lg:hidden" aria-hidden="true" />}
      <Icon size={19} className={clsx('shrink-0', active ? 'text-[var(--g2)]' : undefined)} aria-hidden="true" />
      <span className={clsx(collapsed && 'lg:hidden')}>{item.label}</span>
    </button>
  )
})

const ROW = 'group relative flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-3 text-sm font-semibold transition-colors'

/** A link that leaves the app (opens in a new tab). */
function ExternalLinkItem({ item, collapsed }: { item: ExternalNavItem; collapsed: boolean }) {
  const Icon = item.icon
  return (
    <a
      href={item.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${item.label} (opens in a new tab)`}
      title={collapsed ? item.label : undefined}
      data-testid="nav-link"
      className={clsx(ROW, 'text-slate-400 hover:bg-white/5 hover:text-white', collapsed && 'lg:justify-center lg:px-0')}
    >
      <Icon size={19} className="shrink-0" aria-hidden="true" />
      <span className={clsx(collapsed && 'lg:hidden')}>{item.label}</span>
      <ExternalLink size={14} className={clsx('ml-auto shrink-0 opacity-60', collapsed && 'lg:hidden')} aria-hidden="true" />
    </a>
  )
}

/** One labelled section of the menu. Collapsed, the label becomes a thin divider. */
function NavGroup({ label, collapsed, first, children }: { label: string; collapsed: boolean; first?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className={clsx(!first && 'mt-5')}>
      {!first && collapsed && <span className="mx-3 mb-3 block h-px bg-white/10 max-lg:hidden" aria-hidden="true" />}
      <p id={id} className={clsx('label px-3 pb-2', collapsed && 'lg:hidden')}>{label}</p>
      <div className="flex flex-col gap-1">{children}</div>
    </div>
  )
}

/**
 * The main menu. On desktop it is a collapsible left sidebar (icons only when collapsed); on phones and tablets the
 * same menu slides in from the left as a drawer, opened from the top bar. It replaces the old bottom tab bar.
 */
export function Sidebar({ view, navigate, collapsed, onToggle, open, onClose }: { view: View; navigate: (v: View) => void; collapsed: boolean; onToggle: () => void; open: boolean; onClose: () => void }) {
  const active = activeNavView(view)
  const closeRef = useRef<HTMLButtonElement>(null)
  // The feature entry the visitor last chose on the dashboard. It stays highlighted until they leave that page.
  const [picked, setPicked] = useState<{ anchor: string; view: View }>()
  const pickedHere = picked !== undefined && picked.view === view

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const go = (item: NavItem) => {
    // A feature entry opens the dashboard and scrolls to its card; every other entry opens its own page.
    setPicked(item.anchor ? { anchor: item.anchor, view: item.view } : undefined)
    if (item.anchor) {
      if (view !== item.view) navigate(item.view)
      scrollToAnchor(item.anchor)
    } else navigate(item.view)
    onClose()
  }

  return (
    <>
      {open && <button type="button" aria-label="Close menu" tabIndex={-1} onClick={onClose} className="fixed inset-0 z-40 bg-black/60 lg:hidden" />}
      <aside
        id="main-sidebar"
        aria-label="Main menu"
        data-collapsed={collapsed}
        className={clsx(
          'fixed inset-y-0 left-0 z-50 flex w-[288px] flex-col justify-between overflow-y-auto border-r border-white/10 p-4',
          'bg-navy-900 transition-[transform,visibility] duration-300 ease-out lg:sticky lg:top-0 lg:z-30 lg:h-dvh lg:translate-x-0 lg:bg-navy-900/70 lg:backdrop-blur-xl lg:visible lg:shrink-0',
          collapsed ? 'lg:w-[88px]' : 'lg:w-[272px]',
          open ? 'translate-x-0 visible' : '-translate-x-full invisible',
        )}
      >
        <div>
          <div className={clsx('mb-6 mt-1 flex items-center justify-between gap-2 px-1', collapsed && 'lg:justify-center')}>
            <button type="button" onClick={() => go({ view: 'dashboard', label: 'Dashboard' })} aria-label="FLUXORA home" className="rounded-xl">
              <span className={clsx(collapsed && 'lg:hidden')}><Wordmark size={34} /></span>
              {collapsed && <span className="max-lg:hidden"><LogoMark size={34} /></span>}
            </button>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close menu" className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 lg:hidden">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Main" data-testid="sidebar-nav">
            <NavGroup label="Main menu" collapsed={collapsed} first>
              {MAIN_NAV.map((item) => (
                <NavButton key={navKey(item)} item={item} active={item.view === active && !(item.view === 'dashboard' && pickedHere)} collapsed={collapsed} onClick={go} />
              ))}
            </NavGroup>
            <NavGroup label="Payment infrastructure" collapsed={collapsed}>
              {INFRA_NAV.map((item) => (
                <NavButton key={navKey(item)} item={item} active={pickedHere && picked?.anchor === item.anchor} collapsed={collapsed} onClick={go} />
              ))}
            </NavGroup>
            <NavGroup label="Explore" collapsed={collapsed}>
              {EXPLORE_NAV.map((item) => (
                <NavButton key={navKey(item)} item={item} active={item.view === active} collapsed={collapsed} onClick={go} />
              ))}
            </NavGroup>
            <NavGroup label="Testnet tools" collapsed={collapsed}>
              {TOOLS_NAV.map((item) => (
                <ExternalLinkItem key={item.label} item={item} collapsed={collapsed} />
              ))}
            </NavGroup>
          </nav>
        </div>
        <div className="mt-6 space-y-3">
          <div className={clsx(collapsed && 'lg:hidden')}>
            <ConnectionStatus variant="card" />
          </div>
          <button
            type="button"
            onClick={onToggle}
            aria-pressed={collapsed}
            aria-controls="main-sidebar"
            className={clsx('flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3 text-sm font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white max-lg:hidden', collapsed && 'justify-center px-0')}
            title={collapsed ? 'Expand menu' : 'Collapse menu'}
          >
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
            <span className={clsx(collapsed && 'hidden')}>Collapse menu</span>
            <span className="sr-only">{collapsed ? 'Expand menu' : ''}</span>
          </button>
        </div>
      </aside>
    </>
  )
}
