import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { ArrowUpRight, Building2, Search, Users } from 'lucide-react'
import { GROUPS, buildListings, type Group, type Listing } from '@/content/arcContent'
import { useArcContent } from '@/hooks/useArcContent'
import { Reveal } from '@/components/fx/Reveal'
import { SectionHeader } from './SectionHeader'

const FIRST = 8
const MORE = 8
const FEATURED = 14

/**
 * The partner's own logo, as shown on Arc's ecosystem page. A listing with no usable logo, or one whose image fails to
 * load, gets a plain neutral placeholder: no letter, no invented mark. Every logo sits in the same tile.
 */
function Logo({ l, size = 'lg' }: { l: Listing; size?: 'lg' | 'md' }) {
  const [failed, setFailed] = useState(false)
  const showLogo = Boolean(l.logo) && !failed
  const box = size === 'lg' ? 'h-14 w-14 rounded-2xl p-1.5' : 'h-11 w-11 rounded-xl p-1'
  const img = size === 'lg' ? 'h-11 w-11' : 'h-8 w-8'
  return (
    <span className={clsx('flex shrink-0 items-center justify-center overflow-hidden border', box, showLogo ? 'border-white/10 bg-[#ffffff]' : 'border-white/10 bg-white/5')} aria-hidden="true">
      {showLogo ? (
        <img src={l.logo} alt="" width={44} height={44} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={clsx('object-contain', img)} data-testid="eco-logo" />
      ) : (
        <Building2 size={size === 'lg' ? 24 : 18} className="text-slate-400" data-testid="eco-logo-fallback" />
      )}
    </span>
  )
}

function Card({ l }: { l: Listing }) {
  return (
    <a href={l.url} target="_blank" rel="noopener noreferrer" className="glass lift group flex h-full min-h-[200px] flex-col gap-3 rounded-3xl p-5" data-testid="eco-card">
      <span className="flex items-center gap-3.5">
        <Logo l={l} />
        <span className="min-w-0 flex-1 truncate font-display text-lg font-semibold tracking-[-0.01em] text-white">{l.name}</span>
        <ArrowUpRight size={17} className="shrink-0 text-slate-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[var(--g2)]" aria-hidden="true" />
      </span>
      <span className="line-clamp-2 text-[15px] text-slate-400">{l.description || 'Listed by Arc as an ecosystem partner.'}</span>
      {l.groups.length > 0 && (
        <span className="mt-auto flex flex-wrap gap-1.5">
          {l.groups.slice(0, 2).map((g) => (
            <span key={g} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-300">{g}</span>
          ))}
          {l.groups.length > 2 && <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-300">+{l.groups.length - 2}</span>}
        </span>
      )}
      <span className="sr-only">Opens {l.name}'s website in a new tab</span>
    </a>
  )
}

/** Auto-scrolling strip of partners that have a logo on Arc's page. Pauses on hover and focus; the repeat is hidden from assistive tech. */
function FeaturedMarquee({ items }: { items: Listing[] }) {
  if (items.length < 4) return null
  const pill = (l: Listing, hidden: boolean) => (
    <a
      key={`${hidden ? 'b' : 'a'}-${l.name}`}
      href={l.url}
      target="_blank"
      rel="noopener noreferrer"
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
      className="glass mr-4 flex shrink-0 items-center gap-3 rounded-2xl py-2.5 pl-2.5 pr-5 transition-colors hover:bg-white/10"
    >
      <Logo l={l} size="md" />
      <span className="whitespace-nowrap font-display text-base font-semibold text-white">{l.name}</span>
    </a>
  )
  return (
    <div className="marquee" role="region" aria-label="Featured partners">
      <div className="marquee-track">
        {items.map((l) => pill(l, false))}
        {items.map((l) => pill(l, true))}
      </div>
    </div>
  )
}

/** Every card comes from Arc's own ecosystem page or the provider lists in Arc's docs. The groups are Arc's own labels, nothing is guessed. */
export function Ecosystem() {
  const { state } = useArcContent()
  const all = useMemo(() => buildListings(state.content), [state.content])
  const [group, setGroup] = useState<'all' | Group>('all')
  const [q, setQ] = useState('')
  const [shown, setShown] = useState(FIRST)
  const counts = useMemo(() => Object.fromEntries(GROUPS.map((g) => [g, all.filter((l) => l.groups.includes(g)).length])) as Record<Group, number>, [all])
  const featured = useMemo(() => all.filter((l) => l.logo).slice(0, FEATURED), [all])
  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return all.filter((l) => (group === 'all' || l.groups.includes(group)) && (!term || l.name.toLowerCase().includes(term) || l.description.toLowerCase().includes(term)))
  }, [all, group, q])
  const chip = (id: 'all' | Group, label: string, n: number) => (
    <button
      key={id}
      type="button"
      aria-pressed={group === id}
      onClick={() => { setGroup(id); setShown(FIRST) }}
      className={clsx('min-h-[44px] shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors', group === id ? 'chip-active' : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10')}
    >
      {label} <span className={clsx('text-xs font-normal', group === id ? 'text-white/80' : 'text-slate-400')}>{n}</span>
    </button>
  )
  return (
    <section id="ecosystem" aria-labelledby="eco-h" className="scroll-mt-28 space-y-6">
      <Reveal>
        <SectionHeader id="eco-h" icon={Users} title="Explore the ecosystem">
          The {state.content.partnersListedByArc} partners on{' '}
          <a href={state.content.sources.ecosystem} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--g2)] underline underline-offset-2">Arc's ecosystem page</a>
          , plus the providers Arc's developer docs list. Groups are Arc's own labels. Many partners have no group on Arc's page, so use search to find them.
        </SectionHeader>
      </Reveal>
      <Reveal index={1}>
        <FeaturedMarquee items={featured} />
      </Reveal>
      {/* Search and group chips share one sticky row, so filtering stays in reach while the grid scrolls. */}
      <div className="glass sticky top-[84px] z-30 flex flex-col gap-3 rounded-2xl p-2.5 md:flex-row md:items-center">
        <div className="relative md:w-72 md:shrink-0">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShown(FIRST) }} placeholder="Search partners" aria-label="Search the Arc ecosystem" className="field !min-h-[44px] !py-2 !pl-10" />
        </div>
        <div className="no-scrollbar -mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1" role="group" aria-label="Ecosystem groups">
          {chip('all', 'All', all.length)}
          {GROUPS.map((g) => chip(g, g, counts[g]))}
        </div>
      </div>
      {list.length === 0 ? (
        <div className="glass rounded-3xl p-8 text-center text-sm text-slate-400" role="status">No listing matches. Try another word or group.</div>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="eco-list">
          {list.slice(0, shown).map((l, i) => (
            <Reveal as="li" key={l.name} index={i % 4}>
              <Card l={l} />
            </Reveal>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <button type="button" className="btn-ghost mx-auto flex !min-h-[48px] px-6" onClick={() => setShown((n) => n + MORE)}>
          Show more ({list.length - shown} left)
        </button>
      )}
    </section>
  )
}
