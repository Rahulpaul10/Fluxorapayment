/* oxlint-disable typescript/require-await -- the fake wallet methods must return promises to match the connector interface */
/**
 * Circle integrations hub, Universal Pay, NanoPay, Agent Pay and the unified payment details, with a FAKE wallet and REAL Arc
 * reads. The fake wallet only RECORDS the transactions it is asked to sign and then rejects them: nothing is ever
 * broadcast, and no hash in the app comes from the fake wallet.
 *
 * Run: bun run test:payments
 */
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register({ url: 'http://localhost/circle', width: 390, height: 844 })
const g = globalThis as unknown as Record<string, unknown>
g.IS_REACT_ACT_ENVIRONMENT = false
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
g.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }
;(window as unknown as { happyDOM: { settings: { fetch: { disableSameOriginPolicy: boolean } } } }).happyDOM.settings.fetch.disableSameOriginPolicy = true

process.env.VITE_FLUXORA_PAY_ADDRESS = ''
// The Explore page is not used here, but keep the content feed local so no test depends on the repository being online.
process.env.VITE_ARC_CONTENT_URL = 'http://127.0.0.1:9/none.json'

const React = await import('react')
const { createRoot } = await import('react-dom/client')
const { WagmiProvider, createConnector } = await import('wagmi')
const { connect } = await import('wagmi/actions')
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
const { ConnectKitProvider } = await import('connectkit')
const { encodeFunctionData, erc20Abi } = await import('viem')
const { config } = await import('../src/config/wallet')
const { default: App } = await import('../src/App')
const book = await import('../src/lib/addressBook')
const records = await import('../src/lib/paymentRecords')

const ACCOUNT = '0x000000000000000000000000000000000000dEaD' as const // public address; only read from and used as the fake wallet's account
const MERCHANT = '0x1111111111111111111111111111111111111111' as const
const USDC_ADDR = '0x3600000000000000000000000000000000000000'
const FAKE_HASH = `0x${'ab'.repeat(32)}`

interface Sent { tx: Record<string, string> }
const wallet = { chainId: 5042, account: ACCOUNT as string, mode: 'reject' as 'approve' | 'reject', sent: [] as Sent[] }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const hex = (n: number) => `0x${n.toString(16)}`

const provider = {
  request: async ({ method, params }: { method: string; params?: unknown[] }) => {
    switch (method) {
      case 'eth_chainId': return hex(wallet.chainId)
      case 'eth_accounts':
      case 'eth_requestAccounts': return [wallet.account]
      case 'eth_sendTransaction': {
        wallet.sent.push({ tx: (params?.[0] ?? {}) as Record<string, string> })
        await sleep(300)
        if (wallet.mode === 'reject') throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
        return FAKE_HASH
      }
      default: throw Object.assign(new Error(`fake wallet: unsupported ${method}`), { code: -32601 })
    }
  },
  on: () => undefined,
  removeListener: () => undefined,
}

const fakeWallet = createConnector((cfg) => ({
  id: 'fake',
  name: 'Fake wallet',
  type: 'fake',
  setup: async () => undefined,
  connect: (async () => ({ accounts: [wallet.account as `0x${string}`], chainId: wallet.chainId })) as never,
  disconnect: async () => undefined,
  getAccounts: async () => [wallet.account as `0x${string}`],
  getChainId: async () => wallet.chainId,
  isAuthorized: async () => true,
  switchChain: async ({ chainId }) => {
    wallet.chainId = chainId
    cfg.emitter.emit('change', { chainId })
    const chain = cfg.chains.find((c) => c.id === chainId)
    if (!chain) throw new Error('unknown chain')
    return chain
  },
  onAccountsChanged: (accounts: string[]) => cfg.emitter.emit('change', { accounts: accounts as `0x${string}`[] }),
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
const waitFor = async (fn: () => boolean, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(50) } return false }
const button = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(label))
const go = (path: string) => { window.history.pushState(null, '', path); window.dispatchEvent(new PopStateEvent('popstate')) }


const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 500, refetchOnWindowFocus: false, staleTime: 0 } } })
document.body.innerHTML = '<div id="root"></div>'
createRoot(document.getElementById('root') as HTMLElement).render(
  React.createElement(WagmiProvider, { config, reconnectOnMount: false }, React.createElement(QueryClientProvider, { client: queryClient }, React.createElement(ConnectKitProvider, null, React.createElement(App)))),
)
const q = (sel: string) => document.querySelector(sel)
const qa = (sel: string) => [...document.querySelectorAll(sel)]
const setSelect = (el: HTMLSelectElement, v: string) => { Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true })) }
const setInput = (el: HTMLInputElement, v: string) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
const stepState = (key: string) => q(`[data-testid="payment-steps"] [data-step="${key}"]`)?.getAttribute('data-state') ?? ''

