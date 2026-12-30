import { describe, expect, it } from 'vitest'
import { liveLayer } from '../../live/testLayer'
import type { EditLayer } from '../../studio/types'
import {
  canDownload,
  chargeText,
  chosenForDownload,
  downloadHint,
  downloadLabel,
  failureText,
  priceWord,
  editCountLabel,
  editName,
  editNote,
  frameAt,
  numberedNewestFirst,
  pickState,
  popoverRoom,
  tickedAmong,
} from './editList'

function layer(id: string, patch: Partial<EditLayer> = {}): EditLayer {
  return {
    id,
    kind: 'relight',
    start: 2,
    end: 6,
    fullStart: 2,
    fullEnd: 6,
    track: 0,
    prompt: '',
    preset: null,
    references: [],
    settings: [],
    mask: [],
    modelId: 'model',
    modelName: 'Model',
    sellerName: 'Seller',
    resolution: '720p',
    priceUsd: 0.5,
    status: 'ready',
    progress: 1,
    enabled: true,
    createdAt: 1000,
    ...patch,
  }
}

describe('editCountLabel', () => {
  it('counts edits in plain words', () => {
    expect(editCountLabel(0)).toBe('No edits yet')
    expect(editCountLabel(1)).toBe('1 edit')
    expect(editCountLabel(7)).toBe('7 edits')
  })
})

describe('numberedNewestFirst', () => {
  it('numbers edits in the order they were made and lists the newest first', () => {
    const edits = numberedNewestFirst([
      layer('b', { createdAt: 2000 }),
      layer('c', { createdAt: 3000 }),
      layer('a', { createdAt: 1000 }),
    ])
    expect(edits.map((edit) => [edit.layer.id, edit.number])).toEqual([
      ['c', 3],
      ['b', 2],
      ['a', 1],
    ])
  })

  it('goes by when an edit was made, not by where it sits on the timeline', () => {
    const edits = numberedNewestFirst([
      layer('late-in-clip', { start: 20, end: 24, createdAt: 1000 }),
      layer('early-in-clip', { start: 0, end: 4, createdAt: 2000 }),
    ])
    expect(edits.map((edit) => edit.layer.id)).toEqual(['early-in-clip', 'late-in-clip'])
  })

  it('keeps the project\'s order for edits made in the same instant', () => {
    const edits = numberedNewestFirst([layer('first'), layer('second'), layer('third')])
    expect(edits.map((edit) => [edit.layer.id, edit.number])).toEqual([
      ['third', 3],
      ['second', 2],
      ['first', 1],
    ])
  })

  it('leaves the project\'s own list as it was', () => {
    const layers = [layer('b', { createdAt: 2 }), layer('a', { createdAt: 1 })]
    numberedNewestFirst(layers)
    expect(layers.map((l) => l.id)).toEqual(['b', 'a'])
  })

  it('names an edit by its tool and number', () => {
    const [newest, oldest] = numberedNewestFirst([
      layer('a', { kind: 'relight', createdAt: 1 }),
      layer('b', { kind: 'camera', createdAt: 2 }),
    ])
    expect(editName(oldest)).toBe('Relight 1')
    expect(editName(newest)).toBe('Move camera 2')
  })
})

describe('editNote', () => {
  it('says nothing about an edit that is done and showing', () => {
    expect(editNote(layer('a'))).toBeNull()
  })

  it('says a switched-off edit is hidden', () => {
    expect(editNote(layer('a', { enabled: false }))).toBe('Hidden')
  })

  it('gives the percent of a render, never 100 while it runs', () => {
    expect(editNote(layer('a', { status: 'rendering', progress: 0 }))).toBe('Rendering 0%')
    expect(editNote(layer('a', { status: 'rendering', progress: 0.427 }))).toBe('Rendering 42%')
    expect(editNote(layer('a', { status: 'rendering', progress: 1 }))).toBe('Rendering 99%')
  })

  it('puts a render or a failure ahead of being hidden', () => {
    expect(editNote(layer('a', { status: 'failed', enabled: false }))).toBe('Failed')
    expect(editNote(layer('a', { status: 'rendering', progress: 0.5, enabled: false }))).toBe('Rendering 50%')
  })

  it('names the phase of a real edit and never a percentage', () => {
    const notes = (['preparing', 'uploading', 'queued', 'processing', 'downloading', 'kept', 'price-check', 'no-answer', 'failed'] as const).map(
      (phase) => editNote(liveLayer('a', { phase }, { progress: 0.42 })),
    )
    expect(notes).toEqual(['Preparing', 'Sending', 'Queued', 'Making the video', 'Downloading', 'Paused', 'Price changed', 'No answer', 'Failed'])
    for (const note of notes) expect(note).not.toMatch(/%|\d/)
  })

  it('says nothing about a delivered real edit, or that it is hidden', () => {
    expect(editNote(liveLayer('a'))).toBeNull()
    expect(editNote(liveLayer('a', {}, { enabled: false }))).toBe('Hidden')
  })
})

