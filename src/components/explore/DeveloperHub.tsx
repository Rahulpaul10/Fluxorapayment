import { ArrowUpRight, BookOpen, ChevronDown, Code2, GitBranch, Terminal, Wrench } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { DocLink } from '@/content/arcContent'
import { useArcContent } from '@/hooks/useArcContent'
import { Reveal } from '@/components/fx/Reveal'

/** Official starting points that arc.io itself links from its navigation. */
const OFFICIAL = [
  { title: 'Arc documentation', url: 'https://docs.arc.io', note: 'Guides, APIs and specs' },
  { title: 'Arc Studio', url: 'https://studio.arc.io/', note: 'Build AI-powered Arc apps' },
  { title: 'Circle faucet', url: 'https://faucet.circle.com/', note: 'Testnet USDC and EURC' },
] as const

function Block({ title, icon: Icon, links, index }: { title: string; icon: LucideIcon; links: DocLink[]; index: number }) {
  return (
    <Reveal index={index} className="h-full">
      <div className="glass flex h-full flex-col rounded-3xl p-5">
        <h3 className="mb-2 flex items-center gap-2.5 font-display text-lg font-semibold tracking-[-0.01em] text-white">
          <span className="badge-grad flex h-9 w-9 items-center justify-center rounded-xl text-[var(--g2)]"><Icon size={17} aria-hidden="true" /></span> {title}
        </h3>
        <ul className="divide-y divide-white/10">
          {links.map((d) => (
            <li key={d.url}>
              <a href={d.url} target="_blank" rel="noopener noreferrer" className="group flex min-h-[64px] items-start justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-white">{d.title}</span>
                  <span className="mt-0.5 line-clamp-2 text-sm text-slate-400">{d.summary}</span>
                </span>
                <ArrowUpRight size={16} className="mt-1 shrink-0 text-slate-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[var(--g2)]" aria-hidden="true" />
                <span className="sr-only">Opens in a new tab</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Reveal>
  )
}

/** Where Arc's open-source tools publish their releases (not shown on the page itself any more). */
const RELEASES = [
  { title: 'arc-node releases', url: 'https://github.com/circlefin/arc-node/releases' },
  { title: 'arc-foundry releases', url: 'https://github.com/circlefin/arc-foundry/releases' },
] as const

/** Everything a developer needs, folded into one block so it adds no height until it is opened. */
export function DeveloperHub() {
  const { state } = useArcContent()
  const d = state.content.docs
  return (
    <section id="developers" aria-labelledby="dev-h" className="scroll-mt-28">
      <Reveal>
        <details className="glass group/d rounded-3xl open:pb-6">
          <summary className="flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-3 rounded-3xl px-5 py-3 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-3">
              <span className="badge-grad flex h-10 w-10 items-center justify-center rounded-xl text-[var(--g2)]"><Terminal size={18} aria-hidden="true" /></span>
              <span>
                <span id="dev-h" className="block font-display text-xl font-bold tracking-[-0.02em] text-white">Developer hub</span>
                <span className="block text-sm text-slate-400">Docs, tools and releases</span>
              </span>
            </span>
            <ChevronDown size={20} className="shrink-0 text-slate-400 transition-transform group-open/d:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-5 px-5 pt-2">
            <ul className="grid gap-4 md:grid-cols-3">
              {OFFICIAL.map((o) => (
                <li key={o.url}>
                  <a href={o.url} target="_blank" rel="noopener noreferrer" className="surface-hero lift group/l flex h-full min-h-[84px] items-center justify-between gap-4 rounded-2xl p-4">
                    <span>
                      <span className="block font-display text-base font-semibold text-white">{o.title}</span>
                      <span className="text-sm text-slate-300">{o.note}</span>
                    </span>
                    <ArrowUpRight size={18} className="shrink-0 text-[var(--g2)]" aria-hidden="true" />
                    <span className="sr-only">Opens in a new tab</span>
                  </a>
                </li>
              ))}
            </ul>
            <div className="grid items-stretch gap-4 lg:grid-cols-3">
              <Block index={0} title="Build and deploy" icon={Code2} links={d.developer} />
              <Block index={1} title="Network references" icon={BookOpen} links={d.network} />
              <Block index={2} title="Tools and providers" icon={Wrench} links={d.tools} />
            </div>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-400">
              <span className="flex items-center gap-1.5"><GitBranch size={15} aria-hidden="true" /> Releases</span>
              {RELEASES.map((r) => (
                <a key={r.url} href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-[var(--g2)] underline underline-offset-2">
                  {r.title} <ArrowUpRight size={13} aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span>
                </a>
              ))}
            </p>
          </div>
        </details>
      </Reveal>
    </section>
  )
}
