import { ARC_CONTENT, type ArcContent } from '@/content/arcContent'

/**
 * Arc content that updates itself. The browser cannot read arc.io or docs.arc.io directly (they send no CORS
 * headers), so a scheduled job (.github/workflows/refresh-arc-content.yml) reads them and publishes one small JSON
 * file. The app fetches that file every time it opens (at most once per FEED_TTL_MS), checks it, and keeps the last
 * good copy on the device. Order of preference: a fresh feed, then the cached copy, then the copy built into the app.
 * Nothing here ever invents content: every entry comes from the feed or the cache, and every state is labelled.
 */

export const FEED_KEY = 'fluxora:arc-feed:v1'
/** A device that fetched the feed this recently does not ask again: the rate limit */
export const FEED_TTL_MS = 5 * 60_000
/** A feed that its own job built longer ago than this is called out as old */
export const FEED_OLD_AFTER_MS = 6 * 3_600_000
export const FETCH_TIMEOUT_MS = 8_000

export class FeedError extends Error {}

const isHttps = (u: unknown, host?: RegExp): u is string => {
  if (typeof u !== 'string') return false
  try {
    const url = new URL(u)
    return url.protocol === 'https:' && (!host || host.test(url.hostname))
  } catch {
    return false
  }
}
const isoOk = (v: unknown, maxFutureMs = 86_400_000, nowMs = Date.now()): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v)) && Date.parse(v) <= nowMs + maxFutureMs

/** Checks the shape and the links of a feed. Anything that does not pass is refused, never shown. */
export function validateFeed(x: unknown, nowMs = Date.now()): ArcContent {
  const bad = (m: string): never => { throw new FeedError(`The Arc feed was refused: ${m}`) }
  if (!x || typeof x !== 'object') return bad('it is not an object')
  const c = x as Partial<ArcContent>
  if (!isoOk(c.retrievedAt, 86_400_000, nowMs)) bad('retrievedAt is not a valid date')
  if (!Array.isArray(c.partners) || c.partners.length < 20) bad('too few partners')
  for (const p of c.partners ?? []) {
    if (!p || typeof p.name !== 'string' || !p.name || !isHttps(p.url) || !Array.isArray(p.tags)) bad('a partner has no name or https link')
    // A logo is only ever an image on Arc's own asset CDN, so a feed can never make the app load pictures from anywhere else.
    if (p.logo !== undefined && !isHttps(p.logo, /^cdn\.prod\.website-files\.com$/)) bad('a partner logo is not on Arc\'s asset CDN')
  }
  if (!Array.isArray(c.posts)) bad('posts are missing')
  for (const p of c.posts ?? []) if (!p || typeof p.title !== 'string' || !p.title || !isHttps(p.url, /(^|\.)arc\.(io|network)$/) || !isoOk(p.publishedAt, 86_400_000, nowMs)) bad('a post has no title, arc.io link or valid date')
  const docs = c.docs
  if (!docs || typeof docs !== 'object') return bad('documentation links are missing')
  for (const list of [docs.overview, docs.network, docs.developer, docs.tools]) {
    if (!Array.isArray(list) || list.length === 0) bad('a documentation list is empty')
    for (const d of list) if (!d || typeof d.title !== 'string' || typeof d.summary !== 'string' || !isHttps(d.url, /^docs\.arc\.io$/)) bad('a documentation entry is not a docs.arc.io link')
  }
  if (!Array.isArray(c.tools) || c.tools.length === 0) bad('tool providers are missing')
  if (c.rpc !== undefined && (c.rpc.chainId !== 5042 || !isHttps(c.rpc.mainnetPrimary) || !Array.isArray(c.rpc.mainnetProviders))) bad('the RPC section is not Arc mainnet')
  return c as ArcContent
}

export interface CachedFeed { feed: ArcContent; fetchedAt: string; url: string }
type Store = Pick<Storage, 'getItem' | 'setItem'>

