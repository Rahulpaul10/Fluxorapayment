import { Transaction } from '@mysten/sui/transactions'
import { SUI_CCTP, SUI_DOMAIN, ARC_DOMAIN } from '@/config/sui'
import { toBytes32 } from '@/lib/cctpMessage'

/**
 * Sui side of Circle CCTP V2: the burn and mint programmable transactions, built exactly as in Circle's quickstart
 * "Transfer USDC between Sui and Arc" (call order, type arguments and argument order are asserted in scripts/test-sui-cctp.ts).
 * Nothing here signs or sends anything: the connected wallet signs what these return.
 */

/** Standard Transfer. The only mode Circle supports for Arc <-> Sui. */
export const STANDARD_FINALITY = 2000
export const MAX_FEE = 0n

export type RouteEnd = 'arc' | 'sui'
export interface SuiRoute {
  direction: 'arc-to-sui' | 'sui-to-arc'
  sourceDomain: number
  destinationDomain: number
  mode: 'STANDARD'
  minFinalityThreshold: number
}

/** The only routes this integration offers. Anything else is refused. */
export function suiRoute(from: RouteEnd, to: RouteEnd): SuiRoute | undefined {
  if (from === 'arc' && to === 'sui') return { direction: 'arc-to-sui', sourceDomain: ARC_DOMAIN, destinationDomain: SUI_DOMAIN, mode: 'STANDARD', minFinalityThreshold: STANDARD_FINALITY }
  if (from === 'sui' && to === 'arc') return { direction: 'sui-to-arc', sourceDomain: SUI_DOMAIN, destinationDomain: ARC_DOMAIN, mode: 'STANDARD', minFinalityThreshold: STANDARD_FINALITY }
  return undefined
}

const hexToBytes = (hex: string): number[] => {
  const h = hex.replace(/^0x/, '')
  if (h.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(h)) throw new Error('Invalid hex')
  const out: number[] = []
  for (let i = 0; i < h.length; i += 2) out.push(parseInt(h.slice(i, i + 2), 16))
  return out
}

/**
 * Burn USDC on Sui for an Arc recipient. `tx.coin` draws the USDC from the wallet's coin objects and its address balance.
 * The recipient is an EVM address left-padded to 32 bytes; destinationCaller is the zero address so anyone can submit the mint.
 */
export function buildSuiBurnTx(p: { sender: string; amount: bigint; arcRecipient: string }): Transaction {
  if (p.amount <= 0n) throw new Error('The amount must be greater than zero')
  if (!/^0x[0-9a-fA-F]{40}$/.test(p.arcRecipient) || /^0x0+$/.test(p.arcRecipient)) throw new Error('The Arc recipient must be a valid, non-zero EVM address')
  if (!/^0x[0-9a-fA-F]{64}$/.test(p.sender)) throw new Error('The Sui sender must be a full Sui address')
  const c = SUI_CCTP
  const tx = new Transaction()
  tx.setSender(p.sender)
  const coin = tx.coin({ balance: p.amount, type: c.usdcType })
  const [burnReceipt, returnedCoin] = tx.moveCall({
    target: `${c.packages.tokenMessengerMinterV2}::deposit_for_burn::deposit_for_burn`,
    typeArguments: [c.usdcType],
    arguments: [
      coin,
      tx.pure.u32(ARC_DOMAIN),
      tx.pure.address(toBytes32(p.arcRecipient)),
      tx.pure.address('0x0'),
      tx.pure.u256(MAX_FEE),
      tx.pure.u32(STANDARD_FINALITY),
      tx.pure.vector('u8', []),
      tx.object(c.states.tokenMessengerMinterV2),
    ],
  })
  const [completeBurnTicket] = tx.moveCall({
    target: `${c.packages.stablecoinHandler}::handler::burn`,
    arguments: [tx.object(c.states.stablecoinHandler), burnReceipt, returnedCoin, tx.object(c.denyListId), tx.object(c.states.usdcTreasury)],
  })
  tx.moveCall({
    target: `${c.packages.tokenMessengerMinterV2}::deposit_for_burn::complete_burn`,
    typeArguments: [c.usdcType, `${c.packages.stablecoinHandler}::handler::Auth`],
    arguments: [completeBurnTicket, tx.object(c.states.tokenMessengerMinterV2), tx.object(c.states.messageTransmitterV2)],
  })
  return tx
}

/** Mint on Sui from an Iris message and attestation. The minted USDC goes to the recipient named in the message. */
export function buildSuiMintTx(p: { sender: string; message: string; attestation: string }): Transaction {
  if (!/^0x[0-9a-fA-F]{64}$/.test(p.sender)) throw new Error('The Sui sender must be a full Sui address')
  const c = SUI_CCTP
  const tx = new Transaction()
  tx.setSender(p.sender)
  const [receipt] = tx.moveCall({
    target: `${c.packages.messageTransmitterV2}::receive_message::receive_message`,
    arguments: [tx.pure.vector('u8', hexToBytes(p.message)), tx.pure.vector('u8', hexToBytes(p.attestation)), tx.object(c.states.messageTransmitterV2)],
  })
  const [mintReceipt] = tx.moveCall({
    target: `${c.packages.tokenMessengerMinterV2}::handle_receive_message::prepare_mint`,
    typeArguments: [c.usdcType],
    arguments: [receipt, tx.object(c.states.tokenMessengerMinterV2), tx.object(c.clockId)],
  })
  const [completeMintTicket] = tx.moveCall({
    target: `${c.packages.stablecoinHandler}::handler::mint`,
    arguments: [tx.object(c.states.stablecoinHandler), mintReceipt, tx.object(c.states.tokenMessengerMinterV2), tx.object(c.states.usdcTreasury), tx.object(c.denyListId)],
  })
  tx.moveCall({
    target: `${c.packages.tokenMessengerMinterV2}::handle_receive_message::complete_mint`,
    typeArguments: [c.usdcType, `${c.packages.stablecoinHandler}::handler::Auth`],
    arguments: [completeMintTicket, tx.object(c.states.tokenMessengerMinterV2), tx.object(c.states.messageTransmitterV2)],
  })
  return tx
}
