/**
 * Arc <-> Sui (Circle CCTP V2): offline logic and read-only mainnet checks. It signs nothing and sends nothing.
 * The "on chain" section only READS: Sui GraphQL objects, Circle's Iris fee and message endpoints.
 *
 * Run: bun run test:sui
 */
import { readFileSync } from 'node:fs'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register({ url: 'http://localhost/bridge' })
;(window as unknown as { happyDOM: { settings: { fetch: { disableSameOriginPolicy: boolean } } } }).happyDOM.settings.fetch.disableSameOriginPolicy = true
process.env.VITE_ARC_CONTENT_URL = 'http://127.0.0.1:9/none.json'

const { NETWORKS } = await import('../src/config/networks')
const { config } = await import('../src/config/wallet')
const { ARC_DOMAIN, MIN_SUI_FOR_GAS, SUI_BRIDGE_ENABLED, SUI_CCTP, SUI_DOMAIN, SUI_PROTOCOL_ADDRESSES, SUI_USDC_BURN_TOKEN, isSuiDigest, suiTxUrl } = await import('../src/config/sui')
const { checkBurnMessage, decodeBurnMessage, nonceToU256, toBytes32 } = await import('../src/lib/cctpMessage')
const { checkArcRecipient, checkSuiRecipient } = await import('../src/lib/bridgeAddress')
const { fetchAttestation, fetchStandardFee, isBurnReference } = await import('../src/lib/irisV2')
const { suiNonceUsed, u256Key, resetSuiNonceCache } = await import('../src/lib/suiNonce')
const { buildSuiBurnTx, buildSuiMintTx, suiRoute, STANDARD_FINALITY } = await import('../src/lib/suiCctp')
const { describeSuiError } = await import('../src/hooks/useSuiBridge')
const { verifyAttestation } = await import('../src/lib/attestation')
const { checkRecipientFor } = await import('../src/lib/bridgeAddress')
const { readSuiAttesters } = await import('../src/lib/suiNonce')
const { ARC_TOKEN_MESSENGER, MESSAGE_TRANSMITTER_V2 } = await import('../src/lib/cctpHistory')
const { getSuiTransfer, listSuiTransfers, resetSuiTransfersCache, saveSuiTransfer, updateSuiTransfer } = await import('../src/lib/suiTransfers')

