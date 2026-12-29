/* oxlint-disable typescript/require-await -- the fake wallets must return promises to match the connector interfaces */
/**
 * The Arc <-> Sui bridge panel with FAKE wallets and REAL read-only network calls (Arc balances and fees, Circle's fee service,
 * Sui GraphQL). The fake EVM wallet and the fake Sui wallet only RECORD what they are asked to sign, and then reject or fail:
 * nothing is ever broadcast, no hash comes from a fake wallet, and no funds move.
 *
 * Run: bun run test:sui-ui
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
const { WagmiProvider, createConnector } = await import('wagmi')
const { connect } = await import('wagmi/actions')
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
const { ConnectKitProvider } = await import('connectkit')
const { config } = await import('../src/config/wallet')
const { default: SuiBridgePanel } = await import('../src/components/bridge/SuiBridgePanel')
const { SuiWalletContext } = await import('../src/components/bridge/suiWallet')
const { SUI_CCTP, SUI_USDC_BURN_TOKEN } = await import('../src/config/sui')
const { toBytes32 } = await import('../src/lib/cctpMessage')
const { listSuiTransfers, resetSuiTransfersCache, saveSuiTransfer } = await import('../src/lib/suiTransfers')
const { ARC_TOKEN_MESSENGER } = await import('../src/lib/cctpHistory')

const ARC_ACCOUNT = '0x000000000000000000000000000000000000dEaD' as const // a public address that holds Arc USDC; only read from
const SUI_ACCOUNT = `0x${'ab'.repeat(32)}`
const SUI_DIGEST = 'jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m'
const FAKE_HASH = `0x${'cd'.repeat(32)}`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/* ---- fake EVM wallet: records requests, then rejects them ---- */
const evm = { chainId: 5042, sent: [] as Array<Record<string, string>>, mode: 'reject' as 'reject' | 'approve' }
const provider = {
  request: async ({ method, params }: { method: string; params?: unknown[] }) => {
    switch (method) {
      case 'eth_chainId': return `0x${evm.chainId.toString(16)}`
      case 'eth_accounts':
      case 'eth_requestAccounts': return [ARC_ACCOUNT]
      case 'eth_sendTransaction': {
        evm.sent.push((params?.[0] ?? {}) as Record<string, string>)
        await sleep(200)
        if (evm.mode === 'reject') throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
        return FAKE_HASH
      }
      default: throw Object.assign(new Error(`fake wallet: unsupported ${method}`), { code: -32601 })
    }
  },
  on: () => undefined,
  removeListener: () => undefined,
}
const fakeEvm = createConnector((cfg) => ({
  id: 'fake', name: 'Fake wallet', type: 'fake',
  setup: async () => undefined,
  connect: (async () => ({ accounts: [ARC_ACCOUNT], chainId: evm.chainId })) as never,
  disconnect: async () => undefined,
  getAccounts: async () => [ARC_ACCOUNT],
  getChainId: async () => evm.chainId,
  isAuthorized: async () => true,
  switchChain: async ({ chainId }) => { evm.chainId = chainId; cfg.emitter.emit('change', { chainId }); const c = cfg.chains.find((x) => x.id === chainId); if (!c) throw new Error('unknown chain'); return c },
  onAccountsChanged: () => undefined, onChainChanged: () => undefined, onDisconnect: () => undefined,
  getProvider: async () => provider,
}))

/* ---- fake Sui wallet: records what it is asked to sign, never broadcasts ---- */
const suiW = {
  address: SUI_ACCOUNT as string | undefined,
  gas: 5_000_000_000n,
  usdc: 5_000_000n,
  requests: [] as number[],
  result: { ok: false, rejected: true, error: 'User rejected' } as { ok: boolean; digest?: string; error?: string; rejected?: boolean },
  wait: { ok: true } as { ok: boolean; failed?: boolean; error?: string },
}
const fakeSuiApi = () => ({
  address: suiW.address,
  walletName: 'Fake Sui wallet',
  getBalance: async (coinType: string) => (coinType === '0x2::sui::SUI' ? suiW.gas : suiW.usdc),
  signAndExecute: async (tx: { getData: () => { commands: unknown[] } }) => { suiW.requests.push(tx.getData().commands.length); await sleep(100); return suiW.result },
  waitForTx: async () => suiW.wait,
  ConnectControl: () => React.createElement('button', { type: 'button' }, 'Connect Sui (fake)'),
})
const SuiHost = () => React.createElement(SuiWalletContext.Provider, { value: fakeSuiApi() }, React.createElement(SuiBridgePanel, { initialFrom: 'arc', onPickEvm: (a: number, b: number) => { picked.push([a, b]) } }))
const picked: Array<[number, number]> = []