const keys = (tx: Record<string, string>) => Object.keys(tx).sort().join(',')
const transferData = (to: string, amount: bigint) => encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to as `0x${string}`, amount] }).toLowerCase()

await sleep(1500)
await (connect as unknown as (c: unknown, p: unknown) => Promise<unknown>)(config, { connector: fakeWallet })
await waitFor(() => text().includes('0x0000…dEaD'))

/* ===== 1. Circle integrations hub ===== */
console.log('Circle integrations hub')
{
  go('/circle')
  check(await waitFor(() => qa('[data-testid="integration-card"]').length === 7), 'seven integration cards', String(qa('[data-testid="integration-card"]').length))
  const byId = (id: string) => q(`[data-testid="integration-card"][data-id="${id}"]`) as HTMLElement
  const status = (id: string) => byId(id)?.querySelector('[data-testid="integration-status"]')?.getAttribute('data-status')
  check(['arc', 'usdc', 'cctp', 'gateway', 'paymaster', 'nanopayments', 'agent'].every((id) => Boolean(byId(id))), 'Arc, USDC, CCTP, Gateway, Paymaster, NanoPayments and Agent Payments are all there')
  check(status('arc') === 'live' && status('usdc') === 'live' && status('cctp') === 'live', 'Arc, USDC and CCTP are Live')
  check(qa('[data-testid="integration-card"] [data-status="live"]').length === 3, 'nothing else is labelled Live', String(qa('[data-testid="integration-card"] [data-status="live"]').length))
  check(status('paymaster') === 'not-applicable' && (byId('paymaster').querySelector('[data-testid="status-note"]')?.textContent ?? '') === 'Not applicable on Arc — Arc uses USDC for gas.', 'Paymaster says exactly: Not applicable on Arc — Arc uses USDC for gas.')
  check(status('gateway') === 'not-integrated' && status('nanopayments') === 'not-integrated' && status('agent') === 'not-integrated', 'Gateway, NanoPayments and Agent Payments are not claimed as integrated')
  check(/not Circle Nanopayments/.test(byId('nanopayments').textContent ?? '') && /not a Circle Agent Wallet/.test(byId('agent').textContent ?? ''), 'FLUXORA\'s own features are not passed off as Circle\'s')
  for (const id of ['arc', 'usdc', 'cctp', 'gateway', 'paymaster', 'nanopayments', 'agent']) {
    const c = byId(id)
    check(/What it does/.test(c.textContent ?? '') && /How FLUXORA uses it/.test(c.textContent ?? '') && /Status/.test(c.textContent ?? ''), `${id}: what it does, how FLUXORA uses it, status`)
  }
  const logo = q('[data-testid="arc-logo"]') as HTMLImageElement | null
  check(Boolean(logo) && /^https:\/\/cdn\.prod\.website-files\.com\//.test(logo?.src ?? ''), 'the Arc card uses Arc\'s own logo file from arc.io')
  check(!qa('[data-testid="integration-card"] img').some((i) => !/website-files\.com/.test((i as HTMLImageElement).src) && !/svg|data:/.test((i as HTMLImageElement).src)), 'no other card carries an invented logo image')
  check(await waitFor(() => /^\d[\d,]*$/.test((q('[data-testid="hub-arc-block"]')?.textContent ?? '').trim()), 20000), 'the Arc card shows a real block number read now', q('[data-testid="hub-arc-block"]')?.textContent ?? '')
  check(await waitFor(() => /Online|Slow/.test(q('[data-testid="hub-arc-status"]')?.textContent ?? ''), 20000), 'and the real network status')
  check(await waitFor(() => /Active|Paused/.test(q('[data-testid="hub-usdc-state"]')?.textContent ?? ''), 20000), 'the USDC card shows the contract state read from Arc', q('[data-testid="hub-usdc-state"]')?.textContent ?? '')
  const links = qa('[data-testid="integration-card"] a[href^="http"]') as HTMLAnchorElement[]
  check(links.length >= 7 && links.every((a) => a.target === '_blank' && /noopener/.test(a.rel) && a.href.startsWith('https://')), 'official documentation links open safely', String(links.length))
  check(/Testnet and Needs credentials are not used today/.test(text()), 'the page says which statuses are not in use today and why')
}

/* ===== 2. The Dashboard: no Universal USDC Payments section, a three-dot menu instead ===== */
console.log('Dashboard menu')
{
  go('/')
  check(await waitFor(() => text().includes('Total balance') && Boolean(q('[data-testid="dashboard-menu-button"]'))), 'the dashboard has the three-dot menu button')
  check(!q('[data-testid="universal-card"]') && !text().includes('Universal USDC Payments') && !text().includes('Try Universal Pay') && !text().includes('Move, pay, and settle USDC across the Circle ecosystem.'), 'the Universal USDC Payments section is gone from the Dashboard')
  check(!qa('main a, main button').some((b) => ['NanoPay', 'Agent Pay', 'Circle integrations'].includes((b.textContent ?? '').trim())), 'and so are its NanoPay, Agent Pay and Circle integrations links')
  check(['Send', 'Receive', 'Swap', 'Bridge'].every((l) => qa('button').some((b) => (b.textContent ?? '').trim() === l)), 'Send, Receive, Swap and Bridge are still there')
  const btn = q('[data-testid="dashboard-menu-button"]') as HTMLButtonElement
  check(btn.getAttribute('aria-label') === 'More options' && btn.getAttribute('aria-haspopup') === 'menu' && btn.getAttribute('aria-expanded') === 'false' && btn.querySelector('svg') !== null, 'it is an icon button with an accessible name')
  check(Boolean(btn.closest('[aria-label="Wallet balance"]')) && Boolean(q('[data-testid="wallet-address-short"]')) && Boolean(q('button[aria-label="Copy address"]')) && Boolean(q('button[aria-label="Show QR code"]')), 'it sits in the wallet header next to the address, Copy and QR, which are all still there')
  btn.click()
  check(await waitFor(() => Boolean(q('[data-testid="dashboard-menu"]'))) && btn.getAttribute('aria-expanded') === 'true', 'tapping it opens the menu')
  const items = qa('[data-testid="menu-item"]').map((i) => `${i.getAttribute('data-view')}:${(i.textContent ?? '').split(/(?=[A-Z][a-z])/)[0].trim()}`)
  const labels = qa('[data-testid="menu-item"]').map((i) => i.querySelector('span span')?.textContent ?? '')
  check(JSON.stringify(labels) === JSON.stringify(['Universal Pay', 'NanoPay', 'Agent Pay', 'Circle Integrations', 'Transaction History', 'Settings']), 'it lists Universal Pay, NanoPay, Agent Pay, Circle Integrations, Transaction History and Settings', items.join(' | '))
  check(document.activeElement === q('[data-testid="menu-item"]'), 'focus moves into the menu')
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  check(await waitFor(() => !q('[data-testid="dashboard-menu"]')) && document.activeElement === btn, 'Escape closes it and returns focus to the button')
  btn.click()
  await waitFor(() => Boolean(q('[data-testid="dashboard-menu"]')))
  ;(q('[data-testid="dashboard-menu-backdrop"]') as HTMLElement).click()
  check(await waitFor(() => !q('[data-testid="dashboard-menu"]')), 'a tap outside closes it')
  btn.click()
  await waitFor(() => Boolean(q('[data-testid="dashboard-menu"]')))
  ;(q('[data-testid="dashboard-menu"]') as HTMLElement).click()
  check(Boolean(q('[data-testid="dashboard-menu"]')), 'a tap inside the menu panel does not close it')
  const routes: Record<string, string> = { universal: '/universal', nanopay: '/nanopay', agent: '/agent', circle: '/circle', history: '/history', settings: '/settings' }
  for (const [view, path] of Object.entries(routes)) {
    go('/')
    await waitFor(() => Boolean(q('[data-testid="dashboard-menu-button"]')))
    ;(q('[data-testid="dashboard-menu-button"]') as HTMLButtonElement).click()
    await waitFor(() => Boolean(q('[data-testid="dashboard-menu"]')))
    ;(q(`[data-testid="menu-item"][data-view="${view}"]`) as HTMLButtonElement).click()
    check(await waitFor(() => window.location.pathname === path) && !q('[data-testid="dashboard-menu"]'), `${view}: opens ${path} and closes the menu`)
  }
}

/* ===== 3. Merchants are saved addresses, with an optional label ===== */
console.log('Merchants from the address book')
{
  book.resetAddressBookCache()
  const bad = book.addEntry('Bad label', MERCHANT, 'x'.repeat(41))
  check(!bad.ok && bad.field === 'label', 'a label over 40 characters is refused')
  const keyLike = book.addEntry('Keyish', MERCHANT, `0x${'ab'.repeat(32)}`)
  check(!keyLike.ok, 'a label shaped like a private key is refused')
  const ok = book.addEntry('Test Merchant', MERCHANT, 'API usage')
  check(ok.ok && ok.label === 'API usage', 'a merchant with an optional label is saved')
  const plain = book.addEntry('No Label Shop', '0x2222222222222222222222222222222222222222')
  check(plain.ok && plain.label === undefined, 'the label really is optional')
  go('/settings')
  check(await waitFor(() => Boolean(q('[data-testid="merchant-label"]')) && Boolean(document.querySelector('input[aria-label="New merchant label (optional)"]')), 20000), 'Settings lists the merchant')
  check((q('[data-testid="merchant-label"]')?.textContent ?? '') === 'API usage', 'and shows its label')
  check(Boolean(document.querySelector('input[aria-label="New merchant label (optional)"]')), 'the add form has an optional merchant label field')
}

/* ===== 4. NanoPay ===== */
console.log('FLUXORA NanoPay')
{
  wallet.sent.length = 0
  go('/nanopay')
  check(await waitFor(() => Boolean(q('[data-testid="nano-merchant"]'))), 'the page opens with merchants from the address book')
  check(/not Circle's Gateway Nanopayments/.test(text()), 'it says it is not Circle\'s Gateway Nanopayments')
  const sel = q('[data-testid="nano-merchant"]') as HTMLSelectElement
  check([...sel.options].some((o) => /Test Merchant · API usage/.test(o.textContent ?? '')) && [...sel.options].length === 3, 'the merchant list is exactly the saved addresses (plus the placeholder)', String(sel.options.length))
  setSelect(sel, [...sel.options].find((o) => /Test Merchant/.test(o.textContent ?? ''))?.value ?? '')
  check(['$0.01', '$0.05', '$0.10', '$0.50', '$1.00'].every((p) => Boolean(button(p))), 'the five price presets are offered')
  button('$0.05')?.click()
  setInput(q('[data-testid="nano-units"]') as HTMLInputElement, '3')
  check(await waitFor(() => /0\.15 USDC/.test(q('[data-testid="nano-summary"]')?.textContent ?? '')), 'units x price gives the USDC cost', '3 x $0.05 = 0.15')
  check(await waitFor(() => /Network fee \(estimate\)\s*0\.\d+ USDC/.test(q('[data-testid="nano-summary"]')?.textContent ?? ''), 20000), 'a real network fee estimate is shown')
  check(/Fee as a share of this payment\s*\d/.test(q('[data-testid="nano-summary"]')?.textContent ?? ''), 'and what share of the payment it is')
  const pay = q('[data-testid="nano-pay"]') as HTMLButtonElement
  check(await waitFor(() => !pay.disabled, 20000), 'the payment is ready only after balance, fee and compliance checks')
  check(wallet.sent.length === 0, 'nothing was sent before the button was pressed')
  pay.click()
  check(await waitFor(() => wallet.sent.length === 1), 'one wallet request after the click')
  const tx = wallet.sent[0]?.tx ?? {}
  check((tx.to ?? '').toLowerCase() === USDC_ADDR && (tx.data ?? '').toLowerCase() === transferData(MERCHANT, 150_000n), 'it is an ordinary USDC transfer of exactly 0.15 USDC to the merchant')
  check((tx.from ?? '').toLowerCase() === ACCOUNT.toLowerCase() && keys(tx) === 'data,from,to', 'from the connected wallet, with only from, to and data')
  check(await waitFor(() => /cancelled the payment/.test(text())), 'a rejection is reported as cancelled')
  check(!q('[data-testid="nano-summary"]')?.textContent?.includes(FAKE_HASH) && !text().includes('Make another payment'), 'and no receipt or hash is shown for a payment that was never sent')
  setInput(q('[data-testid="nano-units"]') as HTMLInputElement, 'abc')
  await sleep(300)
  check(!q('[data-testid="nano-summary"]') && (q('[data-testid="nano-pay"]') as HTMLButtonElement).disabled, 'a non-numeric usage amount shows no cost and cannot be paid')
  button('$0.01')?.click()
  setInput(q('[data-testid="nano-units"]') as HTMLInputElement, '1')
  check(await waitFor(() => /of this payment/.test(text()) && /network fee is \d+% of this payment/.test(text()), 20000), 'at $0.01 the real fee share is called out')
}

/* ===== 5. Agent Pay ===== */
console.log('Agent Pay: Fluxora Local Payment Assistant')
{
  wallet.sent.length = 0
  go('/agent')
  check(await waitFor(() => Boolean(q('[data-testid="agent-input"]'))), 'the page opens')
  check(text().includes('Fluxora Local Payment Assistant') && /not a Circle Agent Wallet and not a Circle AI agent/.test(text()), 'it is labelled as FLUXORA\'s own assistant, not a Circle agent')
  check(/cannot send anything until you press Approve/.test(text()), 'it says it cannot send without your approval')
  const input = q('[data-testid="agent-input"]') as HTMLInputElement
  setInput(input, 'Pay Test Merchant $2.50 for API usage')
  await sleep(500)
  check(wallet.sent.length === 0 && !q('[data-testid="payment-steps"]'), 'typing alone prepares and sends nothing')
  ;(q('[data-testid="agent-prepare"]') as HTMLButtonElement).click()
  check(await waitFor(() => stepState('received') === 'done' && stepState('merchant') === 'done'), 'instruction received and merchant verified from the address book')
  check(await waitFor(() => stepState('amount') === 'done', 20000), 'amount verified against the limit, the balance and the fee')
  check(stepState('prepared') === 'done' && stepState('approval') === 'active' && stepState('payment') === 'todo', 'payment prepared; waiting for your approval')
  const sum = q('[data-testid="agent-summary"]')?.textContent ?? ''
  check(/Pay\s*2\.5 USDC/.test(sum) && /Test Merchant/.test(sum) && /API usage/.test(sum), 'the summary shows amount, merchant and purpose')
  await sleep(1500)
  check(wallet.sent.length === 0, 'with the payment prepared, still nothing has been sent')
  ;(q('[data-testid="agent-approve"]') as HTMLButtonElement).click()
  check(await waitFor(() => wallet.sent.length === 1), 'only after Approve does the wallet get a request')
  const tx = wallet.sent[0]?.tx ?? {}
  check((tx.data ?? '').toLowerCase() === transferData(MERCHANT, 2_500_000n) && (tx.to ?? '').toLowerCase() === USDC_ADDR && keys(tx) === 'data,from,to', 'a USDC transfer of exactly 2.5 USDC to the saved merchant')
  check(await waitFor(() => /cancelled the payment/.test(text())), 'rejecting in the wallet ends it with nothing sent')
  // limits and unknown merchants
  ;(q('[data-testid="agent-reject"]') as HTMLButtonElement | null)?.click()
  setInput(q('[data-testid="agent-limit"]') as HTMLInputElement, '1')
  setInput(input, 'Pay Test Merchant $2.50 for API usage')
  ;(q('[data-testid="agent-prepare"]') as HTMLButtonElement).click()
  check(await waitFor(() => stepState('amount') === 'failed' && /Over your limit of 1 USDC/.test(text())), 'an amount over your limit is refused')
  check(!q('[data-testid="agent-approve"]'), 'and there is no Approve button for it')
  setInput(input, 'Pay Nobody Special $1 for stuff')
  ;(q('[data-testid="agent-prepare"]') as HTMLButtonElement).click()
  check(await waitFor(() => /No saved merchant matches/.test(text())), 'an unknown merchant is refused, never guessed')
  check(wallet.sent.length === 1, 'and the wallet received nothing more')
}

/* ===== 6. Universal Pay ===== */
console.log('Universal Pay')
{
  wallet.sent.length = 0
  go('/universal')
  check(await waitFor(() => Boolean(q('[data-testid="uni-merchant"]'))), 'the page opens with saved merchants')
  setSelect(q('[data-testid="uni-merchant"]') as HTMLSelectElement, [...(q('[data-testid="uni-merchant"]') as HTMLSelectElement).options].find((o) => /Test Merchant/.test(o.textContent ?? ''))?.value ?? '')
  setInput(q('[data-testid="uni-amount"]') as HTMLInputElement, '5')
  check(await waitFor(() => /Pay on Arc \(no bridge needed\)/.test(q('[data-testid="uni-route"]')?.textContent ?? ''), 20000), 'with enough USDC already on Arc the route is a direct payment, with no bridge')
  check(stepState('cctp') === 'unavailable' && /Not needed: your USDC is already on Arc/.test(text()), 'the CCTP step says it is not needed')
  check(stepState('arrive') === 'done', 'the USDC is shown as in the Arc wallet from the real balance')
  check(await waitFor(() => !(q('[data-testid="uni-pay"]') as HTMLButtonElement | null)?.disabled, 20000), 'the payment button unlocks')
  check(wallet.sent.length === 0, 'nothing is sent before the click')
  ;(q('[data-testid="uni-pay"]') as HTMLButtonElement).click()
  check(await waitFor(() => wallet.sent.length === 1), 'one wallet request after the click')
  const tx = wallet.sent[0]?.tx ?? {}
  check((tx.data ?? '').toLowerCase() === transferData(MERCHANT, 5_000_000n) && keys(tx) === 'data,from,to', 'a USDC transfer of exactly 5 USDC to the merchant')
  check(await waitFor(() => /cancelled the payment/.test(text())) && !text().includes('Verified receipt (done'), 'rejected: no receipt is shown')
  check(stepState('receipt') === 'todo', 'the receipt step stays not started')
  // a payment larger than what Arc holds needs the CCTP route
  setInput(q('[data-testid="uni-amount"]') as HTMLInputElement, '99999999')
  setSelect(q('[data-testid="uni-source"]') as HTMLSelectElement, '1')
  check(await waitFor(() => /Circle CCTP/.test(q('[data-testid="uni-route"]')?.textContent ?? ''), 20000), 'a larger payment is routed Source → Circle CCTP → Arc → merchant')
  check(stepState('cctp') !== 'unavailable' && /separate transaction that you sign on the source chain|Not started/.test(text()), 'the bridge step is its own transaction')
  check(/The payment unlocks when/.test(text()) && !q('[data-testid="uni-pay"]'), 'the payment stays locked until the USDC is really on Arc')
  ;(q('[data-testid="uni-detect"]') as HTMLButtonElement).click()
  check(await waitFor(() => /holds enough USDC|No chain I can read holds enough/.test(q('[data-testid="uni-detected"]')?.textContent ?? '')), 'Detect answers from real balances', q('[data-testid="uni-detected"]')?.textContent ?? '')
}

/* ===== 7. The Bridge opens with a plan filled in ===== */
console.log('Bridge presets (the Universal Pay hand-off)')
{
  go('/bridge?from=8453&to=5042&amount=12.5')
  check(await waitFor(() => Boolean(document.querySelector('input[inputmode="decimal"]'))), 'the Bridge opens')
  await sleep(500)
  const amt = [...document.querySelectorAll('input')].find((i) => (i as HTMLInputElement).value === '12.5')
  check(Boolean(amt), 'the amount is filled in')
  check([...document.querySelectorAll('select')].some((s) => (s as HTMLSelectElement).value === '8453') && [...document.querySelectorAll('select')].some((s) => (s as HTMLSelectElement).value === '5042'), 'the route is filled in: Base to Arc')
  go('/bridge?from=999&to=5042&amount=abc')
  await sleep(500)
  check(![...document.querySelectorAll('input')].some((i) => (i as HTMLInputElement).value === 'abc'), 'invalid values in the link are ignored')
}

/* ===== 8. Unified payment status on the transaction page (a real Arc transfer) ===== */
console.log('Payment details on the transaction page')
{
  const { createPublicClient, http, parseAbiItem } = await import('viem')
  const arc = createPublicClient({ transport: http('https://rpc.mainnet.arc.io') })
  const head = await arc.getBlockNumber()
  const logs = await arc.getLogs({ address: USDC_ADDR as `0x${string}`, event: parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)'), fromBlock: head - 2000n, toBlock: head })
  // a transaction with exactly one USDC transfer, so the expected amount is unambiguous
  const real = logs.find((l) => (l.args.value ?? 0n) > 0n && l.args.to && l.args.from && l.args.to.toLowerCase() !== l.args.from.toLowerCase() && logs.filter((o) => o.transactionHash === l.transactionHash).length === 1)
  if (!real) console.log('      no recent USDC transfer found on Arc: this section is skipped')
  else {
    const hash = real.transactionHash
    const to = real.args.to as `0x${string}`
    const value = real.args.value as bigint
    records.resetPaymentRecordsCache()
    go(`/tx?hash=${hash}&chain=5042`)
    check(await waitFor(() => Boolean(q('[data-testid="payment-summary"]')), 25000), 'a real USDC transfer shows Payment details')
    const s = () => q('[data-testid="payment-summary"]')?.textContent ?? ''
    check(/Payment ID/.test(s()) && /Amount/.test(s()) && /Token\s*USDC/.test(s()) && /Source chain/.test(s()) && /Destination chain\s*Arc Mainnet \(5042\)/.test(s()) && /Arc transaction/.test(s()) && /CCTP status/.test(s()) && /Payment status\s*Confirmed/.test(s()) && /Merchant/.test(s()) && /Verification/.test(s()), 'every requested field is there, with the real status')
    check((q('[data-testid="pay-id"]')?.textContent ?? '').startsWith('—'), 'no payment ID is invented for a plain transfer')
    check(/Not applicable/.test(q('[data-testid="pay-cctp"]')?.textContent ?? '') && q('[data-testid="pay-verification"]')?.getAttribute('data-kind') === 'no-record', 'CCTP and verification say not applicable / not compared when this app has no record')
    check(s().includes(hash.slice(0, 10)), 'it shows the real transaction hash')
    // the same transaction with a plan recorded by this app
    records.addPaymentRecord({ hash, kind: 'nanopay', merchantAddress: to, merchantName: 'Recorded Merchant', amountRaw: value.toString(), createdAt: Date.now() })
    check(await waitFor(() => q('[data-testid="pay-verification"]')?.getAttribute('data-kind') === 'verified'), 'with a matching record the receipt is Verified', `${q('[data-testid="pay-verification"]')?.getAttribute('data-kind')} ${q('[data-testid="pay-verification"]')?.textContent} value=${value}`)
    check(/Made with\s*NanoPay/.test(s()) && /Recorded Merchant/.test(s()) && /Not used: paid from USDC already on Arc/.test(s()), 'the record adds merchant, how it was made, and that no CCTP was used')
    records.addPaymentRecord({ hash, kind: 'nanopay', merchantAddress: to, merchantName: 'Recorded Merchant', amountRaw: (value + 1n).toString(), createdAt: Date.now() })
    check(await waitFor(() => q('[data-testid="pay-verification"]')?.getAttribute('data-kind') === 'mismatch') && /Does not match/.test(s()), 'a different expected amount shows a mismatch, not a success')
    records.addPaymentRecord({ hash, kind: 'nanopay', merchantAddress: '0x3333333333333333333333333333333333333333', amountRaw: value.toString(), createdAt: Date.now() })
    check(await waitFor(() => q('[data-testid="pay-verification"]')?.getAttribute('data-kind') === 'no-transfer'), 'a merchant that received nothing in the receipt is called out')
  }
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