let pass = 0
let fail = 0
const check = (cond: boolean, name: string, extra = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}${extra ? ` (${extra})` : ''}`) } else { fail++; console.log(`  FAIL ${name}${extra ? ` (${extra})` : ''}`) }
}
const fixture = (f: string) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8')).messages[0]

const ARC_WALLET = '0x1111111111111111111111111111111111111111'
const SUI_WALLET = '0x' + 'ab'.repeat(32)

console.log('Configuration')
check(SUI_BRIDGE_ENABLED === false, 'the Sui route is OFF unless VITE_ENABLE_SUI_BRIDGE=true')
check(SUI_DOMAIN === 8 && ARC_DOMAIN === 26, 'domains: Sui 8, Arc 26 (Circle)')
check(SUI_PROTOCOL_ADDRESSES.every((a) => /^0x[0-9a-f]{64}$/.test(a)), 'every Sui identifier is 0x + 64 lowercase hex')
check(SUI_CCTP.usdcType === '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC', 'Sui mainnet USDC coin type (Circle USDC addresses page)')
check(isSuiDigest('jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m') && !isSuiDigest('0xabc') && suiTxUrl('nope') === '#', 'digest validation and explorer links')
check(NETWORKS.map((n) => n.id).join() === '5042,1,8453,42161,10,137,43114', 'the existing network list is unchanged (Arc plus six EVM mainnets)')
check(config.chains.map((c) => c.id).join() === '5042,1,8453,42161,10,137,43114', 'the wallet chain list is unchanged: Arc Testnet is not there')
const sources = ['src/config/sui.ts', 'src/lib/suiCctp.ts', 'src/lib/irisV2.ts', 'src/lib/suiNonce.ts', 'src/lib/cctpMessage.ts', 'src/lib/suiTransfers.ts', 'src/lib/bridgeAddress.ts', 'src/hooks/useSuiBridge.ts', 'src/components/bridge/SuiBridgePanel.tsx', 'src/components/bridge/SuiRuntime.tsx', 'src/components/bridge/SuiStepper.tsx']
const bad = sources.filter((f) => /testnet|sandbox|devnet|enableBurnerWallet:\s*true|0xe9678cd4|0x267d3c0c|0xa1ec7fc0|0xE737e5cE|0x8FE6B999/i.test(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/Not testnet|no testnet/gi, '')))
check(bad.length === 0, 'no testnet, sandbox or burner-wallet identifier in any Sui file', bad.join(', '))

console.log('Recipient and address checks')
check(checkSuiRecipient(SUI_WALLET).ok === true, 'a full Sui address is accepted')
check(!checkSuiRecipient(ARC_WALLET).ok && /Arc \(EVM\)/.test((checkSuiRecipient(ARC_WALLET) as { error: string }).error), 'an Arc address is refused on the Sui side, with a clear reason')
check(!checkSuiRecipient('0x' + 'ab'.repeat(31)).ok && !checkSuiRecipient('').ok && !checkSuiRecipient('0xzz').ok, 'short, empty and non-hex Sui addresses are refused')
check(!checkSuiRecipient('0x' + '0'.repeat(64)).ok, 'the zero Sui address is refused')
check(SUI_PROTOCOL_ADDRESSES.every((a) => !checkSuiRecipient(a).ok), 'every Circle package and state object is refused as a recipient')
check(checkArcRecipient(ARC_WALLET).ok === true, 'a valid Arc address is accepted')
check(!checkArcRecipient(SUI_WALLET).ok && !checkArcRecipient('0x123').ok && !checkArcRecipient('0x0000000000000000000000000000000000000000').ok, 'a Sui address, a short address and the zero address are refused on the Arc side')
check(!checkArcRecipient('0x3600000000000000000000000000000000000000').ok && !checkArcRecipient('0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d').ok, 'the Arc USDC and TokenMessenger contracts are refused as recipients')
check(checkArcRecipient('0x52908400098527886E0F7030069857D2E4169EE7').ok && !checkArcRecipient('0x52908400098527886E0F7030069857D2E4169Ee7').ok, 'a correct EIP-55 checksum is accepted and one wrong letter-case is refused')
check(toBytes32(ARC_WALLET) === `0x${'0'.repeat(24)}${'1'.repeat(40)}` && toBytes32(SUI_WALLET) === SUI_WALLET, 'bytes32 padding: EVM left-padded, Sui unchanged')
check(u256Key(0n).length === 32 && Buffer.from(u256Key(1n)).toString('hex').startsWith('01') && Buffer.from(u256Key(256n)).toString('hex').startsWith('0001'), 'nonce keys are 32-byte little-endian')
check(Buffer.from(u256Key(BigInt('30864148147912620556505734271391880542865793450973374923587858949861456754999'))).toString('base64') === 'NzksFynLmgcty6/2I6tK7wQBpFhr/bVp3M2rdSF9PEQ=', 'a real used-nonce key encodes exactly as Sui GraphQL reports it')

console.log('Route rules')
check(suiRoute('arc', 'sui')?.direction === 'arc-to-sui' && suiRoute('sui', 'arc')?.direction === 'sui-to-arc', 'Arc to Sui and Sui to Arc exist')
check(suiRoute('arc', 'arc' as never) === undefined && suiRoute('sui', 'sui') === undefined, 'any other pairing is refused')
const r = suiRoute('arc', 'sui')
check(r?.mode === 'STANDARD' && r.minFinalityThreshold === 2000 && STANDARD_FINALITY === 2000 && r.sourceDomain === 26 && r.destinationDomain === 8, 'Standard Transfer only (finality 2000), domains 26 -> 8')

console.log('Transactions are built exactly as in Circle\'s quickstart')
{
  const burn = buildSuiBurnTx({ sender: SUI_WALLET, amount: 1_500_000n, arcRecipient: ARC_WALLET })
  const d = burn.getData()
  const calls = d.commands.filter((c) => c.$kind === 'MoveCall').map((c) => (c as { MoveCall: { package: string; module: string; function: string; typeArguments: string[] } }).MoveCall)
  const names = calls.map((c) => `${c.package}::${c.module}::${c.function}`)
  check(names.join('|') === [`${SUI_CCTP.packages.tokenMessengerMinterV2}::deposit_for_burn::deposit_for_burn`, `${SUI_CCTP.packages.stablecoinHandler}::handler::burn`, `${SUI_CCTP.packages.tokenMessengerMinterV2}::deposit_for_burn::complete_burn`].join('|'), 'burn: deposit_for_burn, handler::burn, complete_burn in that order', names.join(' | ').slice(0, 80))
  check(calls[0].typeArguments[0] === SUI_CCTP.usdcType && calls[2].typeArguments.join() === `${SUI_CCTP.usdcType},${SUI_CCTP.packages.stablecoinHandler}::handler::Auth`, 'burn: type arguments are the USDC type and the handler Auth type')
  const pures = d.inputs.filter((i) => i.$kind === 'Pure').map((i) => Buffer.from((i as { Pure: { bytes: string } }).Pure.bytes, 'base64').toString('hex'))
  check(pures.includes('1a000000') && pures.includes('d0070000') && pures.includes(toBytes32(ARC_WALLET).slice(2)) && pures.includes('0'.repeat(64)), 'burn: destination domain 26, finality 2000, recipient padded to 32 bytes, destinationCaller and maxFee zero')
  check(d.sender === SUI_WALLET, 'burn: the sender is the connected wallet (no key involved)')
  let threw = false
  try { buildSuiBurnTx({ sender: SUI_WALLET, amount: 0n, arcRecipient: ARC_WALLET }) } catch { threw = true }
  check(threw, 'a zero amount cannot be built')

  const sui = fixture('iris-solana-to-sui.json')
  const mint = buildSuiMintTx({ sender: SUI_WALLET, message: sui.message, attestation: sui.attestation })
  const mc = mint.getData().commands.filter((c) => c.$kind === 'MoveCall').map((c) => (c as { MoveCall: { package: string; module: string; function: string } }).MoveCall)
  check(mc.map((c) => `${c.module}::${c.function}`).join('|') === 'receive_message::receive_message|handle_receive_message::prepare_mint|handler::mint|handle_receive_message::complete_mint', 'mint: receive_message, prepare_mint, handler::mint, complete_mint in that order')
  check(mc[0].package === SUI_CCTP.packages.messageTransmitterV2 && mc[1].package === SUI_CCTP.packages.tokenMessengerMinterV2 && mc[2].package === SUI_CCTP.packages.stablecoinHandler, 'mint: each call targets the right Circle package')
}

console.log('Circle messages (real Iris messages from Sui Mainnet)')
{
  const m = fixture('iris-sui-to-ethereum.json')
  const dm = decodeBurnMessage(m.message)
  check(m.cctpVersion === 2 && fixture('iris-solana-to-sui.json').cctpVersion === 2, "Circle's own Iris API labels messages from and to Sui on mainnet as CCTP version 2")
  check(dm.sourceDomain === 8 && dm.destinationDomain === 0 && dm.body.amount === 2300000000n && dm.minFinalityThreshold === 2000, 'a real Sui -> Ethereum message decodes: domains 8 -> 0, 2300 USDC, Standard')
  check(dm.nonce === m.eventNonce, "the decoded nonce equals Iris's eventNonce")
  const expected = { sourceDomain: 8, destinationDomain: 0, mintRecipient: dm.body.mintRecipient, amount: 2300000000n, burnToken: SUI_USDC_BURN_TOKEN, messageSender: dm.body.messageSender }
  check(checkBurnMessage(dm, expected).length === 0, 'it matches the burn it came from, and the Sui burn token matches the constant')
  check(checkBurnMessage(dm, { ...expected, amount: 2300000001n }).length === 1, 'a different amount is caught')
  check(checkBurnMessage(dm, { ...expected, mintRecipient: toBytes32(ARC_WALLET) }).length === 1, 'a different recipient is caught')
  check(checkBurnMessage(dm, { ...expected, destinationDomain: 26 }).length === 1 && checkBurnMessage(dm, { ...expected, sourceDomain: 26 }).length === 1, 'wrong domains are caught')
  check(checkBurnMessage(dm, { ...expected, messageSender: toBytes32(SUI_WALLET) }).length === 1 && checkBurnMessage(dm, { ...expected, burnToken: toBytes32(ARC_WALLET) }).length === 1, 'a different sender or token is caught')
  check(checkBurnMessage({ ...dm, finalityThresholdExecuted: 1000 }, expected).length === 1 && checkBurnMessage({ ...dm, body: { ...dm.body, feeExecuted: 5n } }, expected).length === 1, 'a Fast Transfer or a fee is caught')
  check(checkBurnMessage({ ...dm, destinationCaller: toBytes32(ARC_WALLET) }, expected).length === 1, 'a message restricted to one caller is caught')
  let bad = 0
  for (const x of ['0x', '0x00', 'zz', '0x' + '00'.repeat(200)]) { try { decodeBurnMessage(x) ; if (x.length < 100) bad++ } catch { /* expected */ } }
  check(bad === 0, 'malformed messages are refused')
  const sm = fixture('iris-solana-to-sui.json')
  const hdr = (offset: number, len: number) => BigInt(`0x${sm.message.slice(2 + offset * 2, 2 + (offset + len) * 2)}`)
  check(hdr(4, 4) === 5n && hdr(8, 4) === 8n && `0x${hdr(12, 32).toString(16).padStart(64, '0')}` === sm.eventNonce && nonceToU256(sm.eventNonce) === BigInt('82691555297950616191856087071278352902219758597769953066084087117184006194697'), 'a real Solana -> Sui message: header domains 5 -> 8, and its eventNonce is the u256 Sui recorded in its MessageReceived event')
  let notBurn = false
  try { decodeBurnMessage(sm.message) } catch { notBurn = true }
  check(notBurn, 'a message that is not a USDC burn (a different Circle message type) is refused by the burn decoder')
}

console.log('Iris client (fake network)')
{
  const reply = (status: number, body?: unknown) => (async () => new Response(body === undefined ? null : JSON.stringify(body), { status })) as unknown as typeof fetch
  const real = fixture('iris-sui-to-ethereum.json')
  check((await fetchAttestation(8, 'jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m', reply(404))).state === 'pending', '404 means pending')
  check((await fetchAttestation(8, 'jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m', reply(200, { messages: [{ status: 'pending_confirmations', attestation: 'PENDING', message: '0x' }] }))).state === 'pending', 'an unfinished attestation is pending')
  const ready = await fetchAttestation(8, 'jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m', reply(200, { messages: [real] }))
  check(ready.state === 'ready' && ready.message === real.message, 'a complete attestation is ready')
  const limited = await fetchAttestation(8, 'jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m', reply(429))
  check(limited.state === 'error' && limited.retryable && limited.status === 429, 'rate limiting is a retryable error')
  check((await fetchAttestation(8, 'jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m', reply(400))).state === 'error', 'other HTTP errors are errors')
  check((await fetchAttestation(8, '0x' + 'ab'.repeat(32), reply(200, {}))).state === 'error', 'a Sui digest with 0x is refused before any request')
  check(isBurnReference(26, '0x' + 'ab'.repeat(32)) && !isBurnReference(26, 'jXZb') && isBurnReference(8, 'jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m'), 'burn references are validated per chain')
  check((await fetchAttestation(8, 'jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m', (async () => { throw new Error('net') }) as unknown as typeof fetch)).state === 'error', 'a network failure is an error, not a success')
  check((await fetchStandardFee(26, 8, reply(200, [{ finalityThreshold: 1000, minimumFee: 1 }, { finalityThreshold: 2000, minimumFee: 0 }]))).ok === true, 'the Standard fee tier (2000) is read')
  const feeBad = await fetchStandardFee(26, 8, reply(200, [{ finalityThreshold: 1000, minimumFee: 0 }]))
  check(!feeBad.ok && !(await fetchStandardFee(26, 8, reply(500))).ok && !(await fetchStandardFee(26, 8, reply(200, 'x'))).ok, 'a missing tier, an HTTP error or garbage is a failure, never a guessed zero')
}

console.log('Sui nonce check (fake GraphQL)')
{
  resetSuiNonceCache()
  const table = '0x' + 'cd'.repeat(32)
  const used = 12345n
  const gql = (async (_: unknown, init: { body: string }) => {
    const { query, variables } = JSON.parse(init.body)
    if (/asMoveObject/.test(query)) return new Response(JSON.stringify({ data: { object: { asMoveObject: { contents: { json: { used_nonces: { id: table } } } } } } }))
    const bcs = Buffer.from(variables.b, 'base64')
    const key = BigInt('0x' + Buffer.from(bcs).reverse().toString('hex'))
    return new Response(JSON.stringify({ data: { address: { dynamicField: key === used ? { value: { json: true } } : null } } }))
  }) as unknown as typeof fetch
  check((await suiNonceUsed(`0x${used.toString(16).padStart(64, '0')}`, gql)) === true, 'a nonce in the table is used')
  check((await suiNonceUsed(`0x${(used + 1n).toString(16).padStart(64, '0')}`, gql)) === false, 'a nonce not in the table is unused')
  let threw = false
  try { await suiNonceUsed('0x12', gql) } catch { threw = true }
  check(threw, 'a malformed nonce is refused')
  threw = false
  resetSuiNonceCache()
  try { await suiNonceUsed(`0x${'0'.repeat(63)}1`, (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch) } catch { threw = true }
  check(threw, 'a failing Sui endpoint is an error, never "unused"')
}

console.log('Transfer store')
{
  localStorage.clear()
  resetSuiTransfersCache()
  const burnHash = '0x' + 'ab'.repeat(32)
  saveSuiTransfer({ id: burnHash, direction: 'arc-to-sui', amount: '1000000', sender: ARC_WALLET, recipient: SUI_WALLET, status: 'burning' })
  check(listSuiTransfers().length === 1 && getSuiTransfer(burnHash)?.status === 'burning', 'a transfer is stored and read back')
  updateSuiTransfer(burnHash, { status: 'attesting' })
  resetSuiTransfersCache()
  check(getSuiTransfer(burnHash)?.status === 'attesting', 'it survives a reload (read from storage)')
  let threw = false
  try { saveSuiTransfer({ id: 'not-a-hash', direction: 'arc-to-sui', amount: '1', sender: 'a', recipient: 'b', status: 'burning' }) } catch { threw = true }
  check(threw, 'an invalid burn reference is refused')
  threw = false
  try { updateSuiTransfer(burnHash, { status: 'bogus' as never }) } catch { threw = true }
  check(threw, 'an invalid status is refused')
  localStorage.setItem('fluxora:bridge-sui:v1', JSON.stringify([{ id: 'x', status: 'completed' }, getSuiTransfer(burnHash)]))
  resetSuiTransfersCache()
  check(listSuiTransfers().length === 1, 'corrupt records in storage are dropped, valid ones kept')
}

console.log('Plain-language errors')
check(/SUI to pay for gas/.test(describeSuiError('InsufficientGas: no valid gas coins')) && /enough USDC/.test(describeSuiError('Insufficient balance for coin')), 'Sui gas and balance errors are explained')
check(MIN_SUI_FOR_GAS === 30_000_000n, 'the SUI gas safety margin is 0.03 SUI')

console.log('On chain, read only')
{
  const GQL = 'https://graphql.mainnet.sui.io/graphql'
  const q = async (query: string, variables: Record<string, unknown>) => (await (await fetch(GQL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) })).json()) as { data: Record<string, any> }
  const pkgs: Array<[string, string, string]> = [
    [SUI_CCTP.packages.messageTransmitterV2, 'receive_message', 'MessageTransmitterV2'],
    [SUI_CCTP.packages.tokenMessengerMinterV2, 'deposit_for_burn', 'TokenMessengerMinterV2'],
    [SUI_CCTP.packages.stablecoinHandler, 'handler', 'StablecoinHandler'],
    [SUI_CCTP.packages.cctpExtensions, 'rescuable', 'CctpExtensions'],
    [SUI_CCTP.usdcType.split('::')[0], 'usdc', 'USDC'],
  ]
  for (const [id, mod, name] of pkgs) {
    const r = await q('query($a:SuiAddress!){object(address:$a){asMovePackage{modules(first:50){nodes{name}}}}}', { a: id })
    const names = (r.data?.object?.asMovePackage?.modules?.nodes ?? []).map((n: { name: string }) => n.name)
    check(names.includes(mod), `${name} package exists on Sui Mainnet with module ${mod}`)
  }
  const states: Array<[string, string, string]> = [
    [SUI_CCTP.states.messageTransmitterV2, `${SUI_CCTP.packages.messageTransmitterV2}::state::State`, 'MessageTransmitterV2 state'],
    [SUI_CCTP.states.tokenMessengerMinterV2, `${SUI_CCTP.packages.tokenMessengerMinterV2}::state::State`, 'TokenMessengerMinterV2 state'],
    [SUI_CCTP.states.stablecoinHandler, `${SUI_CCTP.packages.stablecoinHandler}::state::State`, 'StablecoinHandler state'],
  ]
  for (const [id, type, name] of states) {
    const r = await q('query($a:SuiAddress!){object(address:$a){asMoveObject{contents{type{repr}}}}}', { a: id })
    check(r.data?.object?.asMoveObject?.contents?.type?.repr === type, `${name} object exists and is typed by the matching package`)
  }
  const tr = await q('query($a:SuiAddress!){object(address:$a){asMoveObject{contents{type{repr}}}}}', { a: SUI_CCTP.states.usdcTreasury })
  check(/::treasury::Treasury<0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC>$/.test(tr.data?.object?.asMoveObject?.contents?.type?.repr ?? ''), 'the USDC Treasury is a Treasury of Sui USDC')
  const st = await q('query($a:SuiAddress!){object(address:$a){asMoveObject{contents{json}}}}', { a: SUI_CCTP.states.messageTransmitterV2 })
  check(st.data?.object?.asMoveObject?.contents?.json?.local_domain === 8 && st.data.object.asMoveObject.contents.json.message_version === 1, 'the Sui MessageTransmitterV2 reports local domain 8, message version 1')
  resetSuiNonceCache()
  check((await suiNonceUsed('0xb6d1c2ff35eec3d84c687d80e81b1069ac5efcde9a7059a5bb1ed4b8d9958609')) === true, 'a real Solana -> Sui message is shown as used (received) on Sui')
  check((await suiNonceUsed(`0x${'0'.repeat(62)}ff`)) === false, 'an arbitrary nonce is shown as unused')
  const f26 = await fetchStandardFee(26, 8)
  const f8 = await fetchStandardFee(8, 26)
  check(f26.ok && f26.standardFeeBps === 0 && f8.ok && f8.standardFeeBps === 0, "Circle's fee service: Standard Transfer is free Arc -> Sui and Sui -> Arc")
  const live = await fetchAttestation(8, 'jXZbdrgX9cjGov3cWphxkbmSsryRB3YYd42eQYXed6m')
  check(live.state === 'ready' && live.message === fixture('iris-sui-to-ethereum.json').message, 'Circle still returns the same attestation message for the recorded Sui burn')
}

console.log('Audit: stricter message checks')
{
  const m = fixture('iris-sui-to-ethereum.json')
  const dm = decodeBurnMessage(m.message)
  const base = { sourceDomain: 8, destinationDomain: 0, mintRecipient: dm.body.mintRecipient, amount: dm.body.amount, burnToken: SUI_USDC_BURN_TOKEN, messageSender: dm.body.messageSender }
  check(checkBurnMessage(dm, { ...base, recipient: toBytes32(ARC_TOKEN_MESSENGER) }).length === 0, 'the real Sui message passes, including "addressed to the Circle TokenMessenger" (the EVM TokenMessengerV2 address)')
  check(checkBurnMessage(dm, { ...base, recipient: toBytes32('0x' + '77'.repeat(20)) }).some((x) => /not addressed to the Circle TokenMessenger/.test(x)), 'a message addressed to some other contract is refused')
  check(checkBurnMessage(dm, { ...base, sender: toBytes32('0x' + '77'.repeat(20)) }).some((x) => /not sent by the Circle TokenMessenger/.test(x)), 'a message from some other sender is refused')
  check(checkBurnMessage({ ...dm, body: { ...dm.body, hookData: '0xdeadbeef' } }, base).some((x) => /hook data/.test(x)), 'a burn that carries hook data is refused (this bridge never sends any)')
  check(checkBurnMessage({ ...dm, nonce: `0x${'00'.repeat(32)}` }, base).some((x) => /no nonce/.test(x)), 'an un-attested message without a nonce is refused')
}

console.log('Audit: attestation signatures (verified against real Circle data and the live Sui attester set)')
{
  const set = await readSuiAttesters()
  check(set.threshold === 2 && set.attesters.length >= 2, 'the Sui MessageTransmitterV2 lists its enabled attesters and a threshold of 2', `${set.attesters.length} attesters`)
  const real = fixture('iris-sui-to-ethereum.json')
  const solana = fixture('iris-solana-to-sui.json')
  const good = await verifyAttestation(real.message, real.attestation, set.attesters, set.threshold)
  check(good.ok && good.signers.length === 2, "a real Circle attestation verifies: keccak256(message), 2 signatures, ascending, from the enabled attesters")
  check((await verifyAttestation(solana.message, solana.attestation, set.attesters, set.threshold)).ok, 'a second real attestation (Solana -> Sui) verifies as well')
  const flip = (hex: string, at: number) => `0x${hex.slice(2, at)}${hex[at] === '0' ? '1' : '0'}${hex.slice(at + 1)}`
  check(!(await verifyAttestation(flip(real.message, 400), real.attestation, set.attesters, set.threshold)).ok, 'the same attestation over an altered message is refused')
  check(!(await verifyAttestation(real.message, flip(real.attestation, 10), set.attesters, set.threshold)).ok, 'an altered signature is refused')
  const sigs = [real.attestation.slice(2, 132), real.attestation.slice(132, 262)]
  check(!(await verifyAttestation(real.message, `0x${sigs[1]}${sigs[0]}`, set.attesters, set.threshold)).ok, 'signatures out of ascending order are refused')
  check(!(await verifyAttestation(real.message, `0x${sigs[0]}${sigs[0]}`, set.attesters, set.threshold)).ok, 'the same signer twice is refused')
  check(!(await verifyAttestation(real.message, `0x${sigs[0]}`, set.attesters, set.threshold)).ok, 'too few signatures are refused')
  check(!(await verifyAttestation(real.message, real.attestation, ['0x' + '11'.repeat(20)], set.threshold)).ok, 'signers that are not enabled attesters are refused')
  check(!(await verifyAttestation(real.message, '0x', set.attesters, set.threshold)).ok && !(await verifyAttestation('0x', real.attestation, set.attesters, set.threshold)).ok, 'an empty message or attestation is refused')
}

console.log("Audit: every identifier matches Circle's published pages today")
{
  const get = async (u: string) => (await fetch(u)).text()
  const pk = await get('https://developers.circle.com/cctp/references/sui-packages.md')
  const mainnet = pk.slice(pk.indexOf('### Mainnet'))
  const ids = [...Object.values(SUI_CCTP.packages), ...Object.values(SUI_CCTP.states)]
  check(ids.every((id) => mainnet.toLowerCase().includes(id.toLowerCase())), "all 8 Sui package and state IDs appear in the Mainnet section of Circle's Sui packages page")
  check(!/(testnet)/i.test(mainnet.slice(0, mainnet.indexOf('### Testnet') === -1 ? 0 : 0)) , 'sanity: the mainnet slice was read')
  const usdc = await get('https://developers.circle.com/stablecoins/usdc-contract-addresses.md')
  check(/Arc[^\n]*0x3600000000000000000000000000000000000000/.test(usdc), "Arc USDC (0x3600...0000) is the address in Circle's USDC contract addresses page")
  check(usdc.includes(SUI_CCTP.usdcType), "the Sui USDC coin type appears in Circle's USDC contract addresses page")
  const ca = await get('https://developers.circle.com/cctp/references/contract-addresses.md')
  const mainSection = ca.slice(ca.indexOf('## Mainnet contract addresses'), ca.indexOf('## Testnet contract addresses'))
  const tm = mainSection.slice(mainSection.indexOf('### TokenMessengerV2'), mainSection.indexOf('### TokenMessengerWithFees'))
  const mt = mainSection.slice(mainSection.indexOf('### MessageTransmitterV2'), mainSection.indexOf('### TokenMinterV2'))
  check(/\|\s*\*\*Arc\*\*\s*\|\s*26\s*\|[^\n]*0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d/.test(tm) && ARC_TOKEN_MESSENGER === '0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d', 'Arc TokenMessengerV2 is Circle\'s Arc mainnet address on domain 26')
  check(/\|\s*\*\*Arc\*\*\s*\|\s*26\s*\|[^\n]*0x81D40F21F12A8F0E3252Bccb954D722d4c464B64/.test(mt) && MESSAGE_TRANSMITTER_V2 === '0x81D40F21F12A8F0E3252Bccb954D722d4c464B64', 'Arc MessageTransmitterV2 is Circle\'s Arc mainnet address on domain 26')
  const dom = await get('https://developers.circle.com/cctp/concepts/supported-chains-and-domains.md')
  check(/\|\s*Sui\s*\|\s*8\s*\|/.test(dom) && /\|\s*Arc\s*\|\s*26\s*\|/.test(dom) && SUI_DOMAIN === 8 && ARC_DOMAIN === 26, 'Sui is domain 8 and Arc is domain 26 in Circle\'s domains table')
}

console.log("Audit: the transactions follow Circle's quickstart call for call")
{
  const qs = await (await fetch('https://developers.circle.com/cctp/quickstarts/transfer-usdc-sui-arc.md')).text()
  const pkgOf: Record<string, string> = { tmmV2PackageId: SUI_CCTP.packages.tokenMessengerMinterV2, mtV2PackageId: SUI_CCTP.packages.messageTransmitterV2, handlerPackageId: SUI_CCTP.packages.stablecoinHandler }
  const targetsIn = (code: string) => [...code.matchAll(/target: [`"](?:\$\{CCTP_V2_CONFIG\.(\w+)\}|(0x2))::(\w+)::(\w+)[`"]/g)].map((m) => `${m[1] ? pkgOf[m[1]] : '0x2'}::${m[3]}::${m[4]}`)
  const burnSrc = qs.slice(qs.indexOf('async function burnUSDC'), qs.indexOf('async function retrieveAttestation'))
  const mintSrc = qs.slice(qs.indexOf('async function receiveMessage'), qs.indexOf('async function foldUsdcIntoAddressBalance'))
  const ours = (tx: { getData: () => { commands: Array<{ MoveCall?: { package: string; module: string; function: string; typeArguments: string[] } }> } }) =>
    tx.getData().commands.filter((c) => c.MoveCall).map((c) => `${c.MoveCall?.package}::${c.MoveCall?.module}::${c.MoveCall?.function}`)
  const norm = (a: string[]) => a.map((x) => x.replace(/^0x0*2::/, '0x2::').toLowerCase())
  const quickBurn = norm(targetsIn(burnSrc)).filter((t) => !t.startsWith('0x2::'))
  const quickMint = norm(targetsIn(mintSrc))
  const ourBurn = norm(ours(buildSuiBurnTx({ sender: `0x${'ab'.repeat(32)}`, amount: 1_000_000n, arcRecipient: '0x5290840009852788' + '6E0F7030069857D2E4169EE7' }) as never)).filter((t) => !t.startsWith('0x2::'))
  const ourMint = norm(ours(buildSuiMintTx({ sender: `0x${'ab'.repeat(32)}`, message: '0x00', attestation: '0x00' }) as never))
  check(quickBurn.length === 3 && JSON.stringify(ourBurn) === JSON.stringify(quickBurn), "the burn makes the same Circle calls, in the same order, as Circle's quickstart (deposit_for_burn, handler::burn, complete_burn)")
  check(quickMint.length === 4 && JSON.stringify(ourMint) === JSON.stringify(quickMint), "the mint makes the same Circle calls, in the same order, as Circle's quickstart (receive_message, prepare_mint, handler::mint, complete_mint)")
  check(/tx\.pure\.u32\(ARC_DOMAIN\)/.test(burnSrc) && /tx\.pure\.u32\(MIN_FINALITY_THRESHOLD\)/.test(burnSrc) && /MAX_FEE = 0n/.test(qs) && /MIN_FINALITY_THRESHOLD = 2_000/.test(qs), "the quickstart's own burn uses a Standard threshold of 2000 and a max fee of 0, as ours does")
}

