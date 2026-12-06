import type { View } from '@/lib/router'
import { HeroSection } from '@/components/explore/HeroSection'
import { StatsStrip } from '@/components/explore/StatsStrip'
import { Overview } from '@/components/explore/Overview'
import { Ecosystem } from '@/components/explore/Ecosystem'
import { LatestNews } from '@/components/explore/LatestNews'
import { DeveloperHub } from '@/components/explore/DeveloperHub'
import { QuickActions } from '@/components/dashboard/QuickActions'
import { WalletOverview } from '@/components/dashboard/WalletOverview'
import { CircleFeatures } from '@/components/CircleFeatures'
import { Reveal } from '@/components/fx/Reveal'

/**
 * The home page, one page for everyone: hero and live network numbers, quick actions, Circle features, then
 * balances and activity (a Connect wallet prompt until a wallet is connected), what Arc is, the ecosystem and the
 * latest posts. The footer comes from the page shell.
 */
export function Dashboard({ navigate }: { navigate: (v: View, search?: string) => void }) {
  const toBalances = () =>
    document.getElementById('balances')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
  return (
    <div className="space-y-16 lg:space-y-20">
      <div className="space-y-8">
        <HeroSection navigate={navigate} walletCta={{ label: 'View my balances', onClick: toBalances }} />
        <Reveal index={1}>
          <StatsStrip />
        </Reveal>
      </div>
      <QuickActions navigate={navigate} />
      <CircleFeatures navigate={navigate} />
      <WalletOverview navigate={navigate} />
      <Overview />
      <Ecosystem />
      <LatestNews />
      <DeveloperHub />
    </div>
  )
}
