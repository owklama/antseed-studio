import { getTool } from '../../studio/catalog'
import type { EditLayer } from '../../studio/types'
import { saveAs } from '../../lib/download'

/*
  Saving a real edit's video to the user's downloads. The video is already in
  this browser (an object address of the MP4), so nothing is fetched.
*/

/** Turns a name into a piece of a file name: lower case, words joined by hyphens, nothing a file system refuses. */
function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** A name can be very long; the part of it in a download's name is kept to this. */
const MAX_NAME_LENGTH = 48

/** "12s" for a whole second, which is what a real edit starts and ends on; "12-5s" for a half. */
function seconds(value: number): string {
  return `${String(Math.round(value * 10) / 10).replace('.', '-')}s`
}

/**
 * The file name for an edit's video: the clip's name, the tool, and the
 * seconds the video covers, which are the seconds paid for and not the
 * trimmed ones. "street-relight-2s-to-7s.mp4".
 */
export function downloadName(clipName: string, layer: Pick<EditLayer, 'kind' | 'fullStart' | 'fullEnd'>): string {
  const base = slug(clipName.replace(/\.[a-z0-9]{1,5}$/i, '')).slice(0, MAX_NAME_LENGTH).replace(/-+$/, '') || 'video'
  const tool = slug(getTool(layer.kind).label)
  return `${base}-${tool}-${seconds(layer.fullStart)}-to-${seconds(layer.fullEnd)}.mp4`
}

/** Browsers drop downloads started in the same instant; a short gap lets each one through. */
const GAP_MS = 250

/**
 * Save the videos of the given edits, one file each. Edits with no video
 * here are skipped. Returns how many were handed to the browser.
 */
export function downloadEdits(clipName: string, layers: readonly EditLayer[]): number {
  const files = layers.flatMap((layer) =>
    layer.live?.resultUrl ? [{ url: layer.live.resultUrl, name: downloadName(clipName, layer) }] : [],
  )
  files.forEach((file, index) => {
    if (index === 0) saveAs(file.url, file.name)
    else setTimeout(() => saveAs(file.url, file.name), index * GAP_MS)
  })
  return files.length
}
