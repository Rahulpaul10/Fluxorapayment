import { ArrowUpRight, Gauge, Layers, ShieldCheck, Sparkles, Timer, Wallet } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useArcContent } from '@/hooks/useArcContent'
import { Reveal } from '@/components/fx/Reveal'
import { SectionHeader } from './SectionHeader'

const ICONS: LucideIcon[] = [Wallet, Gauge, Timer, Layers, ShieldCheck, Sparkles]

/** "What is Arc?" in Arc's own words: every sentence below is a description published in Arc's documentation, with its link. */
export function Overview() {
  const { state } = useArcContent()
  const docs = state.content.docs.overview
  const [lead, ...rest] = docs
  if (!lead) return null
  return (
    <section id="overview" aria-labelledby="ov-h" className="scroll-mt-28 space-y-6">
      <Reveal>
        <SectionHeader id="ov-h" title="What is Arc?" />
      </Reveal>
      <Reveal index={1}>
        <figure className="surface-hero rounded-3xl p-6 sm:p-8">
          <blockquote className="text-pretty font-display text-xl font-semibold leading-snug tracking-[-0.02em] text-white sm:text-2xl lg:text-[1.75rem]">{lead.summary}</blockquote>
          <figcaption className="mt-4 text-sm text-slate-400">
            From Arc's documentation:{' '}
            <a href={lead.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--g2)] underline underline-offset-2">
              {lead.title}
            </a>
          </figcaption>
        </figure>
      </Reveal>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rest.map((d, i) => {
          const Icon = ICONS[(i + 1) % ICONS.length]
          return (
            <Reveal as="li" key={d.url} index={i}>
              <a href={d.url} target="_blank" rel="noopener noreferrer" className="glass lift group flex h-full flex-col gap-3 rounded-3xl p-5">
                <span className="flex items-center justify-between">
                  <span className="badge-grad flex h-12 w-12 items-center justify-center rounded-2xl text-[var(--g2)]"><Icon size={22} aria-hidden="true" /></span>
                  <ArrowUpRight size={18} className="text-slate-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[var(--g2)]" aria-hidden="true" />
                </span>
                <span className="font-display text-lg font-semibold tracking-[-0.01em] text-white">{d.title}</span>
                <span className="line-clamp-4 text-[15px] text-slate-400">{d.summary}</span>
                <span className="sr-only">Opens Arc documentation in a new tab</span>
              </a>
            </Reveal>
          )
        })}
      </ul>
    </section>
  )
}
