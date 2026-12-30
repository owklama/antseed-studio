/** Words for sizes and times that more than one part of the app shows. Pure. */

const UNITS = ['KB', 'MB', 'GB', 'TB'] as const

/** 293017 → "293 KB", 3150000 → "3.15 MB", 1200000000 → "1.2 GB". Decimal units, as file managers show them on a Mac. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1000) return '1 KB'
  let value = bytes / 1000
  let unit = 0
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000
    unit += 1
  }
  // Three significant digits at most (3.15 MB, 31.5 MB, 315 MB), without zeros that say nothing (1.2 GB, 48 GB).
  const digits = value >= 100 || unit === 0 ? 0 : value >= 10 ? 1 : 2
  // Rounding can reach the next unit's thousand ("1000 KB"); that reads fine and is left alone.
  const text = value.toFixed(digits)
  return `${text.includes('.') ? text.replace(/\.?0+$/, '') : text} ${UNITS[unit]}`
}

/** "1.2 MB": megabytes of a million bytes, to one decimal. For a download as it grows and for limits, where a steady shape reads better than three digits. */
export function megabytes(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}

/** Whole seconds as minutes and seconds: 7 → "0:07", 760 → "12:40". */
export function minutesSeconds(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
