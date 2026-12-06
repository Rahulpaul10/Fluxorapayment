import type { View } from '@/lib/router'
import { HeroSection } from '@/components/explore/HeroSection'
import { StatsStrip } from '@/components/explore/StatsStrip'
import { Overview } from '@/components/explore/Overview'
import { Ecosystem } from '@/components/explore/Ecosystem'
import { LatestNews } from '@/components/explore/LatestNews'
import { DeveloperHub } from '@/components/explore/DeveloperHub'
import { Reveal } from '@/components/fx/Reveal'

/**
 * Explore Arc, kept short: hero, live network numbers, what Arc is, the ecosystem, the latest three posts, then the
 * footer (added by the page shell). The developer links wait in one collapsed block at the end.
 * It is the home page while no wallet is connected; the wallet connects from the top bar on every page.
 */
export function Explore({ navigate }: { navigate: (v: View, search?: string) => void }) {
  return (
    <div className="space-y-16 lg:space-y-20">
      <div className="space-y-8">
        <HeroSection navigate={navigate} />
        <Reveal index={1}>
          <StatsStrip />
        </Reveal>
      </div>
      <Overview />
      <Ecosystem />
      <LatestNews />
      <DeveloperHub />
    </div>
  )
}