/* ---- Iris: fake the attestation endpoint only, everything else is the real network ---- */
let iris: { status: number; body?: unknown } = { status: 404 }
const realFetch = globalThis.fetch.bind(globalThis)
globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url)
  if (u.includes('iris-api.circle.com/v2/messages/')) return new Response(iris.body === undefined ? null : JSON.stringify(iris.body), { status: iris.status })
  return realFetch(url as string, init)
}) as typeof fetch

/* ---- a message that matches a Sui -> Arc burn of 1 USDC, as Circle would return it ---- */
const be = (n: bigint, bytes: number) => n.toString(16).padStart(bytes * 2, '0')
const word = (hex: string) => hex.replace(/^0x/, '').padStart(64, '0')
function message(over: { amount?: bigint; recipient?: string } = {}) {
  const header = [be(1n, 4), be(8n, 4), be(26n, 4), word('0x' + 'ee'.repeat(32)), word(SUI_ACCOUNT), word(ARC_TOKEN_MESSENGER), '00'.repeat(32), be(2000n, 4), be(2000n, 4)].join('')
  const body = [be(1n, 4), word(SUI_USDC_BURN_TOKEN), word(over.recipient ?? ARC_ACCOUNT), be(over.amount ?? 1_000_000n, 32), word(SUI_ACCOUNT), be(0n, 32), be(0n, 32), be(0n, 32)].join('')
  return `0x${header}${body}`
}

let pass = 0
let fail = 0
const check = (cond: boolean, name: string, extra = '') => { if (cond) { pass++; console.log(`  ok   ${name}${extra ? ` (${extra})` : ''}`) } else { fail++; console.log(`  FAIL ${name}${extra ? ` (${extra})` : ''}`) } }
const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const waitFor = async (fn: () => boolean, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(50) } return false }
const q = (sel: string) => document.querySelector(sel) as HTMLElement | null
const qa = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[]
const button = (label: string) => qa('button').find((b) => b.textContent?.trim().includes(label)) as HTMLButtonElement | undefined
const setInput = (el: HTMLInputElement, v: string) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
const click = (el: Element | null | undefined) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
const step = (k: string) => q(`[data-testid="sui-steps"] [data-step="${k}"]`)?.getAttribute('data-state') ?? ''
const input = (sel: string) => q(sel) as HTMLInputElement

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 500, refetchOnWindowFocus: false, staleTime: 0 } } })
let root = createRoot((document.body.innerHTML = '<div id="root"></div>', document.getElementById('root') as HTMLElement))
const mount = () => {
  root.unmount()
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root') as HTMLElement)
  root.render(React.createElement(WagmiProvider, { config, reconnectOnMount: false }, React.createElement(QueryClientProvider, { client: queryClient }, React.createElement(ConnectKitProvider, null, React.createElement(SuiHost)))))
}
localStorage.clear()
resetSuiTransfersCache()
mount()
await sleep(800)
await (connect as unknown as (c: unknown, p: unknown) => Promise<unknown>)(config, { connector: fakeEvm })

console.log('The panel')
check(await waitFor(() => Boolean(q('[data-testid="sui-panel"]')) && text().includes('Standard Transfer')), 'it renders with both wallets and Standard Transfer')
check(!/fast/i.test(q('[data-testid="sui-mode"]')?.textContent ?? '') && /only mode Circle supports/.test(text()), 'Fast is not offered: Standard is the only mode')
check(!/testnet|sandbox/i.test(text()), 'no testnet or sandbox wording anywhere')
check(Boolean(q('[data-testid="arc-wallet"]')) && Boolean(q('[data-testid="sui-wallet"]')) && text().includes('Connect Sui (fake)'), 'an Arc wallet chip and a Sui wallet chip, each with its own control')
check(await waitFor(() => (q('[data-testid="sui-route"]')?.textContent ?? '').includes('0 USDC (live from Circle)')), "the protocol fee shown is read live from Circle's fee service")
check(/Arc → Circle CCTP V2 → Sui/.test(q('[data-testid="sui-route"]')?.textContent ?? ''), 'route details name the route')
check(await waitFor(() => /Balance [\d.,]+ · Max/.test(text())), 'the real Arc USDC balance of the connected wallet is shown')
check(Boolean((button('Review transfer') as HTMLButtonElement)?.disabled), 'Review is off until there is an amount')

