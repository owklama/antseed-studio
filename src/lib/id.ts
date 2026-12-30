/**
 * A new id, unique for all practical purposes: `asset_3f9c…`. Twenty
 * characters of a random UUID where the browser has one, else of the clock and
 * `Math.random`.
 */
export function newId(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`
  return `${prefix}_${random.replaceAll('-', '').slice(0, 20)}`
}
