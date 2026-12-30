import { describe, expect, it } from 'vitest'
import { clickBox, neighbour, NO_SELECTION, prune, selectAll, shownSelection, type Selection } from './selection.ts'
import { formatAdded, ROW_HEIGHT, tileRatio, tileStyle } from './tiles.ts'
import { isFinished, patchUpload, sortFile, UNSUPPORTED_MESSAGE, uploadShare, uploadSummary, uploadWords, type UploadItem } from './uploads.ts'

const ORDER = ['a', 'b', 'c', 'd', 'e', 'f']

describe('ticking files', () => {
  it('ticks and unticks one file with a plain click', () => {
    const one = clickBox(NO_SELECTION, ORDER, 'c', false)
    expect(one).toEqual({ ids: ['c'], anchor: 'c' })
    expect(clickBox(one, ORDER, 'c', false)).toEqual({ ids: [], anchor: 'c' })
  })

  it('ticks everything between the last click and a shift-click, in either direction', () => {
    const first = clickBox(NO_SELECTION, ORDER, 'b', false)
    expect(clickBox(first, ORDER, 'e', true).ids).toEqual(['b', 'c', 'd', 'e'])
    const last = clickBox(NO_SELECTION, ORDER, 'e', false)
    expect(shownSelection(clickBox(last, ORDER, 'b', true), ORDER)).toEqual(['b', 'c', 'd', 'e'])
  })

  it('keeps what was ticked outside the range, and never ticks a file twice', () => {
    let selection = clickBox(NO_SELECTION, ORDER, 'a', false)
    selection = clickBox(selection, ORDER, 'd', false)
    selection = clickBox(selection, ORDER, 'f', true)
    expect(shownSelection(selection, ORDER)).toEqual(['a', 'd', 'e', 'f'])
    expect(new Set(selection.ids).size).toBe(selection.ids.length)
  })

  it('unticks a range when the shift-clicked file was ticked', () => {
    const all = selectAll(ORDER)
    const afterFirst = clickBox(all, ORDER, 'b', false)
    expect(shownSelection(afterFirst, ORDER)).toEqual(['a', 'c', 'd', 'e', 'f'])
    expect(shownSelection(clickBox(afterFirst, ORDER, 'd', true), ORDER)).toEqual(['a', 'e', 'f'])
  })

  it('treats a shift-click with nothing clicked before as a plain click', () => {
    expect(clickBox(NO_SELECTION, ORDER, 'd', true)).toEqual({ ids: ['d'], anchor: 'd' })
  })

  it('falls back to one file when the last click is no longer on show', () => {
    const selection: Selection = { ids: ['z'], anchor: 'z' }
    expect(clickBox(selection, ORDER, 'c', true).ids).toEqual(['z', 'c'])
  })

  it('acts only on ticked files that are on show, in the order shown', () => {
    expect(shownSelection({ ids: ['e', 'gone', 'a'], anchor: 'a' }, ORDER)).toEqual(['a', 'e'])
    expect(shownSelection({ ids: ['e', 'a'], anchor: 'a' }, ['e'])).toEqual(['e'])
  })

  it('selects all, and forgets files that no longer exist', () => {
    expect(selectAll(ORDER)).toEqual({ ids: ORDER, anchor: 'f' })
    expect(selectAll([])).toEqual(NO_SELECTION)
    expect(prune({ ids: ['a', 'b'], anchor: 'b' }, ['a'])).toEqual({ ids: ['a'], anchor: null })
    const untouched: Selection = { ids: ['a'], anchor: 'a' }
    expect(prune(untouched, ORDER)).toBe(untouched)
  })

  it('finds the file before and after', () => {
    expect(neighbour(ORDER, 'a', -1)).toBeNull()
    expect(neighbour(ORDER, 'a', 1)).toBe('b')
    expect(neighbour(ORDER, 'f', 1)).toBeNull()
    expect(neighbour(ORDER, 'gone', 1)).toBeNull()
  })
})

