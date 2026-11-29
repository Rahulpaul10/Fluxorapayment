/* oxlint-disable typescript/require-await -- fake fetch functions return promises on purpose */
/**
 * The Arc content feed: validation, the refresh policy, caching, rate limiting and fallbacks (no network except where marked),
 * plus the live GitHub releases source and the published feed file against Arc's real pages.
 */
import { readFileSync } from 'node:fs'
import { FEED_KEY, FEED_TTL_MS, feedUrls, fetchFeed, initialState, loadArcFeed, readCache, validateFeed, feedIsOld, FEED_OLD_AFTER_MS, DEFAULT_FEED_URLS } from '../src/lib/arcFeed'
import { RELEASES_KEY, RELEASES_TTL_MS, initialReleases, loadReleases, parseReleases } from '../src/lib/arcReleases'
import { ARC_CONTENT, type ArcContent } from '../src/content/arcContent'

let pass = 0
let fail = 0
const check = (cond: boolean, name: string, extra = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}${extra ? ` (${extra})` : ''}`) } else { fail++; console.log(`  FAIL ${name}${extra ? ` (${extra})` : ''}`) }
}
const throws = (fn: () => unknown, re: RegExp) => { try { fn() } catch (e) { return re.test(String((e as Error).message)) } return false }
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m } }
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const published = JSON.parse(readFileSync(new URL('../public/arc-content.json', import.meta.url), 'utf8')) as ArcContent
const NOW = Date.parse(published.retrievedAt) + 60_000

console.log('Validation: a feed is only used if it passes')
{
  check(Boolean(validateFeed(published, NOW)), 'the published feed file passes')
  check(Boolean(validateFeed(ARC_CONTENT, Date.parse(ARC_CONTENT.retrievedAt) + 1000)), 'the copy built into the app passes')
  const refused = (mut: (c: ArcContent) => void, re: RegExp, name: string) => { const c = clone(published); mut(c); check(throws(() => validateFeed(c, NOW), re), name) }
  check(throws(() => validateFeed(null), /not an object/), 'null is refused')
  check(throws(() => validateFeed('<html>'), /not an object/), 'a web page instead of JSON is refused')
  refused((c) => { c.partners = c.partners.slice(0, 5) }, /too few partners/, 'a feed with a handful of partners is refused')
  refused((c) => { c.partners[0].url = 'http://insecure.example' }, /https link/, 'an http partner link is refused')
  refused((c) => { c.partners[0].logo = 'https://evil.example/logo.png' }, /asset CDN/, 'a logo from outside Arc\'s asset CDN is refused')
  refused((c) => { c.partners[0].logo = 'http://cdn.prod.website-files.com/x.png' }, /asset CDN/, 'an http logo is refused')
  refused((c) => { c.partners[0].logo = 'javascript:alert(1)' }, /asset CDN/, 'a script address in place of a logo is refused')
  { const c = clone(published); delete c.partners[0].logo; check(Boolean(validateFeed(c, NOW)), 'a partner without a logo is fine (it gets a neutral placeholder)') }
  check(published.partners.length > 0 && published.partners.every((p) => Boolean(p.logo)), 'every partner in the published feed has its official logo', `${published.partners.filter((p) => p.logo).length} of ${published.partners.length}`)
  refused((c) => { c.posts[0].publishedAt = new Date(NOW + 5 * 86_400_000).toISOString() }, /valid date/, 'a post dated in the future is refused')
  refused((c) => { c.posts[0].publishedAt = 'yesterday' }, /valid date/, 'a post with a made-up date is refused')
  refused((c) => { c.posts[0].url = 'https://evil.example/blog/x' }, /arc.io link/, 'a post that does not link to arc.io is refused')
  refused((c) => { c.docs.developer[0].url = 'https://evil.example/docs' }, /docs.arc.io/, 'a documentation link outside docs.arc.io is refused')
  refused((c) => { c.docs.tools = [] }, /empty/, 'an empty documentation list is refused')
  refused((c) => { c.tools = [] }, /tool providers/, 'missing tool providers are refused')
  refused((c) => { c.rpc = { chainId: 1, mainnetPrimary: 'https://rpc.example', mainnetProviders: [] } }, /not Arc mainnet/, 'an RPC section for another chain is refused')
  refused((c) => { c.retrievedAt = 'never' }, /retrievedAt/, 'a feed without a real retrieval time is refused')
}

console.log('Fetching: addresses are tried in order')
{
  const calls: string[] = []
  const ok = async (url: string) => { calls.push(url); return url.includes('good') ? jsonRes(published) : new Response('nope', { status: 404 }) }
  const r = await fetchFeed(['https://a.example/missing.json', 'https://b.example/good.json'], ok, NOW)
  check(r.url.includes('good') && calls.length === 2, 'the next address is used when the first fails', calls.join(' > '))
  const first = await fetchFeed(['https://b.example/good.json', 'https://c.example/good.json'], ok, NOW)
  check(first.url.includes('b.example'), 'the first working address wins')
  const e1 = await fetchFeed(['https://a.example/x'], async () => new Response('x', { status: 500 }), NOW).catch((e: Error) => e)
  check(e1 instanceof Error && /HTTP 500/.test(e1.message) && /a\.example/.test(e1.message), 'a failure names the host and the status')
  const e2 = await fetchFeed(['https://a.example/x'], async () => new Response('<html>', { status: 200 }), NOW).catch((e: Error) => e)
  check(e2 instanceof Error, 'a 200 answer that is not JSON is refused')
  const e3 = await fetchFeed(['https://a.example/x'], async () => jsonRes({ nope: true }), NOW).catch((e: Error) => e)
  check(e3 instanceof Error && /refused/.test(e3.message), 'JSON in the wrong shape is refused')
  const e4 = await fetchFeed(['https://a.example/x'], (_u, init) => new Promise((_, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('timed out')))), NOW, 60).catch((e: Error) => e)
  check(e4 instanceof Error && /timed out|abort/i.test(e4.message), 'a request that never answers is given up on')
}

console.log('Refresh policy: spacing, caching and fallbacks')
{
  const store = memory()
  let n = 0
  const feedFn = async () => { n++; return jsonRes(published) }
  const urls = ['https://feed.example/arc.json']
  check(initialState(store, NOW).origin === 'built-in', 'a new device starts from the built-in copy')
  const a = await loadArcFeed({ urls, store, fetchFn: feedFn, nowMs: NOW })
  check(a.origin === 'live' && n === 1 && a.fetchedAt === new Date(NOW).toISOString(), 'opening the page fetches the feed and records the real fetch time')
  check(Boolean(readCache(store, NOW)) && initialState(store, NOW).origin === 'cached', 'the good feed is kept on the device')
  const b = await loadArcFeed({ urls, store, fetchFn: feedFn, nowMs: NOW + 60_000 })
  check(b.origin === 'live' && n === 1, 'opening it again within 5 minutes makes no request (rate limit)')
  const c = await loadArcFeed({ urls, store, fetchFn: feedFn, nowMs: NOW + FEED_TTL_MS + 1000 })
  check(c.origin === 'live' && n === 2 && c.fetchedAt !== a.fetchedAt, 'after 5 minutes it asks again and the time moves on')
  const d = await loadArcFeed({ urls, store, fetchFn: feedFn, nowMs: NOW + FEED_TTL_MS + 2000, force: true })
  check(n === 3 && d.origin === 'live', 'a person pressing Retry bypasses the spacing')

  // newer content replaces older content
  const older = clone(published); older.posts = older.posts.slice(1)
  const newer = clone(published)
  const s2 = memory()
  await loadArcFeed({ urls, store: s2, fetchFn: async () => jsonRes(older), nowMs: NOW })
  const after = await loadArcFeed({ urls, store: s2, fetchFn: async () => jsonRes(newer), nowMs: NOW + FEED_TTL_MS + 1000 })
  check(after.content.posts.length === older.posts.length + 1 && after.content.posts[0].url === published.posts[0].url, 'a newer feed brings the newer post with no code change')

  // failures keep the last good copy and say so
  const down = await loadArcFeed({ urls, store, fetchFn: async () => { throw new Error('network down') }, nowMs: NOW + 3 * FEED_TTL_MS })
  check(down.origin === 'cached' && /network down/.test(down.error ?? '') && down.content.posts.length === published.posts.length && Boolean(down.fetchedAt), 'when the feed is unreachable the last good copy stays and is marked cached')
  check(down.fetchedAt === d.fetchedAt, 'the cached time is the last real success, not now')
  const bad = await loadArcFeed({ urls, store, fetchFn: async () => jsonRes({ posts: [] }), nowMs: NOW + 4 * FEED_TTL_MS })
  check(bad.origin === 'cached' && /refused/.test(bad.error ?? ''), 'a broken feed never replaces the good copy')
  const fresh = memory()
  const none = await loadArcFeed({ urls, store: fresh, fetchFn: async () => { throw new Error('offline') }, nowMs: NOW })
  check(none.origin === 'built-in' && none.content === ARC_CONTENT && /offline/.test(none.error ?? ''), 'with nothing cached the built-in copy is shown and labelled')
  const damaged = memory(); damaged.setItem(FEED_KEY, '{not json')
  check(readCache(damaged, NOW) === undefined && initialState(damaged, NOW).origin === 'built-in', 'a damaged cache is ignored')
  const tampered = memory(); tampered.setItem(FEED_KEY, JSON.stringify({ feed: { ...published, posts: [{ title: 'x', url: 'https://evil.example', publishedAt: new Date(NOW).toISOString(), topic: 't' }] }, fetchedAt: new Date(NOW).toISOString(), url: 'x' }))
  check(readCache(tampered, NOW) === undefined, 'an edited cache that fails the checks is ignored')
  const noStore = await loadArcFeed({ urls, store: undefined, fetchFn: feedFn, nowMs: NOW })
  check(noStore.origin === 'live', 'it still works when the browser blocks storage')
  check(feedUrls(undefined).join() === DEFAULT_FEED_URLS.join() && feedUrls(' https://x.example/f.json ')[0] === 'https://x.example/f.json' && feedUrls('https://x.example/f.json')[1] === '/arc-content.json', 'the feed address can be overridden and always has the same-site copy as a spare')
  check(feedIsOld(new Date(NOW - FEED_OLD_AFTER_MS - 1000).toISOString(), NOW) && !feedIsOld(new Date(NOW - 1000).toISOString(), NOW), 'a feed its own job built long ago is flagged as old')
}

console.log('Developer releases (GitHub)')
{
  const rel = (o: Record<string, unknown> = {}) => ({ tag_name: 'v1.2.3', name: 'v1.2.3', html_url: 'https://github.com/circlefin/arc-node/releases/tag/v1.2.3', published_at: new Date(NOW - 86_400_000).toISOString(), draft: false, prerelease: false, ...o })
  const parsed = parseReleases('circlefin/arc-node', [rel(), rel({ draft: true }), rel({ prerelease: true }), rel({ html_url: 'https://evil.example/x' }), rel({ published_at: 'soon' }), rel({ published_at: new Date(NOW + 9 * 86_400_000).toISOString() })], NOW)
  check(parsed.length === 1, 'only real, published releases of the listed repository are kept', String(parsed.length))
  check(throws(() => parseReleases('circlefin/arc-node', { message: 'rate limited' }), /list/), 'an error object instead of a list is refused')
  const store = memory()
  let calls = 0
  const gh = async (url: string) => { calls++; return jsonRes([rel({ html_url: `https://github.com/${url.split('/repos/')[1].split('/releases')[0]}/releases/tag/v1` })]) }
  const a = await loadReleases({ store, fetchFn: gh, nowMs: NOW })
  check(a.origin === 'live' && a.releases.length === 2 && calls === 2, 'releases from both repositories are fetched', String(calls))
  await loadReleases({ store, fetchFn: gh, nowMs: NOW + 60_000 })
  check(calls === 2, 'asking again within 30 minutes makes no request')
  const b = await loadReleases({ store, fetchFn: async () => new Response('limit', { status: 403 }), nowMs: NOW + RELEASES_TTL_MS + 1000 })
  check(b.origin === 'cached' && b.releases.length === 2 && /403/.test(b.error ?? ''), 'a GitHub rate limit keeps the last list, marked cached')
  const c = await loadReleases({ store: memory(), fetchFn: async () => new Response('x', { status: 500 }), nowMs: NOW })
  check(c.origin === 'none' && c.releases.length === 0, 'with nothing cached an error shows an empty list, not invented items')
  check(initialReleases(store).origin === 'cached' && Boolean(store.getItem(RELEASES_KEY)), 'the list is kept on the device')
}

