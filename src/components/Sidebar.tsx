import { memo, useEffect, useRef } from 'react'
import clsx from 'clsx'
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import type { View } from '@/lib/router'
import { CIRCLE_NAV, MAIN_NAV, MORE_NAV, activeNavView, navKey, scrollToAnchor, type NavItem } from '@/lib/navigation'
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
        'group relative flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-3 text-sm font-semibold transition-colors',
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

/**
 * The main menu. On desktop it is a collapsible left sidebar (icons only when collapsed); on phones and tablets the
 * same menu slides in from the left as a drawer, opened from the top bar. It replaces the old bottom tab bar.
 */
export function Sidebar({ view, navigate, collapsed, onToggle, open, onClose }: { view: View; navigate: (v: View) => void; collapsed: boolean; onToggle: () => void; open: boolean; onClose: () => void }) {
  const active = activeNavView(view)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const go = (item: NavItem) => {
    // A Circle feature entry opens the dashboard and scrolls to its card; every other entry opens its own page.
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
          <nav className="flex flex-col gap-1" aria-label="Main" data-testid="sidebar-nav">
            {MAIN_NAV.map((item) => (
              <NavButton key={navKey(item)} item={item} active={item.view === active} collapsed={collapsed} onClick={go} />
            ))}
            <p className={clsx('label px-3 pb-1 pt-6', collapsed && 'lg:hidden')}>Powered by Circle</p>
            {collapsed && <span className="mx-3 my-3 h-px bg-white/10 max-lg:hidden" aria-hidden="true" />}
            {CIRCLE_NAV.map((item) => (
              <NavButton key={navKey(item)} item={item} active={!item.anchor && item.view === active} collapsed={collapsed} onClick={go} />
            ))}
            <p className={clsx('label px-3 pb-1 pt-6', collapsed && 'lg:hidden')}>More</p>
            {collapsed && <span className="mx-3 my-3 h-px bg-white/10 max-lg:hidden" aria-hidden="true" />}
            {MORE_NAV.map((item) => (
              <NavButton key={navKey(item)} item={item} active={item.view === active} collapsed={collapsed} onClick={go} />
            ))}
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
