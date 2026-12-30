/** Files up to this size are hashed whole. */
export const FULL_HASH_LIMIT = 64 * 1024 * 1024
const SAMPLE = 1024 * 1024

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Names a file by what is in it. Up to 64 MB the whole file is hashed. A
 * larger one is named by its size and three one-megabyte samples (start,
 * middle, end), so a long video is not read into memory just to be compared:
 * two different files of the same size that agree on all three are not a
 * real-world worry for "is this the same upload".
 */
export async function contentHash(blob: Blob, subtle: SubtleCrypto = globalThis.crypto.subtle): Promise<string> {
  if (blob.size <= FULL_HASH_LIMIT) {
    const digest = new Uint8Array(await subtle.digest('SHA-256', await blob.arrayBuffer()))
    return `full:${blob.size}:${hex(digest)}`
  }
  const middle = Math.floor(blob.size / 2 - SAMPLE / 2)
  const parts = await Promise.all(
    [blob.slice(0, SAMPLE), blob.slice(middle, middle + SAMPLE), blob.slice(blob.size - SAMPLE)].map((part) => part.arrayBuffer()),
  )
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0))
  let offset = 0
  for (const part of parts) {
    joined.set(new Uint8Array(part), offset)
    offset += part.byteLength
  }
  const digest = new Uint8Array(await subtle.digest('SHA-256', joined))
  return `sampled:${blob.size}:${hex(digest)}`
}
