import { ArrowUpRight, GitBranch, Newspaper } from 'lucide-react'
import { fmtDate } from '@/content/arcContent'
import { useArcContent, useArcReleases } from '@/hooks/useArcContent'
import { FeedStatus } from './FeedStatus'

const fmtStamp = (iso: string) => new Date(iso).toLocaleString('en', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/**
 * Posts from Arc's own blog (through the feed) and the newest releases of Arc's open-source tools (straight from GitHub).
 * Titles, dates and links are copied from those sources and never written here. The timestamp is when this device
 * last received them, not when the page was built.
 */
export function LatestNews() {
  const { state, refreshing, refresh } = useArcContent()
  const rel = useArcReleases()
  const posts = state.content.posts
  const stamp = state.fetchedAt ?? state.builtAt
  return (
    <section id="latest" aria-labelledby="news-h" className="scroll-mt-24 space-y-3" aria-busy={refreshing}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 id="news-h" className="flex items-center gap-2 font-display text-xl font-bold tracking-[-0.02em] text-white"><Newspaper size={18} className="text-[var(--a)]" /> Latest from Arc</h2>
        <FeedStatus state={state} refreshing={refreshing} onRetry={refresh} />
      </div>
      <p className="px-1 text-xs text-slate-400" data-testid="last-updated">
        Last updated {fmtStamp(stamp)}
        {state.origin === 'live' ? '' : state.origin === 'cached' ? ' (cached: the live feed could not be reached)' : ' (built-in copy: no live feed received yet)'}. Posts come from{' '}
        <a href={state.content.sources.blog} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--a)] underline underline-offset-2">the Arc blog</a>. Open it for anything newer.
      </p>
      {state.error && state.origin !== 'live' && (
        <div className="glass rounded-2xl p-3 text-xs text-amber-200" role="status" data-testid="feed-error">
          Could not load the live Arc feed. Showing {state.origin === 'cached' ? 'the last copy this device received' : 'the copy built into the app'}.
        </div>
      )}
      {posts.length === 0 ? (
        <div className="glass rounded-2xl p-6 text-center text-sm text-slate-400" role="status">No posts are available right now. Open the Arc blog to read the latest.</div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {posts.map((p, i) => (
            <li key={p.url} className={i === 0 ? 'sm:col-span-2' : undefined}>
              <a href={p.url} target="_blank" rel="noopener noreferrer" className={`glass lift group flex h-full flex-col gap-2 rounded-2xl p-4 ${i === 0 ? 'surface-hero' : ''}`} data-testid="news-item">
                <span className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-slate-300">{p.topic}</span>
                  <time dateTime={p.publishedAt}>{fmtDate(p.publishedAt)}</time>
                  <span aria-hidden="true">·</span>
                  <span>arc.io</span>
                </span>
                <span className={`font-display font-semibold text-white ${i === 0 ? 'text-lg sm:text-xl' : 'text-base'}`}>{p.title}</span>
                <span className="mt-auto flex items-center gap-1 text-xs font-semibold text-[var(--a)]">Read on arc.io <ArrowUpRight size={13} aria-hidden="true" /></span>
              </a>
            </li>
          ))}
        </ul>
      )}

      <div className="px-1 pt-2" data-testid="releases">
        <h3 className="flex flex-wrap items-center gap-2 font-display text-base font-semibold text-white">
          <GitBranch size={16} className="text-[var(--a)]" /> Developer releases
          <span className="pill !text-[11px]" data-source={rel.state.origin === 'live' ? 'live' : rel.state.origin === 'cached' ? 'cached' : 'none'}>
            {rel.state.origin === 'live' ? 'Live from GitHub' : rel.state.origin === 'cached' ? 'Cached' : 'Unavailable'}
            {rel.state.fetchedAt ? ` · ${fmtStamp(rel.state.fetchedAt)}` : ''}
            {rel.refreshing ? ' · updating…' : ''}
          </span>
        </h3>
        {rel.state.releases.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400" role="status">{rel.refreshing ? 'Loading the latest releases…' : 'Releases could not be loaded right now. They are listed on GitHub under circlefin/arc-node and circlefin/arc-foundry.'}</p>
        ) : (
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {rel.state.releases.slice(0, 4).map((r) => (
              <li key={r.url}>
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="glass lift flex min-h-[64px] items-center justify-between gap-3 rounded-2xl p-3.5" data-testid="release-item">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-white">{r.repo.split('/')[1]} {r.tag}</span>
                    <span className="text-xs text-slate-400"><time dateTime={r.publishedAt}>{fmtDate(r.publishedAt)}</time> · GitHub</span>
                  </span>
                  <ArrowUpRight size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