console.log('Validation, before anything is signed')
setInput(input('#sui-amt'), '0.5')
await sleep(200)
check((button('Review transfer') as HTMLButtonElement).disabled === false, 'a valid amount and both wallets enable Review')
setInput(input('#sui-amt'), '999999999')
check(await waitFor(() => /Insufficient USDC on Arc/.test(text())), 'an amount above the balance is refused with a reason')
setInput(input('#sui-amt'), '0.5')
click(button('Another address'))
await sleep(100)
setInput(input('input[aria-label="Sui recipient address"]'), '0x1111111111111111111111111111111111111111')
check(await waitFor(() => /Arc \(EVM\) address/.test(text())) && (button('Review transfer') as HTMLButtonElement).disabled, 'an Arc address typed as the Sui recipient is refused')
setInput(input('input[aria-label="Sui recipient address"]'), `0x${'0'.repeat(64)}`)
check(await waitFor(() => /zero address/.test(text())), 'the zero address is refused')
setInput(input('input[aria-label="Sui recipient address"]'), SUI_CCTP.states.messageTransmitterV2)
check(await waitFor(() => /Circle CCTP contract/.test(text())), 'a Circle contract address is refused')
setInput(input('input[aria-label="Sui recipient address"]'), SUI_ACCOUNT)
await sleep(200)
click(button('Review transfer'))
check(await waitFor(() => Boolean(q('[data-testid="sui-review"]'))), 'Review opens a confirmation step')
check(q('[data-testid="sui-review-recipient"]')?.textContent === SUI_ACCOUNT, 'the full recipient address is shown for checking')
check((q('[data-testid="sui-confirm"]') as HTMLButtonElement).disabled, 'Confirm is disabled until the person ticks the confirmation')
check(evm.sent.length === 0 && suiW.requests.length === 0, 'no wallet has been asked to sign anything yet')

console.log('Preflight blocks a transfer that could not be completed')
suiW.gas = 0n
click(q('[data-testid="sui-ack"]'))
await sleep(100)
click(q('[data-testid="sui-confirm"]'))
check(await waitFor(() => /needs some SUI for gas/.test(text())), 'with no SUI for the receive step the transfer is refused before the burn')
check(evm.sent.length === 0 && suiW.requests.length === 0 && listSuiTransfers().length === 0, 'and nothing was signed, sent or stored')
suiW.gas = 5_000_000_000n

console.log('A declined wallet prompt moves nothing')
click(button('Review transfer'))
await waitFor(() => Boolean(q('[data-testid="sui-ack"]')))
click(q('[data-testid="sui-ack"]'))
await sleep(100)
click(q('[data-testid="sui-confirm"]'))
check(await waitFor(() => evm.sent.length >= 1, 20000), 'after confirming, the Arc wallet is asked for the approval (the first real prompt)')
check(await waitFor(() => /declined/i.test(text()), 20000), 'declining it shows a plain message')
check(evm.sent.every((t) => (t.data ?? '').startsWith('0x095ea7b3')) && listSuiTransfers().length === 0, 'only an approval was requested (no burn), and no transfer was recorded')
check(!/Transfer complete/.test(text()), 'no success is shown')

console.log('Sui -> Arc: burn, attestation checks, receive')
evm.sent.length = 0
mount()
await sleep(800)
await (connect as unknown as (c: unknown, p: unknown) => Promise<unknown>)(config, { connector: fakeEvm })
await waitFor(() => Boolean(q('[data-testid="sui-panel"]')))
click(q('button[aria-label="Swap direction"]'))
check(await waitFor(() => /Recipient on Arc/.test(text())), 'the direction flips to Sui -> Arc')
await waitFor(() => /Balance 5/.test(text()))
setInput(input('#sui-amt'), '1')
await sleep(200)
click(button('Review transfer'))
await waitFor(() => Boolean(q('[data-testid="sui-ack"]')))
click(q('[data-testid="sui-ack"]'))
await sleep(100)
suiW.result = { ok: false, rejected: true, error: 'User rejected' }
click(q('[data-testid="sui-confirm"]'))
check(await waitFor(() => /declined the transaction in your Sui wallet/.test(text()), 20000), 'declining the Sui signature is explained: nothing was sent')
check(suiW.requests.length === 1 && listSuiTransfers().length === 0, 'one request was made and nothing was stored')

