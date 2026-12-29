/**
 * The real Sui wallet runtime (Mysten dApp Kit) behind the Bridge page's network selector, with the feature flag ON.
 * No wallet is installed in this environment, so nothing can connect or sign: it checks that the route loads and that
 * leaving it returns to the normal bridge. Run: bun run test:sui-route
 */
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register({ url: 'http://localhost/bridge', width: 390, height: 844 })
const g = globalThis as unknown as Record<string, unknown>
g.IS_REACT_ACT_ENVIRONMENT = false
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
g.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }
;(window as unknown as { happyDOM: { settings: { fetch: { disableSameOriginPolicy: boolean } } } }).happyDOM.settings.fetch.disableSameOriginPolicy = true
process.env.VITE_ENABLE_SUI_BRIDGE = 'true'
process.env.VITE_ARC_CONTENT_URL = 'http://127.0.0.1:9/none.json'

const React = await import('react')
const { createRoot } = await import('react-dom/client')
const { WagmiProvider } = await import('wagmi')
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
const { ConnectKitProvider } = await import('connectkit')
const { config } = await import('../src/config/wallet')
const { Bridge } = await import('../src/pages/Bridge')

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (cond: boolean, name: string, extra = '') => { if (cond) { pass++; console.log(`  ok   ${name}${extra ? ` (${extra})` : ''}`) } else { fail++; console.log(`  FAIL ${name}${extra ? ` (${extra})` : ''}`) } }
const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const waitFor = async (fn: () => boolean, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(50) } return false }
const setSelect = (el: HTMLSelectElement, v: string) => { Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true })) }

document.body.innerHTML = '<div id="root"></div>'
createRoot(document.getElementById('root') as HTMLElement).render(
  React.createElement(WagmiProvider, { config, reconnectOnMount: false }, React.createElement(QueryClientProvider, { client: new QueryClient() }, React.createElement(ConnectKitProvider, null, React.createElement(Bridge, {})))),
)

console.log('Bridge page with the Sui flag ON')
const from = () => document.querySelector('#net-From') as HTMLSelectElement
check(await waitFor(() => Boolean(from())), 'the normal bridge renders')
check([...from().options].some((o) => o.value === 'sui' && o.textContent === 'Sui') && [...(document.querySelector('#net-To') as HTMLSelectElement).options].some((o) => o.value === 'sui'), 'Sui is offered in both the From and the To selector')
const evmOptions = new Set([...from().options, ...(document.querySelector('#net-To') as HTMLSelectElement).options].map((o) => o.value).filter((v) => v !== 'sui'))
check(evmOptions.size === 7, 'all seven existing networks are still listed (each selector hides the one chosen on the other side)')
setSelect(from(), 'sui')
check(await waitFor(() => Boolean(document.querySelector('[data-testid="sui-panel"]'))), 'choosing Sui opens the Sui route (lazy-loaded)')
check(await waitFor(() => Boolean(document.querySelector('[data-testid="sui-wallet"]')) && Boolean(document.querySelector('[data-testid="arc-wallet"]'))), 'the real Sui wallet runtime mounts next to the Arc wallet')
check(/Not connected/.test(text()) && !/testnet/i.test(text()), 'no Sui wallet is connected, and nothing about a testnet')
check((document.querySelector('#sui-net-From') as HTMLSelectElement).value === 'sui' && (document.querySelector('#sui-net-To') as HTMLSelectElement).value === 'arc', 'it is Sui -> Arc')
const leave = document.querySelector('#sui-net-From') as HTMLSelectElement
setSelect(leave, '1')
check(await waitFor(() => Boolean(document.querySelector('#net-From')) && (document.querySelector('#net-From') as HTMLSelectElement).value === '1' && (document.querySelector('#net-To') as HTMLSelectElement).value === '5042'), 'choosing Ethereum on the Sui side returns to the normal bridge as Ethereum -> Arc')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
