import { ArrowUpRight, Newspaper } from 'lucide-react'
import { fmtDate } from '@/content/arcContent'
import { useArcContent } from '@/hooks/useArcContent'
import { Reveal } from '@/components/fx/Reveal'
import { SectionHeader } from './SectionHeader'

const SHOWN = 3

const SkeletonCard = () => <div className="skeleton h-[148px] rounded-3xl" role="status" aria-busy="true" aria-label="Loading" />

/**
 * The three newest posts from Arc's own blog (through the feed), with a link to the rest. Titles, dates and links are
 * copied from the source and never written here. Freshness is shown once, in the top bar.
 */
export function LatestNews() {
  const { state, refreshing } = useArcContent()
  const blog = state.content.sources.blog
  const posts = [...state.content.posts].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, SHOWN)
  return (
    <section id="latest" aria-labelledby="news-h" className="scroll-mt-28 space-y-6" aria-busy={refreshing}>
      <Reveal className="flex flex-wrap items-end justify-between gap-4">
        <SectionHeader id="news-h" icon={Newspaper} title="Latest from Arc" />
        <a href={blog} target="_blank" rel="noopener noreferrer" className="btn-ghost !min-h-[44px] gap-1.5 px-5" data-testid="view-all-posts">
          View all posts <ArrowUpRight size={15} aria-hidden="true" /><span className="sr-only">(opens the Arc blog in a new tab)</span>
        </a>
      </Reveal>
      {state.error && state.origin !== 'live' && (
        <div className="glass rounded-2xl p-3.5 text-sm text-amber-200" role="status" data-testid="feed-error">
          Could not load the live Arc feed. Showing {state.origin === 'cached' ? 'the last copy this device received' : 'the copy built into the app'}.
        </div>
      )}
      {posts.length === 0 ? (
        refreshing ? (
          <div className="grid gap-5 md:grid-cols-3"><SkeletonCard /><SkeletonCard /><SkeletonCard /></div>
        ) : (
          <div className="glass rounded-3xl p-8 text-center text-sm text-slate-400" role="status">No posts are available right now. Open the Arc blog to read the latest.</div>
        )
      ) : (
        // Cards are as tall as their own content (tag, date, title, link) with the same padding all round.
        <ul className="grid items-start gap-5 md:grid-cols-3">
          {posts.map((p, i) => (
            <Reveal as="li" key={p.url} index={i}>
              <a href={p.url} target="_blank" rel="noopener noreferrer" className="glass lift group flex flex-col gap-3 rounded-3xl p-5" data-testid="news-item">
                <span className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="badge-grad rounded-full px-2.5 py-0.5 font-medium text-white">{p.topic}</span>
                  <time dateTime={p.publishedAt}>{fmtDate(p.publishedAt)}</time>
                  <span aria-hidden="true">·</span>
                  <span>arc.io</span>
                </span>
                <span className="line-clamp-2 font-display text-lg font-semibold leading-snug tracking-[-0.01em] text-white">{p.title}</span>
                <span className="flex items-center gap-1 text-sm font-semibold text-[var(--g2)]">Read on arc.io <ArrowUpRight size={15} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" /></span>
              </a>
            </Reveal>
          ))}
        </ul>
      )}
    </section>
  )
}
