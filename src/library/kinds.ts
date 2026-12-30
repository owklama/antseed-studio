import type { AssetKind } from './types.ts'

const BY_EXTENSION: Record<string, AssetKind> = {
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  gif: 'image',
  avif: 'image',
  mp4: 'video',
  m4v: 'video',
  mov: 'video',
  webm: 'video',
}

/** Whether a file is a picture or a video, by its type and, failing that, its name. Null for anything else. */
export function kindOf(file: { type: string; name: string }): AssetKind | null {
  if (file.type.startsWith('image/')) return file.type === 'image/svg+xml' ? null : 'image'
  if (file.type.startsWith('video/')) return 'video'
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return file.type === '' ? (BY_EXTENSION[extension] ?? null) : null
}

/** What the file picker offers. */
export const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/quicktime,video/webm'

const EXTENSION_FOR: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
}

/** A name to download a file under: its own, with the right ending added when it has none. */
export function downloadName(asset: { name: string; mime: string }): string {
  // Characters a file system refuses, and control characters, become spaces.
  const safe = Array.from(asset.name, (char) => (char.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(char) ? ' ' : char)).join('')
  const clean = safe.replace(/\s+/g, ' ').trim() || 'file'
  const extension = EXTENSION_FOR[asset.mime]
  if (!extension) return clean
  // A name made from a prompt can end in ".js" or ".final": only an ending that says what the file is counts as one.
  const ending = /\.([a-z0-9]{2,5})$/i.exec(clean)?.[1].toLowerCase()
  const same = ending === extension || (extension === 'jpg' && ending === 'jpeg')
  return same ? clean : `${clean}.${extension}`
}