export function readCache(store: Store | undefined, nowMs = Date.now()): CachedFeed | undefined {
  try {
    const raw = store?.getItem(FEED_KEY)
    if (!raw) return undefined
    const c = JSON.parse(raw) as CachedFeed
    if (!isoOk(c.fetchedAt, 86_400_000, nowMs)) return undefined
    return { feed: validateFeed(c.feed, nowMs), fetchedAt: c.fetchedAt, url: String(c.url ?? '') }
  } catch {
    return undefined // damaged or from an older version: ignored, never shown
  }
}
export function writeCache(store: Store | undefined, c: CachedFeed) {
  try {
    store?.setItem(FEED_KEY, JSON.stringify(c))
  } catch {
    // storage full or blocked: the feed still works for this visit
  }
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>

/** Tries each address in order and returns the first valid feed. */
export async function fetchFeed(urls: string[], fetchFn: FetchFn = (u, i) => fetch(u, i), nowMs = Date.now(), timeoutMs = FETCH_TIMEOUT_MS): Promise<{ feed: ArcContent; url: string }> {
  const problems: string[] = []
  for (const url of urls) {
    try {
      // A plain GET with no custom headers, so browsers send it without a CORS preflight (raw.githubusercontent.com does not answer one).
      const r = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) })
      if (!r.ok) throw new FeedError(`HTTP ${r.status}`)
      return { feed: validateFeed(await r.json(), nowMs), url }
    } catch (e) {
      problems.push(`${new URL(url, 'https://x.invalid').host}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  throw new FeedError(`No Arc feed could be loaded (${problems.join('; ')})`)
}

export type FeedOrigin = 'live' | 'cached' | 'built-in'
export interface FeedState {
  content: ArcContent
  origin: FeedOrigin
  /** When this device last received the feed. Undefined for the copy built into the app. */
  fetchedAt?: string
  /** When the job that builds the feed last read Arc's sites */
  builtAt: string
  /** Why a fresh feed could not be used, if that is the case */
  error?: string
}

/** What to show right now without any network: the cached copy if there is one, else the built-in copy. */
export function initialState(store: Store | undefined, nowMs = Date.now()): FeedState {
  const c = readCache(store, nowMs)
  return c ? { content: c.feed, origin: 'cached', fetchedAt: c.fetchedAt, builtAt: c.feed.retrievedAt } : { content: ARC_CONTENT, origin: 'built-in', builtAt: ARC_CONTENT.retrievedAt }
}

/**
 * The refresh policy. A device that fetched the feed in the last FEED_TTL_MS reuses it (no request). Otherwise the
 * feed is fetched; if that fails the last good copy stays on screen and is marked as cached.
 */
export async function loadArcFeed(deps: { urls: string[]; store?: Store; fetchFn?: FetchFn; nowMs?: number; force?: boolean; timeoutMs?: number }): Promise<FeedState> {
  const now = deps.nowMs ?? Date.now()
  const cached = readCache(deps.store, now)
  if (cached && !deps.force && now - Date.parse(cached.fetchedAt) < FEED_TTL_MS) {
    return { content: cached.feed, origin: 'live', fetchedAt: cached.fetchedAt, builtAt: cached.feed.retrievedAt }
  }
  try {
    const { feed, url } = await fetchFeed(deps.urls, deps.fetchFn, now, deps.timeoutMs)
    const fetchedAt = new Date(now).toISOString()
    writeCache(deps.store, { feed, fetchedAt, url })
    return { content: feed, origin: 'live', fetchedAt, builtAt: feed.retrievedAt }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    if (cached) return { content: cached.feed, origin: 'cached', fetchedAt: cached.fetchedAt, builtAt: cached.feed.retrievedAt, error }
    return { content: ARC_CONTENT, origin: 'built-in', builtAt: ARC_CONTENT.retrievedAt, error }
  }
}

/** Where the feed is read from, in order: an override, the published file in this project's repository, then the copy deployed with the site. */
export const DEFAULT_FEED_URLS = ['https://raw.githubusercontent.com/Rahulpaul10/Fluxorapayment/main/public/arc-content.json', '/arc-content.json']
export function feedUrls(override: string | undefined): string[] {
  const o = override?.trim()
  return o ? [o, '/arc-content.json'] : DEFAULT_FEED_URLS
}

export const feedIsOld = (builtAt: string, nowMs = Date.now()) => nowMs - Date.parse(builtAt) > FEED_OLD_AFTER_MS
