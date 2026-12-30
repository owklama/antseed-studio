/** 75.4 -> "01:15". For the transport readout and layer labels. */
export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${pad(m)}:${pad(s)}`
}

/** 75.43 -> "01:15.4". For the playhead, where tenths matter. */
export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds)
  const tenths = Math.floor((safe * 10) % 10)
  return `${formatClock(safe)}.${tenths}`
}

/**
 * Prices as people read them: "$1.50", "$0.13". Amounts under a cent keep
 * enough digits to not show as zero: "$0.0441" stays "$0.044".
 */
export function formatUsd(amount: number): string {
  if (amount === 0) return '$0.00'
  if (Math.abs(amount) < 0.1) return `$${trimZeros(amount.toFixed(3))}`
  return `$${amount.toFixed(2)}`
}

/** 4 -> "4 seconds", 1 -> "1 second". */
export function formatSeconds(seconds: number): string {
  const whole = Math.round(seconds)
  return `${whole} ${whole === 1 ? 'second' : 'seconds'}`
}

function pad(n: number): string {
  return n.toString().padStart(2, '0')
}

function trimZeros(fixed: string): string {
  // Keep at least two decimals: "0.100" -> "0.10", "0.044" stays.
  return fixed.replace(/(\.\d{2}\d*?)0+$/, '$1')
}
