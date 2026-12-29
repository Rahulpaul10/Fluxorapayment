import { getAddress, isAddress, zeroAddress } from 'viem'
import { SUI_PROTOCOL_ADDRESSES } from '@/config/sui'
import { ARC_TOKEN_MESSENGER, MESSAGE_TRANSMITTER_V2 } from '@/lib/cctpHistory'
import { USDC } from '@/lib/tokens'

/** Recipient checks for the Arc <-> Sui route. A refused address is never sent anything. */
export type AddressCheck = { ok: true; address: string } | { ok: false; error: string }

const SUI_ADDRESS = /^0x[0-9a-fA-F]{64}$/
const ARC_PROTOCOL = new Set([USDC.address, ARC_TOKEN_MESSENGER, MESSAGE_TRANSMITTER_V2].map((a) => a.toLowerCase()))

/** A Sui address is exactly 0x followed by 64 hex digits (a shortened form is refused, so a typo cannot slip through). */
export function checkSuiRecipient(input: string): AddressCheck {
  const v = input.trim()
  if (!v) return { ok: false, error: 'Enter a Sui address.' }
  if (/^0x[0-9a-fA-F]{40}$/.test(v)) return { ok: false, error: 'That looks like an Arc (EVM) address. Enter a Sui address: 0x followed by 64 hex characters.' }
  if (!SUI_ADDRESS.test(v)) return { ok: false, error: 'A Sui address is 0x followed by 64 hex characters.' }
  const lower = v.toLowerCase()
  if (/^0x0+$/.test(lower)) return { ok: false, error: 'The zero address cannot receive funds.' }
  if (SUI_PROTOCOL_ADDRESSES.some((a) => a.toLowerCase() === lower)) return { ok: false, error: 'That is a Circle CCTP contract address, not a wallet. Funds sent there would be lost.' }
  return { ok: true, address: lower }
}

/** The recipient check for a route: the destination is Sui for 'arc-to-sui' and Arc for 'sui-to-arc'. */
export const checkRecipientFor = (direction: 'arc-to-sui' | 'sui-to-arc', recipient: string): AddressCheck => (direction === 'arc-to-sui' ? checkSuiRecipient(recipient) : checkArcRecipient(recipient))

/** An Arc address must be a valid EVM address (mixed-case checksums are enforced). */
export function checkArcRecipient(input: string): AddressCheck {
  const v = input.trim()
  if (!v) return { ok: false, error: 'Enter an Arc address.' }
  if (SUI_ADDRESS.test(v)) return { ok: false, error: 'That looks like a Sui address. Enter an Arc (EVM) address: 0x followed by 40 hex characters.' }
  if (!isAddress(v)) return { ok: false, error: 'Enter a valid Arc address (0x followed by 40 hex characters; a mixed-case address must have a correct checksum).' }
  if (v.toLowerCase() === zeroAddress) return { ok: false, error: 'The zero address cannot receive funds.' }
  if (ARC_PROTOCOL.has(v.toLowerCase())) return { ok: false, error: 'That is a token or CCTP contract address, not a wallet. Funds sent there would be lost.' }
  return { ok: true, address: getAddress(v) }
}
