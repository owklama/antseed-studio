/**
 * The video an edit starts from. An edit is paid by the source's length in
 * whole seconds, rounded down, and the seller measures the file to check it,
 * so the source always travels inside the request as an MP4.
 */

/** Venice takes requests up to 32.5 MB and base64 adds a third, so the file itself must stay under this. */
export const MAX_SOURCE_BYTES = 24 * 1000 * 1000

export interface EditSource {
  name: string
  bytes: Uint8Array
  /** The length the video element reports, in seconds. */
  lengthSeconds: number
  /** What the edit is paid by: the length in whole seconds, rounded down. */
  seconds: number
  /** For the "before" player. */
  objectUrl: string
}

/** The whole seconds an edit of this length is paid by, or null when it is under one second or not a length. */
export function wholeSeconds(lengthSeconds: number): number | null {
  if (!Number.isFinite(lengthSeconds) || lengthSeconds < 1) return null
  return Math.floor(lengthSeconds)
}

/** True when the bytes begin like an MP4-family file: a box size, then `ftyp`. */
export function isMp4(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70
}

/** Why this file cannot be an edit's source, or null when it can. */
export function sourceProblem(file: { bytes: Uint8Array; lengthSeconds: number }): string | null {
  if (!isMp4(file.bytes)) return 'Choose an MP4 file. Sellers read only MP4 (H.264 or H.265).'
  if (file.bytes.length > MAX_SOURCE_BYTES) {
    return `This file is ${(file.bytes.length / 1_000_000).toFixed(1)} MB. The source must be under ${MAX_SOURCE_BYTES / 1_000_000} MB to fit in one request.`
  }
  if (wholeSeconds(file.lengthSeconds) === null) return 'The video must be at least one second long.'
  return null
}

/** `data:video/mp4;base64,…`, built in slices so a large file does not overflow the call stack. */
export function toDataUrl(bytes: Uint8Array): string {
  let binary = ''
  const SLICE = 0x8000
  for (let offset = 0; offset < bytes.length; offset += SLICE) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + SLICE))
  }
  return `data:video/mp4;base64,${btoa(binary)}`
}

function readLength(objectUrl: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.onloadedmetadata = () => resolve(video.duration)
    video.onerror = () => reject(new Error('This browser cannot read the video. Use an MP4 with H.264 video.'))
    video.src = objectUrl
  })
}

export async function sourceFromBytes(name: string, bytes: Uint8Array): Promise<EditSource> {
  if (!isMp4(bytes)) throw new Error(sourceProblem({ bytes, lengthSeconds: 1 }) ?? 'Choose an MP4 file.')
  const objectUrl = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'video/mp4' }))
  try {
    const lengthSeconds = await readLength(objectUrl)
    const problem = sourceProblem({ bytes, lengthSeconds })
    if (problem) throw new Error(problem)
    return { name, bytes, lengthSeconds, seconds: wholeSeconds(lengthSeconds)!, objectUrl }
  } catch (cause) {
    URL.revokeObjectURL(objectUrl)
    throw cause
  }
}

export async function loadFileSource(file: File): Promise<EditSource> {
  if (file.size > MAX_SOURCE_BYTES) throw new Error(sourceProblem({ bytes: new Uint8Array(MAX_SOURCE_BYTES + 1), lengthSeconds: 1 }) ?? 'This file is too large.')
  return sourceFromBytes(file.name, new Uint8Array(await file.arrayBuffer()))
}
