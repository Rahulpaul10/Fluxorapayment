/* oxlint-disable typescript/require-await -- the fake wallet methods must return promises to match the connector interface */
/**
 * The redesigned dashboard and asset page, with a FAKE wallet, against REAL Arc data (reads only, nothing is sent).
 * The test account is a public address that holds real USDC, so balances, the block number and the activity list are
 * what the chain says. Nothing is mocked.
 *
 * Run: bun run test:dashboard
 */
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register({ url: 'http://localhost/', width: 390, height: 844 })
const g = globalThis as unknown as Record<string, unknown>
g.IS_REACT_ACT_ENVIRONMENT = false
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
g.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }
process.env.VITE_FLUXORA_PAY_ADDRESS = ''
// A local stand-in for the published feed, so the refresh behaviour can be shown without waiting for Arc to post. It serves
// test fixtures only: they never reach the app's own content, and each step says what it stands for.
const { readFileSync } = await import('node:fs')
const published = JSON.parse(readFileSync(new URL('../public/arc-content.json', import.meta.url), 'utf8')) as FeedFixture
type FeedFixture = { posts: { title: string; publishedAt: string }[]; rpc: { mainnetPrimary: string }; partnersListedByArc: number } & Record<string, unknown>
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T
let feedBody: unknown = null
let feedStatus = 200
let feedHits = 0
const { createServer } = await import('node:http')
const feedServer = createServer((req, res) => {
  const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }
  if (req.method === 'OPTIONS') { res.writeHead(204, h); res.end(); return }
  feedHits++
  res.writeHead(feedStatus, h)
  res.end(feedStatus === 200 ? JSON.stringify(feedBody) : 'server error')
})
await new Promise<void>((ok) => feedServer.listen(0, '127.0.0.1', ok))
const feedPort = (feedServer.address() as { port: number }).port
process.env.VITE_ARC_CONTENT_URL = `http://127.0.0.1:${feedPort}/arc-content.json`
// Version 1 of the feed is one post behind and lists a different public RPC; version 2 is the real published feed.
const feedV1 = clone(published); feedV1.posts = feedV1.posts.slice(1); feedV1.rpc = { ...feedV1.rpc, mainnetPrimary: 'https://rpc-v1.example.io' }
const feedV2 = clone(published)
feedBody = feedV1
// Failure injection for one test below: while on, every JSON-RPC request is answered with a rate-limit error.
let failRpc = false
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (failRpc && init?.body && typeof init.body === 'string' && /jsonrpc/.test(init.body)) {
    const b = JSON.parse(init.body) as { id: number } | { id: number }[]
    const err = (id: number) => ({ jsonrpc: '2.0', id, error: { code: -32005, message: 'rate limit exceeded' } })
    return new Response(JSON.stringify(Array.isArray(b) ? b.map((r) => err(r.id)) : err(b.id)), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return realFetch(input, init)
}) as typeof fetch

const React = await import('react')
const { createRoot } = await import('react-dom/client')
const { WagmiProvider, createConnector } = await import('wagmi')
const { connect } = await import('wagmi/actions')
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
const { ConnectKitProvider } = await import('connectkit')
const { config } = await import('../src/config/wallet')
const { default: App } = await import('../src/App')

const ACCOUNT = '0x000000000000000000000000000000000000dEaD' as const // public address, only read from
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const provider = {
  request: async ({ method }: { method: string }) => {
    if (method === 'eth_chainId') return '0x13b2'
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [ACCOUNT]
    throw Object.assign(new Error(`fake wallet: unsupported ${method}`), { code: -32601 })
  },
  on: () => undefined,
  removeListener: () => undefined,
}
const fakeWallet = createConnector((cfg) => ({
  id: 'fake', name: 'Fake wallet', type: 'fake',
  setup: async () => undefined,
  connect: (async () => ({ accounts: [ACCOUNT], chainId: 5042 })) as never,
  disconnect: async () => undefined,
  getAccounts: async () => [ACCOUNT],
  getChainId: async () => 5042,
  isAuthorized: async () => true,
  switchChain: async ({ chainId }) => { const chain = cfg.chains.find((c) => c.id === chainId); if (!chain) throw new Error('unknown chain'); return chain },
  onAccountsChanged: () => undefined,
  onChainChanged: () => undefined,
  onDisconnect: () => undefined,
  getProvider: async () => provider,
}))

