/**
 * Releases of Arc's own open-source tools, read straight from GitHub's public API (it allows browser requests).
 * These are the most current developer updates Arc publishes. Asked at most every RELEASES_TTL_MS per device so the
 * public rate limit is never an issue; if GitHub is unreachable the last good list stays on screen, marked cached.
 */
export const RELEASE_REPOS = ['circlefin/arc-node', 'circlefin/arc-foundry'] as const
export const RELEASES_KEY = 'fluxora:arc-releases:v1'
export const RELEASES_TTL_MS = 30 * 60_000

export interface ArcRelease { repo: string; tag: string; name: string; publishedAt: string; url: string }
export interface ReleasesState { releases: ArcRelease[]; origin: 'live' | 'cached' | 'none'; fetchedAt?: string; error?: string }
type Store = Pick<Storage, 'getItem' | 'setItem'>
type FetchFn = (url: string, init?: RequestInit) => Promise<Response>

/** Keeps only real, published releases of the listed repositories. */
export function parseReleases(repo: string, body: unknown, nowMs = Date.now()): ArcRelease[] {
  if (!Array.isArray(body)) throw new Error('GitHub did not return a list')
  const out: ArcRelease[] = []
  for (const r of body as Record<string, unknown>[]) {
    if (!r || r.draft === true || r.prerelease === true) continue
    const url = typeof r.html_url === 'string' ? r.html_url : ''
    const when = typeof r.published_at === 'string' ? r.published_at : ''
    if (!url.startsWith(`https://github.com/${repo}/`) || typeof r.tag_name !== 'string' || Number.isNaN(Date.parse(when)) || Date.parse(when) > nowMs + 86_400_000) continue
    out.push({ repo, tag: r.tag_name, name: typeof r.name === 'string' && r.name ? r.name : r.tag_name, publishedAt: new Date(when).toISOString(), url })
  }
  return out
}

const readStore = (store: Store | undefined): { releases: ArcRelease[]; fetchedAt: string } | undefined => {
  try {
    const raw = store?.getItem(RELEASES_KEY)
    if (!raw) return undefined
    const c = JSON.parse(raw) as { releases: ArcRelease[]; fetchedAt: string }
    if (!Array.isArray(c.releases) || Number.isNaN(Date.parse(c.fetchedAt))) return undefined
    return { releases: parseReleaseList(c.releases), fetchedAt: c.fetchedAt }
  } catch {
    return undefined
  }
}
const parseReleaseList = (list: ArcRelease[]) => list.filter((r) => r && typeof r.tag === 'string' && typeof r.url === 'string' && r.url.startsWith('https://github.com/circlefin/') && !Number.isNaN(Date.parse(r.publishedAt)))

export function initialReleases(store: Store | undefined): ReleasesState {
  const c = readStore(store)
  return c ? { releases: c.releases, origin: 'cached', fetchedAt: c.fetchedAt } : { releases: [], origin: 'none' }
}

export async function loadReleases(deps: { store?: Store; fetchFn?: FetchFn; nowMs?: number; force?: boolean; perRepo?: number } = {}): Promise<ReleasesState> {
  const now = deps.nowMs ?? Date.now()
  const cached = readStore(deps.store)
  if (cached && !deps.force && now - Date.parse(cached.fetchedAt) < RELEASES_TTL_MS) return { releases: cached.releases, origin: 'live', fetchedAt: cached.fetchedAt }
  const fetchFn: FetchFn = deps.fetchFn ?? ((u, i) => fetch(u, i))
  try {
    const lists = await Promise.all(
      RELEASE_REPOS.map(async (repo) => {
        const r = await fetchFn(`https://api.github.com/repos/${repo}/releases?per_page=${deps.perRepo ?? 4}`, { signal: AbortSignal.timeout(8_000) })
        if (!r.ok) throw new Error(`GitHub answered HTTP ${r.status} for ${repo}`)
        return parseReleases(repo, await r.json(), now)
      }),
    )
    const releases = lists.flat().sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    const fetchedAt = new Date(now).toISOString()
    try {
      deps.store?.setItem(RELEASES_KEY, JSON.stringify({ releases, fetchedAt }))
    } catch {
      // storage unavailable: fine for this visit
    }
    return { releases, origin: 'live', fetchedAt }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    return cached ? { releases: cached.releases, origin: 'cached', fetchedAt: cached.fetchedAt, error } : { releases: [], origin: 'none', error }
  }
}
