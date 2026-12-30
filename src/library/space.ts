import type { Space } from './types.ts'

/** The part of `navigator.storage` the library uses. */
export interface StorageLike {
  estimate?: () => Promise<{ usage?: number; quota?: number }>
  persist?: () => Promise<boolean>
  persisted?: () => Promise<boolean>
}

/** Room kept free on top of a file's own size, for its record, its poster and the browser's bookkeeping. */
export const SPACE_MARGIN = 2_000_000

/** How much room the site has used and may use, or null when the browser will not say. */
export async function readSpace(storage: StorageLike | undefined): Promise<Space | null> {
  if (!storage?.estimate) return null
  try {
    const { usage, quota } = await storage.estimate()
    if (typeof usage !== 'number' || typeof quota !== 'number' || quota <= 0) return null
    return { used: usage, quota }
  } catch {
    return null
  }
}

/** Bytes still free. Never negative. */
export function freeSpace(space: Space): number {
  return Math.max(0, space.quota - space.used)
}

/** Whether a file of `bytes` can be written. Unknown space is treated as enough: the write itself will say if not. */
export function fits(bytes: number, space: Space | null): boolean {
  return space === null || bytes + SPACE_MARGIN <= freeSpace(space)
}

/** Share of the room used, 0 to 1. */
export function usedShare(space: Space): number {
  return Math.min(1, Math.max(0, space.used / space.quota))
}

/**
 * Asks the browser to keep the site's files even when the device runs low on
 * room. True when granted, false when refused, null when the browser has no
 * such promise to make.
 */
export async function keepFiles(storage: StorageLike | undefined): Promise<boolean | null> {
  if (!storage?.persist) return null
  try {
    return await storage.persist()
  } catch {
    return false
  }
}

/** Whether the browser has already promised to keep the files. Null when it cannot say. */
export async function filesKept(storage: StorageLike | undefined): Promise<boolean | null> {
  if (!storage?.persisted) return null
  try {
    return await storage.persisted()
  } catch {
    return null
  }
}
