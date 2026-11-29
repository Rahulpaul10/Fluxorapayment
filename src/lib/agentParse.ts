import type { AddressBookEntry } from '@/lib/addressBook'

/**
 * The Local Payment Assistant's reader. It is a fixed set of rules, not an AI model: it looks for ONE amount of USDC and for
 * ONE saved merchant (an address you saved) in the sentence you typed. It cannot invent a merchant, guess an address
 * or change an amount, and it never sends anything: it only prepares what you can then approve.
 */
export type Instruction =
  | { ok: true; merchant: AddressBookEntry; amountRaw: bigint; amountText: string; purpose?: string }
  | { ok: false; reason: string }

const AMOUNT = /(?:^|[\s(])\$?\s*(\d+(?:\.\d+)?)(?=\s*(?:usdc|usd|dollars?)?(?:[\s.,;)]|$))/gi

export function parseInstruction(text: string, book: readonly AddressBookEntry[]): Instruction {
  const input = text.trim().replace(/\s+/g, ' ')
  if (!input) return { ok: false, reason: 'Type an instruction, for example: Pay Acme $2.50 for API usage.' }
  if (input.length > 200) return { ok: false, reason: 'Keep the instruction under 200 characters.' }
  if (!/\b(pay|send)\b/i.test(input)) return { ok: false, reason: 'The assistant only handles payments: start with "Pay" or "Send".' }

  // the purpose is whatever follows " for ", and is never read for amounts or merchants
  const forAt = input.search(/\sfor\s/i)
  const head = forAt >= 0 ? input.slice(0, forAt) : input
  const purpose = forAt >= 0 ? input.slice(forAt).replace(/^\s+for\s+/i, '').trim().slice(0, 80) || undefined : undefined

  const amounts = [...head.matchAll(AMOUNT)].map((m) => m[1])
  if (amounts.length === 0) return { ok: false, reason: 'No amount found. Say how much, for example $2.50.' }
  if (amounts.length > 1) return { ok: false, reason: 'More than one amount was found. Give exactly one.' }
  const [whole, frac = ''] = amounts[0].split('.')
  if (frac.length > 6) return { ok: false, reason: 'USDC has 6 decimal places: use at most 6 after the point.' }
  const amountRaw = BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, '0') || '0')
  if (amountRaw <= 0n) return { ok: false, reason: 'The amount must be more than zero.' }
  if (whole.length > 9) return { ok: false, reason: 'That amount is too large.' }

  const lower = ` ${head.toLowerCase().replace(/[^a-z0-9.\s-]/g, ' ').replace(/\s+/g, ' ')} `
  const hits = book.filter((e) => lower.includes(` ${e.name.toLowerCase().replace(/[^a-z0-9.\s-]/g, ' ').replace(/\s+/g, ' ').trim()} `))
  // a longer name that contains a shorter one wins ("Acme Cloud" over "Acme")
  const best = hits.filter((h) => !hits.some((o) => o.id !== h.id && o.name.length > h.name.length && o.name.toLowerCase().includes(h.name.toLowerCase())))
  if (best.length === 0) return { ok: false, reason: book.length === 0 ? 'No merchants are saved yet. Save one in Settings first: the assistant only pays addresses you saved.' : 'No saved merchant matches. The assistant only pays merchants in your address book.' }
  if (best.length > 1) return { ok: false, reason: `More than one saved merchant matches (${best.map((b) => b.name).join(', ')}). Use one name.` }
  return { ok: true, merchant: best[0], amountRaw, amountText: amounts[0], purpose }
}
