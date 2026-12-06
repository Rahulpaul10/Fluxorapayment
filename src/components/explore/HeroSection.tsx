import { ArrowRight, Compass, Plug } from 'lucide-react'
import { ConnectKitButton } from 'connectkit'
import { useAccount } from 'wagmi'
import type { View } from '@/lib/router'
import { Reveal } from '@/components/fx/Reveal'

const jump = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })

/**
 * The hero visual: a glowing orb inside three rings. Only the rings move, each turning slowly and gently (40s, 50s and 60s
 * per full turn) with a CSS transform. prefers-reduced-motion stops them (see index.css). It always sits inside its own box,
 * and its glow is kept within that box's margin so it is never clipped or adds a horizontal scroll.
 */
function HeroVisual() {
  return (
    <div className="relative mx-auto h-[220px] w-[220px] max-w-full sm:h-[250px] sm:w-[250px] lg:h-[300px] lg:w-[300px]" aria-hidden="true">
      {/* Soft glow behind everything */}
      <div className="absolute inset-0 rounded-full bg-[radial-gradient(closest-side,rgb(130_87_255/0.55),rgb(39_217_255/0.22)_62%,transparent)]" />

      {/* Ring 1: clockwise, 40s per turn */}
      <div className="hero-ring animate-ringA" style={{ inset: '0%' }} />
      {/* Ring 2: counter-clockwise, 50s per turn */}
      <div className="hero-ring animate-ringB" style={{ inset: '15%', borderTopColor: 'var(--g1)', borderRightColor: 'var(--g2)' }} />
      {/* Ring 3: clockwise, 60s per turn */}
      <div className="hero-ring animate-ringC" style={{ inset: '30%' }} />

      {/* Centre orb (still) */}
      <div className="absolute inset-[39%]">
        <div className="orb-body h-full w-full">
          <div className="orb-hue" />
          <div className="orb-shade" />
        </div>
      </div>
    </div>
  )
}

/** Two columns: the headline and actions on the left, the compact orb on the right. */
export function HeroSection({ navigate, walletCta }: { navigate: (v: View, search?: string) => void; /** What the main button does once a wallet is connected. Defaults to opening the dashboard. */ walletCta?: { label: string; onClick: () => void } }) {
  const { isConnected } = useAccount()
  return (
    <section aria-labelledby="explore-h" className="relative grid items-center gap-8 overflow-x-clip lg:grid-cols-[1.2fr_0.8fr] lg:gap-10">
      <Reveal className="relative z-10 max-w-2xl">
        <p className="badge-grad inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-white">
          <Compass size={14} aria-hidden="true" /> Explore Arc
        </p>
        <h1 id="explore-h" className="mt-5 text-balance font-display text-[clamp(2.5rem,5.5vw,4.25rem)] font-bold leading-[1.03] tracking-[-0.045em] text-white">
          Everything about Arc, <span className="gradient-text">in one wallet.</span>
        </h1>
        <p className="mt-4 max-w-xl text-pretty text-base text-slate-300 sm:text-lg">Learn what Arc is, check the network live and discover who builds on it.</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {isConnected ? (
            <button type="button" className="btn-primary !min-h-[52px] px-7 text-base" onClick={walletCta?.onClick ?? (() => navigate('dashboard'))}>
              {walletCta?.label ?? 'Open my wallet'} <ArrowRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <ConnectKitButton.Custom>
              {({ show, isConnecting }) => (
                <button type="button" className="btn-primary !min-h-[52px] px-7 text-base" onClick={show} disabled={isConnecting}>
                  <Plug size={18} aria-hidden="true" /> {isConnecting ? 'Connecting…' : 'Connect wallet'}
                </button>
              )}
            </ConnectKitButton.Custom>
          )}
          <button type="button" className="btn-ghost !min-h-[52px] px-6 text-base" onClick={() => jump('overview')}>
            Explore Arc
          </button>
        </div>
      </Reveal>
      <HeroVisual />
    </section>
  )
}
