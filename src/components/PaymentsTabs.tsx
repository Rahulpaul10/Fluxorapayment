import clsx from 'clsx'
import type { View } from '@/lib/router'
import { PAYMENT_NAV } from '@/lib/navigation'
import { prefetchView } from '@/lib/viewLoaders'

/** The Payments section's own tab strip: Pay, Universal Pay, NanoPay and Agent Pay. Shown under the main menu on those pages. */
export function PaymentsTabs({ view, navigate }: { view: View; navigate: (v: View) => void }) {
  return (
    <nav aria-label="Payments" className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0" data-testid="payments-tabs">
      {PAYMENT_NAV.map((item) => {
        const active = item.view === view
        return (
          <button
            key={item.view}
            type="button"
            onClick={() => navigate(item.view)}
            onPointerEnter={() => prefetchView(item.view)}
            onTouchStart={() => prefetchView(item.view)}
            aria-current={active ? 'page' : undefined}
            data-view={item.view}
            className={clsx(
              'inline-flex min-h-[44px] shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition-colors',
              active ? 'border-[var(--a)] bg-[var(--a)]/15 text-white' : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/20 hover:text-white',
            )}
          >
            {item.label}
          </button>
        )
      })}
    </nav>
  )
}
