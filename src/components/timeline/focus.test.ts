import { describe, expect, it } from 'vitest'
import type { EditLayer } from '../../studio/types'
import { focusColumn, freeLaneAbove, overlapSpan, planAddSlot, stripLighting } from './focus'

function layer(partial: Partial<EditLayer>): EditLayer {
  const merged: EditLayer = {
    id: 'a',
    kind: 'relight',
    start: 2,
    end: 7,
    fullStart: 0,
    fullEnd: 0,
    track: 0,
    prompt: '',
    preset: null,
    references: [],
    settings: [],
    mask: [],
    modelId: 'm',
    modelName: 'M',
    sellerName: 'S',
    resolution: '720p',
    priceUsd: 0,
    status: 'ready',
    progress: 1,
    enabled: true,
    createdAt: 0,
    ...partial,
  }
  return { ...merged, fullStart: partial.fullStart ?? merged.start, fullEnd: partial.fullEnd ?? merged.end }
}

describe('focusColumn', () => {
  const layers = [layer({ id: 'a', start: 2, end: 7 }), layer({ id: 'b', start: 8, end: 10, track: 1 })]
  const nothing = { hover: null, trim: null, layers, selectedLayerId: null, range: null, composing: false }

  it('is nothing when nothing is hovered, selected or picked', () => {
    expect(focusColumn(nothing)).toBeNull()
  })

  it('falls back to the draft selection', () => {
    expect(focusColumn({ ...nothing, range: { start: 1, end: 4 } })).toEqual({ start: 1, end: 4, layerId: null, composing: false })
  })

  it('prefers the selected strip to the draft', () => {
    const column = focusColumn({ ...nothing, selectedLayerId: 'b', range: { start: 1, end: 4 } })
    expect(column).toEqual({ start: 8, end: 10, layerId: 'b', composing: false })
  })

  it('prefers what is under the pointer to the selected strip', () => {
    const column = focusColumn({ ...nothing, hover: { kind: 'layer', id: 'a' }, selectedLayerId: 'b' })
    expect(column).toEqual({ start: 2, end: 7, layerId: 'a', composing: false })
  })

  it('takes a hovered piece of film as it is', () => {
    const column = focusColumn({ ...nothing, hover: { kind: 'segment', start: 0, end: 4.5 }, selectedLayerId: 'b' })
    expect(column).toEqual({ start: 0, end: 4.5, layerId: null, composing: false })
  })

  it('ignores a hover on a strip that is no longer there', () => {
    const column = focusColumn({ ...nothing, hover: { kind: 'layer', id: 'gone' }, selectedLayerId: 'b' })
    expect(column?.layerId).toBe('b')
  })

  it('is the draft and nothing else while a tool is open, whatever the pointer is on', () => {
    const composing = { ...nothing, range: { start: 1, end: 4 }, composing: true }
    const draft = { start: 1, end: 4, layerId: null, composing: true }
    expect(focusColumn(composing)).toEqual(draft)
    expect(focusColumn({ ...composing, hover: { kind: 'layer', id: 'b' } })).toEqual(draft)
    expect(focusColumn({ ...composing, hover: { kind: 'segment', start: 0, end: 12 } })).toEqual(draft)
  })

  it('falls back to the usual order when a tool is open with no seconds picked', () => {
    const column = focusColumn({ ...nothing, composing: true, hover: { kind: 'layer', id: 'a' } })
    expect(column).toEqual({ start: 2, end: 7, layerId: 'a', composing: false })
    expect(focusColumn({ ...nothing, composing: true })).toBeNull()
  })

  it('follows an end that is being dragged', () => {
    const trim = { id: 'a', start: 3.2, end: 7 }
    expect(focusColumn({ ...nothing, trim, selectedLayerId: 'a' })).toEqual({ start: 3.2, end: 7, layerId: 'a', composing: false })
    // A drag on another strip does not move this one's column.
    expect(focusColumn({ ...nothing, trim, selectedLayerId: 'b' })).toEqual({ start: 8, end: 10, layerId: 'b', composing: false })
  })
})