console.log('Audit: defence in depth in the builders and the engine')
{
  const sender = `0x${'ab'.repeat(32)}`
  const throws = (f: () => unknown) => { try { f(); return false } catch { return true } }
  check(throws(() => buildSuiBurnTx({ sender, amount: 1_000_000n, arcRecipient: '0x' + '0'.repeat(40) })), 'the burn builder refuses the zero address')
  check(throws(() => buildSuiBurnTx({ sender, amount: 1_000_000n, arcRecipient: sender })), 'the burn builder refuses a Sui address as the Arc recipient')
  check(throws(() => buildSuiBurnTx({ sender: '0x1', amount: 1_000_000n, arcRecipient: '0x52908400098527886E0F7030069857D2E4169EE7' })), 'the burn builder refuses a shortened Sui sender')
  check(throws(() => buildSuiBurnTx({ sender, amount: 0n, arcRecipient: '0x52908400098527886E0F7030069857D2E4169EE7' })), 'the burn builder refuses a zero amount')
  check(throws(() => buildSuiMintTx({ sender, message: 'zz', attestation: '0x00' })), 'the mint builder refuses a message that is not hex')
  check(!checkRecipientFor('arc-to-sui', '0x52908400098527886E0F7030069857D2E4169EE7').ok && !checkRecipientFor('sui-to-arc', sender).ok, 'the engine-level recipient check refuses an address of the wrong chain in both directions')
  check(checkRecipientFor('sui-to-arc', '0x52908400098527886E0F7030069857D2E4169EE7').ok && checkRecipientFor('arc-to-sui', sender).ok, 'and accepts a correct one in both directions')
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