suiW.result = { ok: true, digest: SUI_DIGEST }
iris = { status: 404 }
click(button('Review transfer'))
await waitFor(() => Boolean(q('[data-testid="sui-ack"]')))
click(q('[data-testid="sui-ack"]'))
await sleep(100)
const before = suiW.requests.length
click(q('[data-testid="sui-confirm"]'))
click(q('[data-testid="sui-confirm"]'))
check(await waitFor(() => step('burn') === 'confirmed' && step('attestation') === 'processing', 20000), 'the burn is confirmed, then the attestation is waited for')
check(suiW.requests.length === before + 1, 'pressing Confirm twice submitted ONE transaction')
check(step('mint') === 'waiting' && !/Transfer complete/.test(text()), 'the receive step has not happened and no success is shown')
check(listSuiTransfers()[0]?.id === SUI_DIGEST && listSuiTransfers()[0]?.status === 'attesting', 'the transfer is stored, so it can be resumed after a reload')
check(qa('[data-testid="sui-steps"] a').some((a) => a.getAttribute('href') === `https://suiscan.xyz/mainnet/tx/${SUI_DIGEST}`), 'the burn shows its Sui explorer link')

console.log('A message that does not match the confirmed transfer is never received')
iris = { status: 200, body: { messages: [{ status: 'complete', attestation: '0x' + 'aa'.repeat(65), message: message({ amount: 2_000_000n }), eventNonce: '0x' + 'ee'.repeat(32) }] } }
check(await waitFor(() => /does not match your transfer/.test(text()), 15000), "Circle's message for a different amount is refused")
check(listSuiTransfers()[0]?.status === 'failed' && !button('Receive on Arc'), 'the transfer is marked failed and offers no receive button')

console.log('A matching message makes the transfer receivable, and success needs the destination')
localStorage.clear()
resetSuiTransfersCache()
evm.sent.length = 0
mount()
await sleep(800)
await (connect as unknown as (c: unknown, p: unknown) => Promise<unknown>)(config, { connector: fakeEvm })
await waitFor(() => Boolean(q('[data-testid="sui-panel"]')))
click(q('button[aria-label="Swap direction"]'))
await waitFor(() => /Balance 5/.test(text()))
setInput(input('#sui-amt'), '1')
await sleep(200)
click(button('Review transfer'))
await waitFor(() => Boolean(q('[data-testid="sui-ack"]')))
click(q('[data-testid="sui-ack"]'))
await sleep(100)
iris = { status: 200, body: { messages: [{ status: 'complete', attestation: '0x' + 'aa'.repeat(65), message: message(), eventNonce: '0x' + 'ee'.repeat(32) }] } }
click(q('[data-testid="sui-confirm"]'))
check(await waitFor(() => Boolean(q('[data-testid="sui-receive"]')), 25000), 'a message that matches the burn enables "Receive on Arc"')
check(step('attestation') === 'confirmed' && step('mint') === 'waiting' && !/Transfer complete/.test(text()), 'still no success: the receive step has not happened')
evm.mode = 'reject'
click(q('[data-testid="sui-receive"]'))
const asked = await waitFor(() => /declined|Receiving failed/.test(text()) || evm.sent.length > 0, 25000)
console.log('       receive outcome:', text().match(/(You declined[^.]*\.|Receiving failed[^.]*\.)/)?.[0] ?? '(none)', '| wallet prompts:', evm.sent.length)
check(asked, 'receiving either asks the Arc wallet or stops safely before it, with a message')
await sleep(1500)
check(!/Transfer complete/.test(text()) && listSuiTransfers()[0]?.status !== 'completed', 'a declined or unconfirmed receive never shows success')
check(listSuiTransfers()[0]?.status === 'ready-to-mint', 'the transfer returns to ready-to-receive, so it can be retried')

console.log('Resume after a reload')
mount()
await sleep(800)
await (connect as unknown as (c: unknown, p: unknown) => Promise<unknown>)(config, { connector: fakeEvm })
check(await waitFor(() => Boolean(q('[data-testid="sui-unfinished"]')) && /Ready to receive/.test(text())), 'an unfinished transfer is listed after a reload')
click(button('Continue'))
check(await waitFor(() => Boolean(q('[data-testid="sui-receive"]'))), 'Continue brings back the receive button')

