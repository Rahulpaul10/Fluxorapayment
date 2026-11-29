import { Amount } from '@/onchain-money'

/** The small amounts people actually pay per use. Each one is a price per unit; the total is units x price. */
export const NANO_PRESETS = ['0.01', '0.05', '0.10', '0.50', '1.00'] as const
export const MAX_UNITS = 100_000

/** units x price, in USDC raw (6 decimals), or undefined when either input is not a clean number. */
export function nanoCost(unitsInput: string, priceInput: string): bigint | undefined {
  if (!/^\d{1,6}$/.test(unitsInput.trim())) return undefined
  const units = BigInt(unitsInput.trim())
  if (units < 1n || units > BigInt(MAX_UNITS)) return undefined
  try {
    const price = Amount.parse(priceInput.trim(), 6)
    if (!price.isPositive()) return undefined
    return price.raw * units
  } catch {
    return undefined
  }
}