describe('picking edits to download', () => {
  /** A real edit whose video is here. */
  const ready = (id: string, patch: Partial<EditLayer> = {}) => liveLayer(id, { resultUrl: `blob:${id}` }, patch)
  const layers = [
    ready('ready-1'),
    ready('ready-2', { enabled: false }),
    ready('ready-3'),
    liveLayer('rendering', { phase: 'processing' }),
    liveLayer('failed', { phase: 'failed', failure: { reason: 'The seller ran out of time', charged: 'no' } }),
    layer('sample'),
  ]

  it('lets only real edits whose video has arrived be downloaded, hidden ones included', () => {
    expect(layers.filter(canDownload).map((l) => l.id)).toEqual(['ready-1', 'ready-2', 'ready-3'])
  })

  it('has no file for a sample edit, however finished it looks', () => {
    expect(canDownload(layer('sample', { status: 'ready' }))).toBe(false)
    // Delivered, but its address has not been made again yet after a reload.
    expect(canDownload(liveLayer('restoring'))).toBe(false)
  })

  it('saves the ticked edits, or every one that can be saved when none or all are ticked', () => {
    const ids = (ticked: string[]) => chosenForDownload(layers, ticked).map((l) => l.id)
    expect(ids([])).toEqual(['ready-1', 'ready-2', 'ready-3'])
    expect(ids(['ready-2'])).toEqual(['ready-2'])
    expect(ids(['ready-3', 'ready-1'])).toEqual(['ready-1', 'ready-3'])
    expect(ids(['ready-1', 'ready-2', 'ready-3'])).toEqual(['ready-1', 'ready-2', 'ready-3'])
    // Ticks on what cannot be saved count for nothing.
    expect(ids(['sample', 'failed'])).toEqual(['ready-1', 'ready-2', 'ready-3'])
    expect(chosenForDownload([layer('sample')], [])).toEqual([])
  })

  it('says in one line why there is nothing to download', () => {
    expect(downloadHint(layers)).toBeNull()
    expect(downloadHint([layer('s1'), layer('s2')])).toBe('Sample edits are placeholder looks, so there is no video to download.')
    expect(downloadHint([layer('s1'), liveLayer('making', { phase: 'queued' })])).toBe(
      'No edit is ready to download yet. An edit can be downloaded once its video has arrived.',
    )
    expect(downloadHint([liveLayer('failed', { phase: 'failed' })])).toMatch(/^No edit is ready/)
  })

  it('drops ticks for edits that are gone or cannot be downloaded', () => {
    expect(tickedAmong(layers, ['ready-2', 'rendering', 'removed'])).toEqual(['ready-2'])
  })

  it('reads the header box as none, some or all', () => {
    expect(pickState(layers, [])).toBe('none')
    expect(pickState(layers, ['ready-1'])).toBe('some')
    expect(pickState(layers, ['ready-1', 'ready-2', 'ready-3'])).toBe('all')
    // Ticks left on edits that cannot be downloaded do not make it "some".
    expect(pickState(layers, ['rendering', 'failed', 'sample'])).toBe('none')
    expect(pickState([layer('r', { status: 'rendering' })], [])).toBe('none')
  })

  it('words the footer button for none, some and all ticked', () => {
    expect(downloadLabel(layers, [])).toBe('Download all')
    expect(downloadLabel(layers, ['ready-1'])).toBe('Download 1 edit')
    expect(downloadLabel(layers, ['ready-1', 'ready-3'])).toBe('Download 2 edits')
    expect(downloadLabel(layers, ['ready-1', 'ready-2', 'ready-3'])).toBe('Download all')
  })
})

describe('what a real edit cost', () => {
  it('is "Paid" only once the video is delivered; until then it is a price', () => {
    expect(priceWord(liveLayer('a'))).toBe('Paid')
    for (const phase of ['preparing', 'uploading', 'queued', 'processing', 'downloading', 'kept', 'price-check', 'no-answer', 'failed'] as const) {
      expect(priceWord(liveLayer('a', { phase })), phase).toBe('Price')
    }
  })

  it('says whether a failure was charged', () => {
    expect(chargeText('no')).toBe('Nothing was charged.')
    expect(chargeText('yes')).toBe('It was charged.')
    expect(chargeText('unknown')).toBe('It is not known whether it was charged. Check your deposit.')
  })

  it('gives the seller\'s reason and the charge in one line, with one full stop between them', () => {
    const failed = (reason: string, charged: 'no' | 'yes' | 'unknown') => failureText(liveLayer('a', { phase: 'failed', failure: { reason, charged } }))
    expect(failed('The seller ran out of time', 'no')).toBe('The seller ran out of time. Nothing was charged.')
    expect(failed('The seller refused the prompt.', 'no')).toBe('The seller refused the prompt. Nothing was charged.')
    expect(failed('No answer came back', 'unknown')).toBe('No answer came back. It is not known whether it was charged. Check your deposit.')
    expect(failureText(liveLayer('a'))).toBeNull()
    expect(failureText(layer('sample'))).toBeNull()
  })
})

describe('frameAt', () => {
  const frames = ['f0', 'f1', 'f2', 'f3']

  it('picks the frame whose slice of the clip holds the moment', () => {
    expect(frameAt(frames, 0, 8)).toBe('f0')
    expect(frameAt(frames, 3.9, 8)).toBe('f1')
    expect(frameAt(frames, 4, 8)).toBe('f2')
    expect(frameAt(frames, 8, 8)).toBe('f3')
  })

  it('has nothing to show before the frames are made', () => {
    expect(frameAt([], 2, 8)).toBeNull()
    expect(frameAt(undefined, 2, 8)).toBeNull()
  })

  it('does not divide by a clip with no length', () => {
    expect(frameAt(frames, 2, 0)).toBe('f0')
  })
})

describe('popoverRoom', () => {
  it('runs from 8px under the button to 12px above the foot of the stage', () => {
    expect(popoverRoom(113, 900)).toBe(900 - 113 - 8 - 12)
  })

  it('keeps room for the header, one edit and the footer on a very short stage', () => {
    expect(popoverRoom(113, 200)).toBe(264)
  })
})
