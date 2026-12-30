import { dollars, exact } from '../network/usdc.ts'

export { formatBytes } from '../lib/format.ts'

/** 5.2 → "0:05", 75 → "1:15", 3723 → "1:02:03". */
export function formatLength(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  const h = Math.floor(whole / 3600)
  const m = Math.floor((whole % 3600) / 60)
  const s = whole % 60
  const two = (n: number) => n.toString().padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

function baseUnits(priceUsdc: string | null): bigint | null {
  if (priceUsdc === null || !/^\d+$/.test(priceUsdc)) return null
  return BigInt(priceUsdc)
}

/**
 * A price for a tile, to the cent and rounded up so it is never shown below
 * what was charged: "159250" → "$0.16". Free things say "Free". Null when
 * there is no price to show.
 */
export function formatPrice(priceUsdc: string | null): string | null {
  const units = baseUnits(priceUsdc)
  if (units === null) return null
  if (units === 0n) return 'Free'
  return dollars(units)
}

/** The exact amount, for the detail panel: "159250" → "0.15925 USDC". */
export function formatExactPrice(priceUsdc: string | null): string | null {
  const units = baseUnits(priceUsdc)
  if (units === null) return null
  if (units === 0n) return 'Free'
  return exact(units)
}

/** "1920 × 1080", or null when the browser could not read the size. */
export function formatDimensions(width: number, height: number): string | null {
  return width > 0 && height > 0 ? `${width} × ${height}` : null
}

const ORIGIN_LABELS = { uploaded: 'Uploaded', generated: 'Generated', edited: 'Edited' } as const

export function originLabel(origin: keyof typeof ORIGIN_LABELS): string {
  return ORIGIN_LABELS[origin]
}

/** "3 files", "1 file". */
export function countLabel(count: number, noun = 'file'): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}
