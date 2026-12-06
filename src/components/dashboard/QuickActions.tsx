import { ArrowDownToLine, ArrowLeftRight, ArrowUpRight, Landmark } from 'lucide-react'
import type { View } from '@/lib/router'
import { prefetchView } from '@/lib/viewLoaders'
import { Reveal } from '@/components/fx/Reveal'

const ACTIONS: { view: View; label: string; icon: typeof ArrowUpRight }[] = [
  { view: 'send', label: 'Send', icon: ArrowUpRight },
  { view: 'receive', label: 'Receive', icon: ArrowDownToLine },
  { view: 'swap', label: 'Swap', icon: ArrowLeftRight },
  { view: 'bridge', label: 'Bridge', icon: Landmark },
]

/** One row of four large buttons. Each opens its page, which asks for a wallet if none is connected. */
export function QuickActions({ navigate }: { navigate: (v: View, search?: string) => void }) {
  return (
    <section aria-label="Quick actions">
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {ACTIONS.map(({ view, label, icon: Icon }, i) => (
          <Reveal as="li" key={view} index={i}>
            <button
              type="button"
              onClick={() => navigate(view)}
              onPointerEnter={() => prefetchView(view)}
              onTouchStart={() => prefetchView(view)}
              className="glass lift flex min-h-[96px] w-full items-center justify-center gap-4 rounded-3xl px-4 font-display text-lg font-semibold tracking-[-0.01em] text-white"
            >
              <span className="badge-grad flex h-12 w-12 items-center justify-center rounded-2xl text-[var(--g2)]">
                <Icon size={22} aria-hidden="true" />
              </span>
              {label}
            </button>
          </Reveal>
        ))}
      </ul>
    </section>
  )
}
