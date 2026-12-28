import { ConnectKitButton } from 'connectkit'
import { useAccount } from 'wagmi'
import { ArrowRight } from 'lucide-react'
import type { View } from '@/lib/router'
import { CIRCLE_FEATURES, type CircleFeature } from '@/lib/circleFeatures'

import { prefetchView } from '@/lib/viewLoaders'
import { Reveal } from '@/components/fx/Reveal'
import { SectionHeader } from '@/components/explore/SectionHeader'

/** Only features that work are shown. Anything not live is hidden completely, with no placeholder. */
const WORKING = CIRCLE_FEATURES.filter((f) => f.status === 'live')

function FeatureCard({ f, connected, navigate, connect }: { f: CircleFeature; connected: boolean; navigate: (v: View, search?: string) => void; connect: () => void }) {
  const Icon = f.icon
  const soon = f.status === 'soon'
  const open = () => {
    if (!f.action) return
    if ('url' in f.action) window.open(f.action.url, '_blank', 'noopener,noreferrer')
    else navigate(f.action.view, f.action.search)
  }
  return (
    <article
      id={`feature-${f.id}`}
      tabIndex={-1}
      aria-labelledby={`feature-${f.id}-t`}
      data-testid="circle-feature"
      data-status={f.status}
      className="glass lift flex h-full scroll-mt-28 flex-col gap-3 rounded-3xl p-5 outline-none"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="badge-grad flex h-12 w-12 items-center justify-center rounded-2xl text-[var(--g2)]"><Icon size={22} aria-hidden="true" /></span>
        {soon && <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-200">Coming soon</span>}
      </div>
      <div>
        <h3 id={`feature-${f.id}-t`} className="font-display text-lg font-semibold tracking-[-0.01em] text-white">{f.title}</h3>
        <p className="mt-1 text-[15px] text-slate-300">{f.description}</p>
        <p className="mt-2 text-xs text-slate-400">{f.note}</p>
      </div>
      {soon ? (
        <button type="button" disabled className="btn-ghost mt-auto !min-h-[48px] w-full">{f.button}</button>
      ) : connected ? (
        <button
          type="button"
          className="btn-primary mt-auto !min-h-[48px] w-full"
          onClick={open}
          onPointerEnter={() => f.action && 'view' in f.action && prefetchView(f.action.view)}
        >
          {f.button} <ArrowRight size={16} aria-hidden="true" />
        </button>
      ) : (
        <button type="button" className="btn-ghost mt-auto !min-h-[48px] w-full" onClick={connect}>Connect wallet to use</button>
      )}
    </article>
  )
}

/** The dashboard's feature cards: what each feature does, with real buttons only. Circle is credited in the notes and the footer. */
export function CircleFeatures({ navigate }: { navigate: (v: View, search?: string) => void }) {
  const { isConnected } = useAccount()
  return (
    <section id="circle-features" aria-labelledby="circle-h" className="scroll-mt-28 space-y-6">
      <Reveal>
        <SectionHeader id="circle-h" title="Payment features" />
      </Reveal>
      <ConnectKitButton.Custom>
        {({ show }) => (
          <ul className="grid gap-5 md:grid-cols-3">
            {WORKING.map((f, i) => (
              <Reveal as="li" key={f.id} index={i % 3}>
                <FeatureCard f={f} connected={isConnected} navigate={navigate} connect={() => show?.()} />
              </Reveal>
            ))}
          </ul>
        )}
      </ConnectKitButton.Custom>
    </section>
  )
}
