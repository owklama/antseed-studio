/** USDC is whole base units (6 decimals) everywhere; these only format and parse. */
import { formatUsdc, parseUsdc } from '@antseed/web-sdk'

const UNIT = 1_000_000n

/** Dollars to the cent, rounded up so a shown price is never below the charge: 159250 → "$0.16". */
export function dollars(baseUnits: bigint): string {
  const cents = (baseUnits + 9_999n) / 10_000n
  return `$${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`
}

/** Dollars to the cent, rounded down, for a balance: what is shown is never more than what is there. 840750 → "$0.84". */
export function dollarsDown(baseUnits: bigint): string {
  const cents = baseUnits / 10_000n
  return `$${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`
}

/** The exact amount, for places where the cent is not enough: 159250 → "0.15925 USDC". */
export function exact(baseUnits: bigint): string {
  return `${formatUsdc(baseUnits)} USDC`
}

/** "$0.16" for a price (rounded up to the cent) with the exact amount beside it: "$0.16 (0.15925 USDC)". */
export function priceWithExact(baseUnits: bigint): string {
  return `${dollars(baseUnits)} (${exact(baseUnits)})`
}

/** An exact amount as it is typed into a field: "1.00", "0.84075". Never rounded. */
export function amountText(baseUnits: bigint): string {
  const whole = baseUnits / UNIT
  const fraction = (baseUnits % UNIT).toString().padStart(6, '0').replace(/0+$/, '').padEnd(2, '0')
  return `${whole}.${fraction}`
}

/** A typed amount such as "1", "1.5" or "0.25" as base units, or null when it is not a positive amount. */
export function parseAmount(text: string): bigint | null {
  const trimmed = text.trim()
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(trimmed)) return null
  const value = parseUsdc(trimmed)
  return value > 0n ? value : null
}

export { UNIT as USDC_UNIT }

/** A seller's amount in USDC base units, when it is the plain string of digits the protocol sends; anything else is null. */
export function baseUnitsOrNull(value: unknown): bigint | null {
  return typeof value === 'string' && /^\d{1,30}$/.test(value) ? BigInt(value) : null
}
