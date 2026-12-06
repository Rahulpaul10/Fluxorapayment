/**
 * Logic behind the Circle integrations hub, Universal Pay, NanoPay, Agent Pay and the payment details: pure rules, plus a live
 * check that every documentation link on the hub really loads. No wallet and no transactions.
 *
 * Run: bun run test:hub
 */
import { encodeAbiParameters, encodeEventTopics, parseAbi, type Hex } from 'viem'
import { INTEGRATIONS, STATUS_LABEL } from '../src/lib/circleIntegrations'
import { parseInstruction } from '../src/lib/agentParse'
import { nanoCost, NANO_PRESETS } from '../src/lib/nanoPay'
import { ARC_FEE_ALLOWANCE_RAW, bridgePresets, detectSource, isBurnHash, planRoute } from '../src/lib/universalRoute'
import { validateEntry, validateLabel, type AddressBookEntry } from '../src/lib/addressBook'
import { isPaymentRecord } from '../src/lib/paymentRecords'
import { paymentTransfer, verifyPayment } from '../src/lib/paymentView'
import { loadTxDetails, type TxReader } from '../src/lib/txDetails'

let pass = 0
let fail = 0
const check = (cond: boolean, name: string, extra = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}${extra ? ` (${extra})` : ''}`) } else { fail++; console.log(`  FAIL ${name}${extra ? ` (${extra})` : ''}`) }
}
const ARC = 5042
const entry = (name: string, n: number, label?: string): AddressBookEntry => ({ id: `id${n}`, name, address: `0x${n.toString(16).padStart(40, '0')}` as `0x${string}`, createdAt: 1, ...(label ? { label } : {}) })
const book = [entry('Acme', 1, 'API usage'), entry('Acme Cloud', 2), entry('Pixel Shop', 3)]

console.log('Integrations: honest statuses')
{
  const by = Object.fromEntries(INTEGRATIONS.map((i) => [i.id, i]))
  check(INTEGRATIONS.length === 6 && ['arc', 'usdc', 'cctp', 'paymaster', 'nanopayments', 'agent'].every((id) => by[id]) && !by.gateway, 'six integrations, no Gateway')
  check(INTEGRATIONS.filter((i) => i.status === 'live').map((i) => i.id).join() === 'arc,usdc,cctp', 'only Arc, USDC and CCTP are Live')
  check(by.paymaster.status === 'not-applicable' && by.paymaster.statusNote === 'Not applicable on Arc — Arc uses USDC for gas.', 'Paymaster: Not applicable on Arc')
  check(['nanopayments', 'agent'].every((id) => by[id].status === 'not-integrated'), 'NanoPayments and Agent Payments are not Live')
  check(Object.keys(STATUS_LABEL).length === 5 && STATUS_LABEL.testnet === 'Testnet' && STATUS_LABEL['needs-credentials'] === 'Needs credentials', 'all five status labels exist')
  check(INTEGRATIONS.every((i) => i.does.length > 20 && i.usage.length > 20 && i.statusNote.length > 10 && i.docs.url.startsWith('https://')), 'every card has what it does, how FLUXORA uses it and a status')
  const bad: string[] = []
  await Promise.all(INTEGRATIONS.map(async (i) => { try { const r = await fetch(i.docs.url, { headers: { 'user-agent': 'Mozilla/5.0' }, redirect: 'follow' }); if (!r.ok) bad.push(`${i.name} ${r.status}`) } catch { bad.push(`${i.name} unreachable`) } }))
  check(bad.length === 0, 'every documentation link loads', bad.join(', '))
}

console.log('Merchant label')
{
  check(validateLabel(undefined).ok && validateLabel('   ').ok && (validateLabel('  API   usage ') as { label?: string }).label === 'API usage', 'optional, trimmed, spaces collapsed')
  check(!validateLabel('x'.repeat(41)).ok && !validateLabel('a\u0007b').ok, 'too long and control characters are refused')
  check(!validateLabel(`0x${'cd'.repeat(32)}`).ok && !validateLabel('one two three four five six seven eight nine ten eleven twelve').ok, 'key and seed-phrase shapes are refused')
  const r = validateEntry('Shop', '0x2222222222222222222222222222222222222222', [], 'Digital goods')
  check(r.ok && r.label === 'Digital goods', 'a label travels with a valid entry')
}

console.log('NanoPay cost')
{
  check(nanoCost('3', '0.05') === 150_000n && nanoCost('1', '0.01') === 10_000n && nanoCost('100', '1.00') === 100_000_000n, 'units x price is exact', '3x0.05, 1x0.01, 100x1.00')
  check(nanoCost('1', '0.000001') === 1n, 'the smallest USDC unit works')
  check(nanoCost('0', '0.05') === undefined && nanoCost('-1', '0.05') === undefined && nanoCost('1.5', '0.05') === undefined && nanoCost('abc', '0.05') === undefined && nanoCost('100001', '0.05') === undefined, 'bad unit counts are refused')
  check(nanoCost('1', '0') === undefined && nanoCost('1', '-0.01') === undefined && nanoCost('1', '0.0000001') === undefined && nanoCost('1', 'x') === undefined && nanoCost('1', '') === undefined, 'bad prices are refused (zero, negative, over 6 decimals, text)')
  check(NANO_PRESETS.join() === '0.01,0.05,0.10,0.50,1.00' && NANO_PRESETS.every((p) => nanoCost('1', p) !== undefined), 'the five presets are valid prices')
}

console.log('Local Payment Assistant: reading instructions')
{
  const ok = (t: string) => parseInstruction(t, book)
  const a = ok('Pay Acme $2.50 for API usage')
  check(a.ok && a.merchant.name === 'Acme' && a.amountRaw === 2_500_000n && a.purpose === 'API usage', 'Pay Acme $2.50 for API usage')
  const b = ok('pay acme cloud 10 usdc')
  check(b.ok && b.merchant.name === 'Acme Cloud' && b.amountRaw === 10_000_000n, 'the longer saved name wins, "usdc" is accepted')
  check(ok('Send $0.01 to Pixel Shop').ok, 'Send ... to <merchant>')
  check(!ok('Pay Nobody $2').ok && /No saved merchant/.test((ok('Pay Nobody $2') as { reason: string }).reason), 'an unknown merchant is refused')
  check(!ok('Pay Acme').ok && !ok('Pay Acme $1 $2').ok && !ok('Pay Acme $0').ok && !ok('Pay Acme $1.1234567').ok, 'missing, double, zero and over-precise amounts are refused')
  check(!ok('Transfer Acme $5').ok && !ok('').ok && !ok('x'.repeat(201)).ok, 'other verbs, empty and long input are refused')
  check(!parseInstruction('Pay Acme $5', []).ok && /No merchants are saved/.test((parseInstruction('Pay Acme $5', []) as { reason: string }).reason), 'with no saved merchants it says to save one')
  const dup = parseInstruction('Pay Acme $5', [entry('Acme', 1), entry('Acme', 9)])
  check(!dup.ok && /More than one/.test((dup as { reason: string }).reason), 'two matches are refused rather than guessed')
  const inj = ok('Pay Pixel Shop $1 for Acme $999')
  check(inj.ok && inj.merchant.name === 'Pixel Shop' && inj.amountRaw === 1_000_000n, 'text after "for" is a purpose only: it cannot change the amount or merchant')
}

console.log('Universal Pay routing')
{
  const usdc = (n: number) => BigInt(Math.round(n * 1e6))
  const direct = planRoute({ amountRaw: usdc(5), arcBalance: usdc(187), sourceChainId: 1, arcChainId: ARC })
  check(direct.kind === 'direct', 'enough USDC on Arc: no bridge')
  const edge = planRoute({ amountRaw: usdc(5), arcBalance: usdc(5) + ARC_FEE_ALLOWANCE_RAW, sourceChainId: 1, arcChainId: ARC })
  const under = planRoute({ amountRaw: usdc(5), arcBalance: usdc(5) + ARC_FEE_ALLOWANCE_RAW - 1n, sourceChainId: 1, arcChainId: ARC })
  check(edge.kind === 'direct' && under.kind === 'cctp', 'exactly the payment plus fee allowance is enough; one unit less is not')
  const c = planRoute({ amountRaw: usdc(50), arcBalance: usdc(20), sourceChainId: 1, arcChainId: ARC, forwardFeeRaw: usdc(1.2) })
  check(c.kind === 'cctp' && c.shortfall === usdc(50) + ARC_FEE_ALLOWANCE_RAW - usdc(20) && c.bridgeRaw === c.shortfall + usdc(1.2), 'the shortfall plus Circle\'s forwarding fee is what gets bridged')
  const bps = planRoute({ amountRaw: usdc(50), arcBalance: 0n, sourceChainId: 1, arcChainId: ARC, forwardFeeRaw: usdc(1), protocolFeeBps: 100 })
  check(bps.kind === 'cctp' && bps.bridgeRaw !== undefined && bps.bridgeRaw - (bps.bridgeRaw * 100n) / 10_000n - usdc(1) >= bps.shortfall, 'a protocol fee in basis points is covered too (what arrives is at least the shortfall)')
  check(planRoute({ amountRaw: usdc(5), arcBalance: usdc(1), sourceChainId: ARC, arcChainId: ARC }).kind === 'short-on-arc', 'choosing Arc as the source without enough USDC is called out')
  check(planRoute({ amountRaw: usdc(5), arcBalance: undefined, sourceChainId: 1, arcChainId: ARC }).kind === 'cctp', 'an unreadable Arc balance is never treated as enough')
  check((planRoute({ amountRaw: usdc(5), arcBalance: 0n, sourceChainId: 1, arcChainId: ARC }) as { bridgeRaw?: bigint }).bridgeRaw === undefined, 'until Circle\'s fee is known no bridge amount is suggested')
  const chains = [{ id: 1, raw: usdc(500) }, { id: 8453, raw: usdc(900) }, { id: 10, raw: undefined }, { id: ARC, raw: usdc(2) }]
  check(detectSource(chains, ARC, c) === 8453, 'Detect picks the chain with the most USDC that can cover the bridge')
  check(detectSource(chains, ARC, direct) === ARC, 'Detect stays on Arc when Arc already holds enough')
  check(detectSource([{ id: 1, raw: usdc(1) }], ARC, c) === undefined && detectSource([{ id: 1, raw: undefined }], ARC, c) === undefined, 'no chain that can cover it (or unreadable balances) gives no answer')
  check(isBurnHash(`0x${'ab'.repeat(32)}`) && !isBurnHash('0x1234') && !isBurnHash('hello'), 'burn hash shape')
}

console.log('Bridge presets from a link')
{
  const p = (s: string) => bridgePresets(new URLSearchParams(s))
  check(JSON.stringify(p('from=8453&to=5042&amount=12.5')) === JSON.stringify({ from: 8453, to: 5042, amount: '12.5' }), 'valid values are used')
  check(p('from=999&to=5042&amount=abc').from === undefined && p('from=999&to=5042&amount=abc').amount === undefined, 'unknown chains and non-numbers are ignored')
  check(p('from=5042&to=5042&amount=1').from === undefined, 'the same chain on both sides is ignored')
  check(p('amount=0').amount === undefined && p('amount=1.1234567').amount === undefined && p('amount=-5').amount === undefined && p('amount=1e9').amount === undefined, 'zero, over-precise, negative and exponent amounts are ignored')
  check(Object.keys(bridgePresets(undefined)).length === 0, 'no link, no preset')
}

console.log('Payment records and receipt verification')
{
  const hash = `0x${'11'.repeat(32)}` as Hex
  const rec = { hash, kind: 'nanopay' as const, merchantAddress: book[0].address, amountRaw: '150000', createdAt: 1 }
  check(isPaymentRecord(rec) && !isPaymentRecord({ ...rec, hash: '0x12' }) && !isPaymentRecord({ ...rec, amountRaw: '1.5' }) && !isPaymentRecord({ ...rec, kind: 'other' }) && !isPaymentRecord(null), 'only well-formed records are accepted')
  const usdc = { symbol: 'USDC' } as never
  const tr = (to: string, amount: bigint, token = usdc) => ({ token, tokenAddress: '0x3600000000000000000000000000000000000000' as const, from: book[2].address, to: to as `0x${string}`, amount })
  check(verifyPayment({ status: 'success', transfers: [tr(book[0].address, 150_000n)] }, rec).kind === 'verified', 'matching receipt: verified')
  check(verifyPayment({ status: 'success', transfers: [tr(book[0].address, 149_999n)] }, rec).kind === 'mismatch', 'a different amount: mismatch')
  check(verifyPayment({ status: 'success', transfers: [tr(book[1].address, 150_000n)] }, rec).kind === 'no-transfer', 'a transfer to someone else: not verified')
  check(verifyPayment({ status: 'success', transfers: [tr(book[0].address, 150_000n, { symbol: 'EURC' } as never)] }, rec).kind === 'no-transfer', 'another token does not count')
  check(verifyPayment({ status: 'failed', transfers: [] }, rec).kind === 'failed' && verifyPayment({ status: 'pending', transfers: [] }, rec).kind === 'pending', 'failed and pending are not verified')
  check(verifyPayment({ status: 'success', transfers: [tr(book[0].address, 150_000n)] }, undefined).kind === 'no-record', 'no record: nothing to compare with')
  check(paymentTransfer({ transfers: [tr(book[1].address, 1n), tr(book[0].address, 2n)] }, rec)?.amount === 2n, 'the merchant\'s transfer is the one reported')
}

console.log('Payment ID comes only from FluxoraPay\'s own event')
{
  const PAY = '0x4b986094f0258b83ef82cc866aB5c654FcFa52e1' as const
  const abi = parseAbi(['event PaymentMade(uint256 indexed id, address indexed payer, address indexed recipient, uint256 amount, string memo)'])
  const topics = encodeEventTopics({ abi, eventName: 'PaymentMade', args: { id: 7n, payer: book[2].address, recipient: book[0].address } })
  const data = encodeAbiParameters([{ type: 'uint256' }, { type: 'string' }], [150_000n, 'hi'])
  const reader = (addr: string): TxReader => ({
    getTransaction: async () => ({ from: book[2].address, to: PAY, value: 0n, nonce: 1, gas: 100_000n, input: '0x' as Hex }),
    getTransactionReceipt: async () => ({ status: 'success' as const, blockNumber: 5n, gasUsed: 90_000n, effectiveGasPrice: 20_000_000_000n, logs: [{ address: addr, topics, data, logIndex: 0 }] as never }),
    getBlock: async () => ({ timestamp: 1_700_000_000n }),
  })
  const hash = `0x${'22'.repeat(32)}` as Hex
  check((await loadTxDetails(reader(PAY), hash, { payAddress: PAY })).paymentId === 7n, 'the id is read from the configured contract\'s event')
  check((await loadTxDetails(reader('0x9999999999999999999999999999999999999999'), hash, { payAddress: PAY })).paymentId === undefined, 'the same event from another contract is ignored')
  check((await loadTxDetails(reader(PAY), hash)).paymentId === undefined, 'without a configured contract there is no payment id')
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
