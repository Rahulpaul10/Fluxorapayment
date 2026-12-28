import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { View } from '@/lib/router'
import { ViewContext } from '@/lib/theme'
import { isPaymentView } from '@/lib/navigation'
import { Header } from './Header'
import { BackButton } from './BackButton'
import { NetworkBanner } from './NetworkBanner'
import { PaymentsTabs } from './PaymentsTabs'
import { Sidebar } from './Sidebar'
import { Footer } from './Footer'
import { MeshBackground, Spotlight } from './fx/Spotlight'

const SIDEBAR_KEY = 'fluxora:sidebar:v1'

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === 'collapsed'
    } catch {
      return false
    }
  })
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, c ? 'expanded' : 'collapsed')
      } catch {
        /* storage blocked: the choice applies for this visit */
      }
      return !c
    })
  }, [])
  return { collapsed, toggle }
}

export function Shell({ view, navigate, children }: { view: View; navigate: (v: View) => void; children: ReactNode }) {
  const { collapsed, toggle } = useSidebarCollapsed()
  const [drawer, setDrawer] = useState(false)
  const closeDrawer = useCallback(() => setDrawer(false), [])

  // The drawer is for small screens only: close it when the window grows past the desktop breakpoint.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = () => mq.matches && setDrawer(false)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return (
    <ViewContext.Provider value={view}>
      <div className="min-h-dvh">
        <MeshBackground />
        <Spotlight />
        <a href="#main" className="skip-link">Skip to content</a>
        <div className="relative z-[1] lg:flex">
          <Sidebar view={view} navigate={navigate} collapsed={collapsed} onToggle={toggle} open={drawer} onClose={closeDrawer} />
          <div className="min-w-0 flex-1">
            <Header onHome={() => navigate('dashboard')} onMenu={() => setDrawer(true)} />
            <main id="main" className="mx-auto w-full max-w-[1280px] px-5 pb-8 pt-6 sm:px-8 lg:px-10 lg:pt-8">
              <NetworkBanner />
              {view !== 'dashboard' && view !== 'explore' && <BackButton navigate={navigate} />}
              {isPaymentView(view) && <PaymentsTabs view={view} navigate={navigate} />}
              {children}
              <Footer onOpenCircle={() => navigate('circle')} />
            </main>
          </div>
        </div>
      </div>
    </ViewContext.Provider>
  )
}