describe('what a draft lights and dims while a tool is open', () => {
  // The draft covers seconds 4 to 6.
  const column = focusColumn({
    hover: null,
    trim: null,
    layers: [],
    selectedLayerId: null,
    range: { start: 4, end: 6 },
    composing: true,
  })
  const lit = (start: number, end: number) => stripLighting({ start, end }, column, false)

  it('dims edits that lie before or after the draft, and ones that only touch it', () => {
    expect(lit(0, 3)).toEqual({ kind: 'dim' })
    expect(lit(8, 10)).toEqual({ kind: 'dim' })
    expect(lit(2, 4)).toEqual({ kind: 'dim' })
    expect(lit(6, 9)).toEqual({ kind: 'dim' })
  })

  it('keeps an edit wholly under the draft lit', () => {
    expect(lit(4, 6)).toEqual({ kind: 'plain' })
    expect(lit(4.5, 5.5)).toEqual({ kind: 'plain' })
  })

  it('lights only the seconds under the draft of an edit that runs past it', () => {
    expect(lit(2, 9)).toEqual({ kind: 'part', start: 4, end: 6 })
    expect(lit(5, 9)).toEqual({ kind: 'part', start: 5, end: 6 })
    expect(lit(0, 5)).toEqual({ kind: 'part', start: 4, end: 5 })
  })
})

describe('overlapSpan', () => {
  it('is the seconds both spans cover', () => {
    expect(overlapSpan({ start: 2, end: 7 }, { start: 5, end: 9 })).toEqual({ start: 5, end: 7 })
    expect(overlapSpan({ start: 2, end: 7 }, { start: 3, end: 4 })).toEqual({ start: 3, end: 4 })
  })

  it('is nothing for spans that only touch or miss', () => {
    expect(overlapSpan({ start: 2, end: 7 }, { start: 7, end: 9 })).toBeNull()
    expect(overlapSpan({ start: 2, end: 7 }, { start: 8, end: 9 })).toBeNull()
  })
})

describe('stripLighting', () => {
  const strip = { start: 2, end: 7 }

  it('leaves everything as it is with no column', () => {
    expect(stripLighting(strip, null, false)).toEqual({ kind: 'plain' })
  })

  it('never dims the strip the column comes from', () => {
    expect(stripLighting(strip, { start: 2, end: 7 }, true)).toEqual({ kind: 'plain' })
  })

  it('dims a strip outside the column, one that only touches it included', () => {
    expect(stripLighting(strip, { start: 9, end: 12 }, false)).toEqual({ kind: 'dim' })
    expect(stripLighting(strip, { start: 7, end: 12 }, false)).toEqual({ kind: 'dim' })
  })

  it('keeps a strip wholly inside the column bright', () => {
    expect(stripLighting(strip, { start: 0, end: 10 }, false)).toEqual({ kind: 'plain' })
    expect(stripLighting(strip, { start: 2, end: 7 }, false)).toEqual({ kind: 'plain' })
  })

  it('lights only the part of a strip that lies in the column', () => {
    expect(stripLighting(strip, { start: 5, end: 12 }, false)).toEqual({ kind: 'part', start: 5, end: 7 })
    expect(stripLighting(strip, { start: 3, end: 4 }, false)).toEqual({ kind: 'part', start: 3, end: 4 })
  })
})

