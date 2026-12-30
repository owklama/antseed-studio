import { kindOf, type AddStage, type AssetKind } from '../../library/index.ts'

/** One file on its way into the library, as the page shows it. */
export interface UploadItem {
  /** Unique on the page, not the asset's id. */
  key: string
  name: string
  bytes: number
  state: 'waiting' | AddStage | 'stored' | 'duplicate' | 'refused'
  /** Why it was refused, for the person. Null otherwise. */
  message: string | null
}

export const UNSUPPORTED_MESSAGE = 'Not a picture or a video. Use PNG, JPEG, WebP, GIF, AVIF, MP4, MOV or WebM.'

/** What a dropped or chosen file is, or the reason it cannot be taken. */
export function sortFile(file: { type: string; name: string; size: number }): { kind: AssetKind } | { refusal: string } {
  const kind = kindOf(file)
  if (!kind) return { refusal: UNSUPPORTED_MESSAGE }
  if (file.size === 0) return { refusal: 'That file is empty.' }
  return { kind }
}

const SHARE: Record<UploadItem['state'], number> = {
  waiting: 0,
  checking: 0.15,
  reading: 0.45,
  storing: 0.8,
  stored: 1,
  duplicate: 1,
  refused: 1,
}

/** How far along a file is, 0 to 1. Steps, not bytes: the browser does not report a write as it goes. */
export function uploadShare(state: UploadItem['state']): number {
  return SHARE[state]
}

const WORDS: Record<UploadItem['state'], string> = {
  waiting: 'Waiting',
  checking: 'Checking',
  reading: 'Reading',
  storing: 'Storing',
  stored: 'Added',
  duplicate: 'Already in your files',
  refused: 'Not added',
}

/** The words beside a file: its step, or why it was refused. */
export function uploadWords(item: Pick<UploadItem, 'state' | 'message'>): string {
  return item.state === 'refused' && item.message ? item.message : WORDS[item.state]
}

export function isFinished(item: Pick<UploadItem, 'state'>): boolean {
  return item.state === 'stored' || item.state === 'duplicate' || item.state === 'refused'
}

/** One line for the whole batch, read out as it changes: "Adding 2 of 5", "3 added, 1 not added". */
export function uploadSummary(items: readonly UploadItem[]): string {
  if (items.length === 0) return ''
  const finished = items.filter(isFinished).length
  if (finished < items.length) return `Adding ${Math.min(finished + 1, items.length)} of ${items.length}`
  const refused = items.filter((item) => item.state === 'refused').length
  const here = items.filter((item) => item.state === 'duplicate').length
  const added = items.length - refused - here
  const parts = [
    added > 0 ? `${added} added` : null,
    here > 0 ? `${here} already here` : null,
    refused > 0 ? `${refused} not added` : null,
  ]
  return parts.filter(Boolean).join(', ')
}

/** Replaces one item in a list by key. */
export function patchUpload(items: readonly UploadItem[], key: string, change: Partial<UploadItem>): UploadItem[] {
  return items.map((item) => (item.key === key ? { ...item, ...change } : item))
}