console.log('Live sources (read only)')
{
  const real = await loadReleases({ store: memory() })
  if (real.origin === 'live') {
    const repos = new Set(real.releases.map((r) => r.repo))
    check(real.releases.length >= 2 && repos.size >= 1 && real.releases.every((r) => Date.parse(r.publishedAt) <= Date.now() + 86_400_000), 'GitHub returns real, dated Arc releases', `${real.releases.length}: ${real.releases.slice(0, 2).map((r) => `${r.repo.split('/')[1]} ${r.tag} ${r.publishedAt.slice(0, 10)}`).join(', ')}`)
    check(real.releases.every((r, i) => i === 0 || real.releases[i - 1].publishedAt >= r.publishedAt), 'releases are newest first')
  } else {
    console.log(`      GitHub was not reachable from here (${real.error}); the live release check is skipped`)
  }
  const ua = { 'user-agent': 'Mozilla/5.0 (FLUXORA test)' }
  const blog = await (await fetch('https://www.arc.io/blog', { headers: ua })).text()
  const slugs = [...new Set([...blog.matchAll(/href="(\/blog\/[^"#?]+)" class="u-link-cover/g)].map((m) => `https://www.arc.io${m[1]}`))]
  const inFeed = published.posts.map((p) => p.url)
  const missing = slugs.slice(0, 5).filter((u) => !inFeed.includes(u))
  console.log(`      newest posts on arc.io right now that are not in the published feed: ${missing.length === 0 ? 'none' : missing.join(', ')}`)
  check(missing.length <= 1, 'the published feed is current with Arc\'s blog (at most one post newer than the last refresh)')
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