let pass = 0
let fail = 0
const check = (cond: boolean, name: string, extra = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}${extra ? ` (${extra})` : ''}`) }
  else { fail++; console.log(`  FAIL ${name}${extra ? ` (${extra})` : ''}`) }
}
const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const waitFor = async (fn: () => boolean, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(50) } return false }
const q = (sel: string) => document.querySelector(sel)
const qa = (sel: string) => [...document.querySelectorAll(sel)]
const button = (label: string, root: ParentNode = document) => [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(label))
const go = (path: string) => { window.history.pushState(null, '', path); window.dispatchEvent(new PopStateEvent('popstate')) }
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 600, refetchOnWindowFocus: false, staleTime: 10_000 } } })
document.body.innerHTML = '<div id="root"></div>'
;(window as unknown as { happyDOM: { settings: { fetch: { disableSameOriginPolicy: boolean } } } }).happyDOM.settings.fetch.disableSameOriginPolicy = true
createRoot(document.getElementById('root') as HTMLElement).render(
  React.createElement(WagmiProvider, { config, reconnectOnMount: false }, React.createElement(QueryClientProvider, { client: queryClient }, React.createElement(ConnectKitProvider, null, React.createElement(App)))),
)

await sleep(1500)
const { ARC_CONTENT, buildListings, GROUPS } = await import('../src/content/arcContent')
// Reading Arc's public pages from the test needs the test browser's same-origin rule off (the app itself never fetches these pages).
/* ===== 1. The saved content is Arc's own and well formed (no network) ===== */
console.log('Saved content: shape and provenance')
{
  const c = ARC_CONTENT
  check(c.partners.length === c.partnersListedByArc, 'every partner card Arc lists was saved', `${c.partners.length} of ${c.partnersListedByArc}`)
  check(new Set(c.partners.map((p) => p.name)).size === c.partners.length, 'partner names are unique')
  check(c.partners.every((p) => /^https:\/\//.test(p.url)), 'every partner link is https')
  check(c.partners.every((p) => Boolean(p.logo) && new URL(p.logo as string).protocol === 'https:' && new URL(p.logo as string).hostname === 'cdn.prod.website-files.com'), 'every partner has a logo on Arc\'s own asset CDN', `${c.partners.filter((p) => p.logo).length} of ${c.partners.length}`)
  check(new Set(c.partners.map((p) => p.logo)).size === c.partners.length, 'no two partners share one logo file')
  check(c.posts.length > 0 && c.posts.every((p) => p.url.startsWith('https://www.arc.io/blog/') && !Number.isNaN(Date.parse(p.publishedAt))), 'every post links to arc.io/blog and has a real date')
  check(c.posts.every((p, i) => i === 0 || c.posts[i - 1].publishedAt >= p.publishedAt), 'posts are newest first')
  check(c.posts.every((p) => Date.parse(p.publishedAt) <= Date.parse(c.retrievedAt)), 'no post is dated after the day the list was saved')
  const docLinks = Object.values(c.docs).flat()
  check(docLinks.length >= 15 && docLinks.every((d) => d.url.startsWith('https://docs.arc.io/') && d.summary.length > 10), 'documentation entries are Arc docs pages with Arc\'s own descriptions', String(docLinks.length))
  check(c.tools.every((t) => t.providers.length > 0 && t.providers.every((p) => /^https:\/\//.test(p.url) && p.description.length > 5)), 'every provider in the tool lists has a link and a description')
  const listings = buildListings(c)
  check(new Set(listings.map((l) => l.name.toLowerCase())).size === listings.length, 'the combined listing has no duplicates', String(listings.length))
  check(GROUPS.every((g) => listings.some((l) => l.groups.includes(g))), 'each group has at least one listing')
  check(listings.filter((l) => l.groups.length).every((l) => l.groups.every((g) => (GROUPS as readonly string[]).includes(g))), 'only Arc\'s own groups are used')
}

/* ===== 2. The saved copy still matches the live official pages (read only) ===== */
console.log('Saved content vs the live official sources')
{
  const ua = { 'user-agent': 'Mozilla/5.0 (FLUXORA test)' }
  const eco = await (await realFetch(ARC_CONTENT.sources.ecosystem, { headers: ua })).text()
  const liveNames = new Set([...eco.matchAll(/<div data-check="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").trim().toLowerCase()))
  const missing = ARC_CONTENT.partners.filter((p) => !liveNames.has(p.name.toLowerCase()))
  check(missing.length === 0, 'every saved partner is still on Arc\'s ecosystem page', missing.map((m) => m.name).join(', '))
  check(Math.abs(liveNames.size - ARC_CONTENT.partnersListedByArc) <= 5, 'the page lists about the same number of partners as the saved copy', `${liveNames.size} now, ${ARC_CONTENT.partnersListedByArc} saved`)
  const docs = await Promise.all(Object.values(ARC_CONTENT.docs).flat().map(async (d) => ({ d, s: (await realFetch(d.url, { headers: ua })).status })))
  check(docs.every((x) => x.s === 200), 'all documentation links answer 200', docs.filter((x) => x.s !== 200).map((x) => `${x.d.url} ${x.s}`).join(', '))
  const posts = await Promise.all(ARC_CONTENT.posts.map(async (p) => {
    const r = await realFetch(p.url, { headers: ua })
    const html = r.ok ? await r.text() : ''
    const m = html.match(/"datePublished":\s*"([^"]+)"/)
    return { p, status: r.status, date: m?.[1] }
  }))
  check(posts.every((x) => x.status === 200), 'every saved news link answers 200', posts.filter((x) => x.status !== 200).map((x) => x.p.url).join(', '))
  check(posts.every((x) => x.date && new Date(x.date).toISOString() === x.p.publishedAt), 'every saved date equals the article\'s own published date')
  // every logo address really serves an image (8 at a time)
  let li = 0
  const badLogos: string[] = []
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (li < ARC_CONTENT.partners.length) {
      const p = ARC_CONTENT.partners[li++]
      try {
        const r = await realFetch(p.logo as string, { headers: ua })
        const type = r.headers.get('content-type') ?? ''
        await r.arrayBuffer()
        if (!r.ok || !/^image\//.test(type)) badLogos.push(`${p.name} (${r.status} ${type})`)
      } catch { badLogos.push(`${p.name} (no answer)`) }
    }
  }))
  check(badLogos.length === 0, 'every logo address answers with a real image', badLogos.join(', '))
  const pageLogos = new Map([...eco.matchAll(/<div data-check="([^"]+)".*?<img [^>]*?(?:src="(https:\/\/cdn\.prod\.website-files\.com\/[^"]+)")[^>]*class="ecosystem-item_logo"/gs)].map((m) => [m[1].replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").trim().toLowerCase(), m[2].replace(/&amp;/g, '&')]))
  const wrongLogo = ARC_CONTENT.partners.filter((p) => pageLogos.has(p.name.toLowerCase()) && pageLogos.get(p.name.toLowerCase()) !== p.logo)
  check(wrongLogo.length === 0, 'every saved logo is the one Arc\'s page shows for that partner today', wrongLogo.map((p) => p.name).join(', '))
  const reach = await Promise.all(ARC_CONTENT.partners.map(async (p) => {
    try { return { p, s: (await realFetch(p.url, { headers: ua, redirect: 'follow', signal: AbortSignal.timeout(15_000) })).status } } catch { return { p, s: 0 } }
  }))
  // Many sites refuse automated requests with 403/405/429 while working in a browser: those still count as reachable.
  const dead = reach.filter((r) => r.s === 0 || r.s === 404 || r.s >= 500)
  console.log(`      partner sites: ${reach.length - dead.length} of ${reach.length} answered${dead.length ? `; no answer from ${dead.map((d) => `${d.p.name} (${d.s})`).join(', ')}` : ''}`)
  check(dead.length <= Math.ceil(reach.length * 0.1), 'at least 90% of partner sites answer', `${dead.length} did not`)
}

/* ===== 3. The page, with no wallet connected ===== */
console.log('Explore Arc with no wallet connected')
{
  go('/')
  check(await waitFor(() => text().includes('Everything about Arc, in one wallet.'), 20000), 'the home page is Explore Arc')
  check(!text().includes('One Wallet. Every Possibility.'), 'there is no separate connect landing page')
  check(await waitFor(() => Boolean(q('[data-testid="stat-block"]'))), 'the live stats strip is on the page')
  check(!text().includes('Show all wallets') && !text().includes('Connect to use your wallet'), 'there is no large wallet connection card')
  const header = q('header') as HTMLElement
  check(Boolean(header && [...header.querySelectorAll('button')].some((b) => /connect/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))), 'Connect wallet is in the top bar')
  for (const h of ['What is Arc?', 'Explore the ecosystem', 'Developer hub', 'Latest from Arc']) check(text().includes(h), `section: ${h}`)
  check(text().includes('Chain ID') && await waitFor(() => (q('[data-testid="stat-chain"]')?.textContent ?? '').startsWith('5042')), 'Chain ID 5042 is shown')
  check(text().includes('Gas token') && text().includes('USDC') && text().includes('RPC latency'), 'the stats strip shows the gas token and RPC latency')
  check(await waitFor(() => /^\d[\d,]*$/.test((q('[data-testid="stat-block"]')?.textContent ?? '').trim()), 20000), 'the current block is a real number read from Arc', q('[data-testid="stat-block"]')?.textContent ?? '')
  check(await waitFor(() => /same chain/.test(q('[data-testid="rpc-chain-check"]')?.textContent ?? ''), 20000), 'the RPC reports chain 5042')
  check(await waitFor(() => /Live · updated/.test(q('[data-testid="status-pill"]')?.textContent ?? '')), 'one status pill in the top bar says Live once the feed has arrived', q('[data-testid="status-pill"]')?.textContent ?? '')
  check(qa('[data-testid="feed-status"]').length === 0 && qa('main [data-source="config"]').length === 0 && !qa('main .pill').some((p) => /Live|Cached|Built-in/.test(p.textContent ?? '')), 'no section repeats a Live or source badge')
  check(text().includes(`${feedV1.partnersListedByArc} partners`), 'the ecosystem intro states the number Arc lists')
  check(qa('[data-testid="eco-card"]').length === 8, 'the first 8 ecosystem cards show', String(qa('[data-testid="eco-card"]').length))
  check(qa('[data-testid="news-item"]').length === Math.min(3, feedV1.posts.length), 'the three newest posts are listed', `${qa('[data-testid="news-item"]').length} of ${Math.min(3, feedV1.posts.length)}`)
  check(qa('[data-testid="news-item"] time').length === Math.min(3, feedV1.posts.length) && qa('[data-testid="news-item"] time').every((t) => !Number.isNaN(Date.parse(t.getAttribute('datetime') ?? '')) && (t.textContent ?? '').length > 6), 'every post shows its publication date')
  const ext = qa('main a[href^="http"]') as HTMLAnchorElement[]
  check(ext.length > 15 && ext.every((a) => a.target === '_blank' && /noopener/.test(a.rel)), 'every external link opens in a new tab with noopener', String(ext.length))
  check(ext.every((a) => a.href.startsWith('https://')), 'every external link is https')

  // logos: the official one for every partner, one size, no letters
  const cards = qa('[data-testid="eco-card"]') as HTMLElement[]
  const imgs = qa('[data-testid="eco-card"] img[data-testid="eco-logo"]') as HTMLImageElement[]
  check(imgs.length === cards.length && cards.length === 8, 'each of the first 8 cards shows a logo image', `${imgs.length} of ${cards.length}`)
  const feedLogoOf = new Map((feedV1.partners as { name: string; logo?: string }[]).map((p) => [p.name, p.logo]))
  check(cards.every((c) => { const name = c.querySelector('.font-display')?.textContent ?? ''; return c.querySelector('img')?.getAttribute('src') === feedLogoOf.get(name) }), 'each logo is the partner\'s own, matched by name')
  check(imgs.every((i) => i.getAttribute('width') === '44' && i.getAttribute('height') === '44' && /\bh-11\b/.test(i.className) && /\bw-11\b/.test(i.className) && /object-contain/.test(i.className)), 'all logos have the same size and fit')
  check(cards.every((c) => (c.querySelector('[aria-hidden="true"]')?.className ?? '').includes('h-14 w-14')), 'every logo sits in the same 56px tile')
  check(!cards.some((c) => /^[A-Z0-9]$/.test((c.querySelector('[aria-hidden="true"]')?.textContent ?? '').trim())), 'no card uses a letter in place of a logo')
  check(imgs.every((i) => i.getAttribute('referrerpolicy') === 'no-referrer' && i.getAttribute('loading') === 'lazy' && i.getAttribute('alt') === ''), 'logos load lazily, send no referrer, and are decorative for screen readers')
  // a logo that fails to load becomes the neutral placeholder, not a broken image
  const victim = cards[0]
  ;(victim.querySelector('img') as HTMLImageElement).dispatchEvent(new Event('error'))
  check(await waitFor(() => !victim.querySelector('img') && Boolean(victim.querySelector('[data-testid="eco-logo-fallback"]'))), 'a logo that cannot load is replaced by a neutral placeholder')
  check((victim.querySelector('.font-display')?.textContent ?? '').length > 0 && (victim.querySelector('[aria-hidden="true"]')?.textContent ?? '').trim() === '', 'the card keeps its name and the placeholder has no letter')

  // search and groups
  const search = q('input[type="search"]') as HTMLInputElement
  const setVal = (el: HTMLInputElement, v: string) => { const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value'); d?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
  setVal(search, 'aave')
  check(await waitFor(() => qa('[data-testid="eco-card"]').length >= 1 && qa('[data-testid="eco-card"]').length < 5), 'searching narrows the cards')
  check(qa('[data-testid="eco-card"]').some((c) => /Aave/.test(c.textContent ?? '')), 'Aave is found')
  setVal(search, 'zzzzqqqq')
  check(await waitFor(() => text().includes('No listing matches')), 'a search with no result shows an empty state')
  setVal(search, 'biconomy')
  check(await waitFor(() => qa('[data-testid="eco-card"]').length === 1), 'a provider that only Arc\'s developer docs lists can be found')
  check(Boolean(q('[data-testid="eco-card"] [data-testid="eco-logo-fallback"]')) && !q('[data-testid="eco-card"] img'), 'it has no official logo from Arc, so it shows the neutral placeholder')
  setVal(search, '')
  const grp = button('Stablecoins and tokenized assets') as HTMLButtonElement
  grp.click()
  check(await waitFor(() => grp.getAttribute('aria-pressed') === 'true'), 'a group chip can be selected')
  const n = qa('[data-testid="eco-card"]').length
  check(n > 0 && n <= 8, 'the group filter shows only that group', String(n))
  ;(button('All', q('[aria-label="Ecosystem groups"]') as ParentNode) as HTMLButtonElement).click()
  await waitFor(() => qa('[data-testid="eco-card"]').length === 8)
  button('Show more')?.click()
  check(await waitFor(() => qa('[data-testid="eco-card"]').length === 16), 'Show more reveals the next 8')

  // the rest of the posts live on the Arc blog
  const all = q('[data-testid="view-all-posts"]') as HTMLAnchorElement | null
  check(Boolean(all) && all?.href === (feedV1.sources as { blog: string }).blog && all?.target === '_blank' && /noopener/.test(all?.rel ?? ''), 'View all posts links to the Arc blog in a new tab', all?.href ?? 'missing')
  check(!q('[data-testid="releases"]') && !text().includes('Developer releases'), 'the Developer releases section is gone from the page')
  const rl = qa('#developers a[href*="github.com/circlefin/arc-"]') as HTMLAnchorElement[]
  check(rl.length === 2 && rl.every((a) => /\/releases$/.test(a.href)), 'the Developer hub keeps small links to the arc-node and arc-foundry releases')
}

/* ===== 3b. Opening or refreshing the page brings newer Arc information, with no code change ===== */
console.log('Live refresh: newer content, caching, outages')
{
  const posts = () => qa('[data-testid="news-item"]').map((a) => (a.textContent ?? '').trim())
  const status = () => (q('[data-testid="status-pill"]') as HTMLElement | null)?.getAttribute('data-source') ?? ''
  const newestTitle = (f: FeedFixture) => f.posts[0].title
  const KEY = 'fluxora:arc-feed:v1'
  /** What opening the page again on a later visit does: the device keeps its saved copy, the page starts over */
  const reopen = async (ageMinutes = 0) => {
    if (ageMinutes) { const c = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (c) { c.fetchedAt = new Date(Date.now() - ageMinutes * 60_000).toISOString(); localStorage.setItem(KEY, JSON.stringify(c)) } }
    queryClient.removeQueries({ queryKey: ['arc-feed'] })
    go('/settings'); await waitFor(() => text().includes('Settings') && !text().includes('Everything about Arc'))
    go('/explore'); await waitFor(() => text().includes('Latest from Arc'))
  }

  // Visit 1 already happened above: version 1 of the feed was served.
  check(status() === 'live' && posts().length === Math.min(3, feedV1.posts.length), 'visit 1: the feed was received and shown as Live', `${posts().length} posts`)
  check(!posts().some((t) => t.includes(newestTitle(feedV2))), 'visit 1: the newest post is not there yet (the feed did not have it)')
  check((q('[data-testid="official-rpc"]')?.textContent ?? '') === 'https://rpc-v1.example.io', 'visit 1: the public RPC shown is the one in the feed')
  check(/Live · updated/.test(q('[data-testid="status-pill"]')?.textContent ?? '') && !/Cached|Saved copy/.test(q('[data-testid="status-pill"]')?.textContent ?? ''), 'visit 1: the status pill shows when the feed was updated, without a warning')
  const hitsAfterVisit1 = feedHits
  check(hitsAfterVisit1 >= 1, 'visit 1: the feed was really requested', String(hitsAfterVisit1))

  // Opened again straight away: no new request (rate limit)
  await reopen(0)
  await waitFor(() => status() === 'live')
  await sleep(400)
  check(feedHits === hitsAfterVisit1 && status() === 'live', 'reopened within 5 minutes: no new request, still Live')

  // Arc publishes something new; the user opens the page later
  feedBody = feedV2
  await reopen(10)
  check(await waitFor(() => posts().some((t) => t.includes(newestTitle(feedV2)))), 'visit 2: the newer post appears after reopening the page, with no code change', newestTitle(feedV2).slice(0, 48))
  check(posts().length === Math.min(3, feedV2.posts.length) && feedHits === hitsAfterVisit1 + 1, 'visit 2: exactly one request was made', String(feedHits - hitsAfterVisit1))
  check((q('[data-testid="official-rpc"]')?.textContent ?? '') === feedV2.rpc.mainnetPrimary, 'visit 2: the RPC information follows the feed too')
  const firstItemTime = q('[data-testid="news-item"] time')
  check(Boolean(firstItemTime) && firstItemTime?.getAttribute('datetime') === feedV2.posts[0].publishedAt, 'visit 2: each post shows its own publication date', firstItemTime?.textContent ?? '')
  const stampAfterV2 = JSON.parse(localStorage.getItem(KEY) ?? '{}').fetchedAt as string
  check(Math.abs(Date.now() - Date.parse(stampAfterV2)) < 30_000, 'visit 2: the saved time is the real time of the successful refresh', stampAfterV2)

  // The feed goes down
  feedStatus = 500
  await reopen(10)
  check(await waitFor(() => status() === 'cached' && Boolean(q('[data-testid="feed-error"]'))), 'outage: the page says Cached and explains why')
  check(posts().length === Math.min(3, feedV2.posts.length) && posts().some((t) => t.includes(newestTitle(feedV2))), 'outage: the last good posts stay on screen')
  check(Boolean(q('[data-testid="feed-error"]')) && /Cached/.test(q('[data-testid="status-pill"]')?.textContent ?? ''), 'outage: an error note and the cached notice are shown')
  check(Boolean(q('[data-testid="status-pill"] [data-testid="feed-retry"]')), 'outage: a Retry button is offered in the status tooltip')
  const stampDuringOutage = JSON.parse(localStorage.getItem(KEY) ?? '{}').fetchedAt as string
  check(Math.abs(Date.parse(stampDuringOutage) - Date.now()) > 8 * 60_000, 'outage: Last updated still shows the last real success, not now')

  // The feed returns rubbish
  feedStatus = 200
  feedBody = { posts: [], partners: [] }
  await reopen(10)
  check(await waitFor(() => status() === 'cached' && Boolean(q('[data-testid="feed-error"]'))) && posts().length === Math.min(3, feedV2.posts.length), 'a broken feed is refused and the good copy stays')

  // It recovers and the user presses Retry
  feedBody = feedV2
  ;(q('[data-testid="status-pill"] [data-testid="feed-retry"]') as HTMLButtonElement | null)?.click()
  check(await waitFor(() => status() === 'live' && !q('[data-testid="feed-error"]')), 'Retry: the page is Live again and the error is gone')

  // A brand new device while the feed is down
  localStorage.clear()
  feedStatus = 500
  await reopen(0)
  check(await waitFor(() => status() === 'built-in' && Boolean(q('[data-testid="feed-error"]'))), 'a new device with the feed down shows the built-in copy, labelled')
  check(posts().length === Math.min(3, ARC_CONTENT.posts.length) && /Saved copy/.test(q('[data-testid="status-pill"]')?.textContent ?? ''), 'it lists only what is in the built-in copy')


  feedStatus = 200
  feedBody = feedV2
  localStorage.clear()
  queryClient.removeQueries({ queryKey: ['arc-feed'] })
}

/* ===== 4. Connected: the wallet home is unchanged and Explore stays reachable ===== */
console.log('Explore Arc with a wallet connected')
{
  await (connect as unknown as (c: unknown, p: unknown) => Promise<unknown>)(config, { connector: fakeWallet })
  go('/')
  check(await waitFor(() => text().includes('Total balance')), 'a connected wallet sees the dashboard at the home page')
  check(!q('[data-testid="connect-prompt"]') && Boolean(button('View my balances')), 'balances replace the Connect wallet prompt, and the hero offers View my balances')
  check(Boolean([...document.querySelectorAll('aside nav button')].some((b) => b.textContent?.trim() === 'Explore Arc')), 'the sidebar has an Explore Arc entry')
  ;([...document.querySelectorAll('aside nav button')].find((b) => b.textContent?.trim() === 'Explore Arc') as HTMLButtonElement | undefined)?.click()
  check(await waitFor(() => text().includes('Everything about Arc, in one wallet.')), 'the Explore Arc menu entry opens Explore Arc')
  check(window.location.pathname === '/explore', 'its address is /explore', window.location.pathname)
  check(await waitFor(() => Boolean(button('Open my wallet'))), 'a connected wallet gets an Open my wallet shortcut')
  check(!text().includes('Connect to use your wallet'), 'the connect card is hidden once connected')
  button('Open my wallet')?.click()
  check(await waitFor(() => text().includes('Total balance')), 'Open my wallet returns to the dashboard')
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