describe('tiles', () => {
  it('keep the shape of the file', () => {
    expect(tileRatio({ kind: 'image', width: 1024, height: 768 })).toBeCloseTo(4 / 3)
    expect(tileRatio({ kind: 'video', width: 1080, height: 1920 })).toBeCloseTo(9 / 16)
  })

  it('crop only the extremes, and guess a shape for a file of unknown size', () => {
    expect(tileRatio({ kind: 'image', width: 8000, height: 500 })).toBeCloseTo(21 / 9)
    expect(tileRatio({ kind: 'image', width: 200, height: 4000 })).toBeCloseTo(9 / 16)
    expect(tileRatio({ kind: 'video', width: 0, height: 0 })).toBeCloseTo(16 / 9)
    expect(tileRatio({ kind: 'image', width: 0, height: 0 })).toBe(1)
  })

  it('grow by their shape from the row height, so a row ends level', () => {
    expect(tileStyle({ kind: 'video', width: 1920, height: 1080 })).toEqual({
      flexGrow: 1.778,
      flexBasis: `${Math.round((16 / 9) * ROW_HEIGHT)}px`,
      aspectRatio: '1.778',
    })
  })

  it('say when a file was added', () => {
    expect(formatAdded(new Date(2026, 11, 25, 16, 5).getTime())).toBe('Dec 25, 2026, 4:05 PM')
  })
})

describe('uploads', () => {
  const item = (state: UploadItem['state'], message: string | null = null): UploadItem => ({ key: state, name: 'f', bytes: 1, state, message })

  it('take pictures and videos and refuse the rest with a reason', () => {
    expect(sortFile({ type: 'image/webp', name: 'a.webp', size: 10 })).toEqual({ kind: 'image' })
    expect(sortFile({ type: 'video/mp4', name: 'a.mp4', size: 10 })).toEqual({ kind: 'video' })
    expect(sortFile({ type: 'application/pdf', name: 'a.pdf', size: 10 })).toEqual({ refusal: UNSUPPORTED_MESSAGE })
    expect(sortFile({ type: '', name: 'folder', size: 0 })).toEqual({ refusal: UNSUPPORTED_MESSAGE })
    expect(sortFile({ type: 'image/png', name: 'a.png', size: 0 })).toEqual({ refusal: 'That file is empty.' })
  })

  it('move forward step by step', () => {
    const shares = (['waiting', 'checking', 'reading', 'storing', 'stored'] as const).map(uploadShare)
    expect(shares).toEqual([...shares].sort((a, b) => a - b))
    expect(shares[0]).toBe(0)
    expect(shares.at(-1)).toBe(1)
  })

  it('say the step, or why a file was refused', () => {
    expect(uploadWords(item('storing'))).toBe('Storing')
    expect(uploadWords(item('duplicate'))).toBe('Already in your files')
    expect(uploadWords(item('refused', 'Not enough room'))).toBe('Not enough room')
    expect(uploadWords(item('refused'))).toBe('Not added')
    expect(isFinished(item('reading'))).toBe(false)
    expect(isFinished(item('refused'))).toBe(true)
  })

  it('sum up the batch', () => {
    expect(uploadSummary([])).toBe('')
    expect(uploadSummary([item('stored'), item('reading'), item('waiting')])).toBe('Adding 2 of 3')
    expect(uploadSummary([item('stored'), item('stored'), item('duplicate'), item('refused')])).toBe('2 added, 1 already here, 1 not added')
    expect(uploadSummary([item('refused')])).toBe('1 not added')
  })

  it('change one file in the list', () => {
    const list = [item('waiting'), item('checking')]
    expect(patchUpload(list, 'waiting', { state: 'stored' }).map((each) => each.state)).toEqual(['stored', 'checking'])
    expect(patchUpload(list, 'nobody', { state: 'stored' })).toEqual(list)
  })
})