console.log('A burn that cannot be confirmed yet is not written off')
const fresh = async () => {
  evm.sent.length = 0
  mount()
  await sleep(800)
  await (connect as unknown as (c: unknown, p: unknown) => Promise<unknown>)(config, { connector: fakeEvm })
  await waitFor(() => Boolean(q('[data-testid="sui-panel"]')))
}
const startSuiToArc = async (digest: string, wait: typeof suiW.wait) => {
  localStorage.clear()
  resetSuiTransfersCache()
  suiW.result = { ok: true, digest }
  suiW.wait = wait
  iris = { status: 404 }
  await fresh()
  click(q('button[aria-label="Swap direction"]'))
  await waitFor(() => /Balance 5/.test(text()))
  setInput(input('#sui-amt'), '1')
  await sleep(200)
  click(button('Review transfer'))
  await waitFor(() => Boolean(q('[data-testid="sui-ack"]')))
  click(q('[data-testid="sui-ack"]'))
  await sleep(100)
  click(q('[data-testid="sui-confirm"]'))
}
await startSuiToArc('Ac9xJbBQmFtjQkGzqiSfsjmDyoqvyW1D7DhjRehqMAni', { ok: false, error: 'network down' })
check(await waitFor(() => /could not be confirmed yet/.test(text()), 20000), 'if the network cannot confirm the burn, the person is told it may still succeed')
check(listSuiTransfers()[0]?.status === 'burning' && !q('[data-testid="sui-steps"] [data-state="failed"]'), 'the transfer stays open (burning), it is NOT marked failed, so the burned USDC is never abandoned')
suiW.wait = { ok: true }
await fresh()
check(await waitFor(() => Boolean(q('[data-testid="sui-unfinished"]'))), 'after a reload it is listed under Unfinished transfers')
click(button('Continue'))
check(await waitFor(() => listSuiTransfers()[0]?.status === 'attesting', 15000), 'Continue re-checks the burn and moves on to the attestation')
await startSuiToArc('Bk7xJbBQmFtjQkGzqiSfsjmDyoqvyW1D7DhjRehqMAni', { ok: false, failed: true, error: 'MoveAbort' })
check(await waitFor(() => listSuiTransfers()[0]?.status === 'failed' && listSuiTransfers()[0]?.failedAt === 'burn', 20000), 'a burn that Sui reports as failed IS marked failed')
check(!button('Receive on Arc') && !/Transfer complete/.test(text()), 'and offers no receive and no success')

console.log('The review applies to exactly what was shown')
localStorage.clear()
resetSuiTransfersCache()
await fresh()
setInput(input('#sui-amt'), '0.5')
await sleep(300)
click(button('Review transfer'))
await waitFor(() => Boolean(q('[data-testid="sui-ack"]')))
click(q('[data-testid="sui-ack"]'))
await sleep(100)
check(!(q('[data-testid="sui-confirm"]') as HTMLButtonElement).disabled, 'ticked review: Confirm is enabled')
click(button('Another address'))
await sleep(200)
check(!q('[data-testid="sui-review"]'), 'changing the recipient closes the review')
setInput(input('input[aria-label="Sui recipient address"]'), SUI_ACCOUNT)
await sleep(200)
click(button('Review transfer'))
await waitFor(() => Boolean(q('[data-testid="sui-ack"]')))
check(!input('[data-testid="sui-ack"]').checked && (q('[data-testid="sui-confirm"]') as HTMLButtonElement).disabled, 'and the confirmation tick starts unticked again for the new review')

console.log('An attestation that does not verify never reaches the Sui wallet')
localStorage.clear()
resetSuiTransfersCache()
saveSuiTransfer({ id: `0x${'12'.repeat(32)}`, direction: 'arc-to-sui', amount: '1000000', sender: ARC_ACCOUNT, recipient: SUI_ACCOUNT, message: message(), attestation: '0x' + 'aa'.repeat(65), nonce: '0x' + 'ee'.repeat(32), status: 'ready-to-mint' })
suiW.requests.length = 0
await fresh()
click(button('Continue'))
await waitFor(() => Boolean(q('[data-testid="sui-receive"]')))
click(q('[data-testid="sui-receive"]'))
check(await waitFor(() => /attestation did not verify/.test(text()), 20000), "a forged or truncated attestation is refused with a reason, before any wallet prompt")
check(suiW.requests.length === 0 && listSuiTransfers()[0]?.status === 'ready-to-mint', 'the Sui wallet was never asked to sign, and the transfer is still ready (nothing is lost)')

console.log('Leaving Sui mode')
const toSel = q('#sui-net-To') as unknown as HTMLSelectElement
const fromSel = q('#sui-net-From') as unknown as HTMLSelectElement
check([...toSel.options].some((o) => o.value === 'sui') && [...fromSel.options].some((o) => o.disabled && /not available with Sui/.test(o.textContent ?? '')), 'the selectors show Sui, and networks that cannot pair with Sui are disabled with a reason')
Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set?.call(toSel, '1')
toSel.dispatchEvent(new Event('change', { bubbles: true }))
check(picked.length === 1 && picked[0].join() === '5042,1', 'choosing another network on the Sui side hands the route back to the normal bridge (Arc -> Ethereum)')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