describe('freeLaneAbove', () => {
  const layers = [
    layer({ id: 'a', track: 0, start: 2, end: 7 }),
    layer({ id: 'b', track: 1, start: 0, end: 4 }),
    layer({ id: 'c', track: 2, start: 6, end: 9 }),
  ]

  it('takes the next lane up when it is free over those seconds', () => {
    expect(freeLaneAbove(layers, { start: 4, end: 6 }, 0)).toBe(1)
  })

  it('skips lanes that are busy over those seconds', () => {
    expect(freeLaneAbove(layers, { start: 2, end: 7 }, 0)).toBe(3)
    expect(freeLaneAbove(layers, { start: 2, end: 5 }, 0)).toBe(2)
  })

  it('never offers the strip’s own lane or one below it', () => {
    // Lane 0 is free from 8 to 10, but the strip asked from is on lane 1.
    expect(freeLaneAbove(layers, { start: 8, end: 10 }, 1)).toBe(3)
  })

  it('starts at the lane next to the film when asked from the film', () => {
    expect(freeLaneAbove(layers, { start: 8, end: 10 }, -1)).toBe(0)
    expect(freeLaneAbove(layers, { start: 2, end: 3 }, -1)).toBe(2)
  })
})

describe('planAddSlot', () => {
  const layers = [layer({ id: 'a', track: 0, start: 2.3, end: 4.6 }), layer({ id: 'b', track: 1, start: 4.8, end: 8 })]

  it('offers whole seconds, and finds the lane for those seconds rather than the strip’s own', () => {
    // 2.3 to 4.6 snaps to 2.3 to 4.3: clear of the edit on lane 1.
    expect(planAddSlot(layers, layers[0], 0, 12)).toEqual({ range: { start: 2.3, end: 4.3 }, track: 1 })
    // 4.8 to 8 snaps to 4.8 to 7.8 on the lane above its own.
    expect(planAddSlot(layers, layers[1], 1, 12)).toEqual({ range: { start: 4.8, end: 7.8 }, track: 2 })
  })

  it('moves up when the snapped seconds run into a neighbour above', () => {
    const tight = [layer({ id: 'a', track: 0, start: 2.6, end: 5 }), layer({ id: 'b', track: 1, start: 4.7, end: 8 })]
    // 2.6 to 5 snaps to 2.6 to 4.6, still clear of 4.7; a longer strip would not be.
    expect(planAddSlot(tight, tight[0], 0, 12)?.track).toBe(1)
    expect(planAddSlot(tight, { start: 2.6, end: 5.4 }, 0, 12)).toEqual({ range: { start: 2.6, end: 5.6 }, track: 2 })
  })

  it('keeps the seconds inside the clip', () => {
    expect(planAddSlot([], { start: 9.4, end: 10 }, -1, 10)).toEqual({ range: { start: 9, end: 10 }, track: 0 })
  })

  it('offers nothing on a clip too short for any edit', () => {
    expect(planAddSlot([], { start: 0, end: 0.6 }, -1, 0.6)).toBeNull()
  })
})

describe('planAddSlot for real edits', () => {
  it('offers whole seconds of a piece of film cut at a tenth', () => {
    expect(planAddSlot([], { start: 2.4, end: 6.7 }, -1, 12.5, true)?.range).toEqual({ start: 2, end: 7 })
    // The same piece as a sample edit would get it: whole length, start left where it was.
    expect(planAddSlot([], { start: 2.4, end: 6.7 }, -1, 12.5)?.range).toEqual({ start: 2.4, end: 6.4 })
  })

  it('stays inside the clip’s last whole second', () => {
    expect(planAddSlot([], { start: 9.5, end: 12.5 }, -1, 12.5, true)?.range).toEqual({ start: 10, end: 12 })
  })

  it('finds the lane for the snapped seconds', () => {
    const taken = [layer({ id: 'a', start: 6, end: 9, track: 0 })]
    // 2.4 to 6.4 snaps to 2 to 6, which only touches the edit on lane 0.
    expect(planAddSlot(taken, { start: 2.4, end: 6.4 }, -1, 12.5, true)).toEqual({ range: { start: 2, end: 6 }, track: 0 })
    expect(planAddSlot(taken, { start: 2.4, end: 6.6 }, -1, 12.5, true)).toEqual({ range: { start: 2, end: 7 }, track: 1 })
  })
})
