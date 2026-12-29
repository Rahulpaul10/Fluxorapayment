/**
 * Decoding and checking of CCTP V2 messages, offline. Layout from Circle's technical guide ("Message header" and
 * "Message body", BurnMessageV2). Before a mint is submitted the app decodes the message Circle returned and checks it
 * against the burn the user actually confirmed, so a wrong or altered message is never minted.
 */

const HEX = /^0x([0-9a-fA-F]{2})*$/
const ZERO32 = `0x${'00'.repeat(32)}`

export interface BurnMessage {
  version: number
  sourceDomain: number
  destinationDomain: number
  nonce: string
  sender: string
  recipient: string
  destinationCaller: string
  minFinalityThreshold: number
  finalityThresholdExecuted: number
  body: {
    version: number
    burnToken: string
    mintRecipient: string
    amount: bigint
    messageSender: string
    maxFee: bigint
    feeExecuted: bigint
    expirationBlock: bigint
    hookData: string
  }
}

const HEADER_BYTES = 148
const BODY_FIXED_BYTES = 228

export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)

/** A 20-byte EVM address or a 32-byte Sui address as a lowercase bytes32 (left-padded with zeros). */
export function toBytes32(address: string): string {
  const raw = address.replace(/^0x/i, '').toLowerCase()
  if (!/^[0-9a-f]+$/.test(raw) || (raw.length !== 40 && raw.length !== 64)) throw new Error('Not an EVM or Sui address')
  return `0x${raw.padStart(64, '0')}`
}

/** The message nonce (bytes32, big-endian) as the u256 Sui uses for its used-nonce table. */
export const nonceToU256 = (nonceHex: string): bigint => {
  if (!isHex(nonceHex) || nonceHex.length !== 66) throw new Error('A CCTP nonce is 32 bytes')
  return BigInt(nonceHex)
}

/** Decodes a CCTP V2 burn message. Throws on anything malformed. */
export function decodeBurnMessage(hex: string): BurnMessage {
  if (!isHex(hex)) throw new Error('The message is not hex')
  const bytes = (hex.length - 2) / 2
  if (bytes < HEADER_BYTES + BODY_FIXED_BYTES) throw new Error('The message is too short to be a CCTP burn message')
  const at = (offset: number, len: number) => `0x${hex.slice(2 + offset * 2, 2 + (offset + len) * 2)}`
  const u32 = (offset: number) => Number(BigInt(at(offset, 4)))
  const u256 = (offset: number) => BigInt(at(offset, 32))
  const b = HEADER_BYTES
  return {
    version: u32(0),
    sourceDomain: u32(4),
    destinationDomain: u32(8),
    nonce: at(12, 32),
    sender: at(44, 32),
    recipient: at(76, 32),
    destinationCaller: at(108, 32),
    minFinalityThreshold: u32(140),
    finalityThresholdExecuted: u32(144),
    body: {
      version: u32(b),
      burnToken: at(b + 4, 32),
      mintRecipient: at(b + 36, 32),
      amount: u256(b + 68),
      messageSender: at(b + 100, 32),
      maxFee: u256(b + 132),
      feeExecuted: u256(b + 164),
      expirationBlock: u256(b + 196),
      hookData: bytes > b + BODY_FIXED_BYTES ? at(b + BODY_FIXED_BYTES, bytes - b - BODY_FIXED_BYTES) : '0x',
    },
  }
}

export interface ExpectedBurn {
  sourceDomain: number
  destinationDomain: number
  /** bytes32 of the mint recipient the user confirmed */
  mintRecipient: string
  amount: bigint
  /** bytes32 of the burned token on the source chain */
  burnToken: string
  /** bytes32 of the wallet that signed the burn */
  messageSender: string
  /** bytes32 of the source-chain TokenMessenger that must have sent the message, when it is known from Circle's docs */
  sender?: string
  /** bytes32 of the destination-chain TokenMessenger that must handle it, when it is known from Circle's docs */
  recipient?: string
}

/** Everything that is wrong with a message compared to the confirmed burn. An empty list means it matches. */
export function checkBurnMessage(m: BurnMessage, e: ExpectedBurn): string[] {
  const p: string[] = []
  if (m.version !== 1 || m.body.version !== 1) p.push('unexpected message version')
  if (m.sourceDomain !== e.sourceDomain) p.push(`source domain ${m.sourceDomain} is not ${e.sourceDomain}`)
  if (m.destinationDomain !== e.destinationDomain) p.push(`destination domain ${m.destinationDomain} is not ${e.destinationDomain}`)
  if (m.body.mintRecipient.toLowerCase() !== e.mintRecipient.toLowerCase()) p.push('the mint recipient is not the confirmed recipient')
  if (m.body.amount !== e.amount) p.push('the burned amount is not the confirmed amount')
  if (m.body.burnToken.toLowerCase() !== e.burnToken.toLowerCase()) p.push('the burned token is not USDC')
  if (m.body.messageSender.toLowerCase() !== e.messageSender.toLowerCase()) p.push('the burn was not made by the confirmed wallet')
  if (m.destinationCaller.toLowerCase() !== ZERO32) p.push('the message restricts who may submit it')
  if (m.body.maxFee !== 0n || m.body.feeExecuted !== 0n) p.push('the message charges a fee, but a Standard Transfer is free')
  if (m.finalityThresholdExecuted < 2000) p.push('the message is not a Standard Transfer')
  if (m.body.hookData !== '0x') p.push('the burn carries hook data, which this bridge never sends')
  if (/^0x0+$/.test(m.nonce)) p.push('the message has no nonce yet')
  if (e.sender && m.sender.toLowerCase() !== e.sender.toLowerCase()) p.push('the message was not sent by the Circle TokenMessenger of the source network')
  if (e.recipient && m.recipient.toLowerCase() !== e.recipient.toLowerCase()) p.push('the message is not addressed to the Circle TokenMessenger of the destination network')
  return p
}
