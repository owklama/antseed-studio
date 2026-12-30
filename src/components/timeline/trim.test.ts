import { describe, expect, it } from 'vitest'
import type { EditLayer } from '../../studio/types'
import { clampTrim, trimLimits } from './trim'

function layer(partial: Partial<EditLayer>): EditLayer {
  const merged: EditLayer = {
    id: 'a',
    kind: 'relight',
    start: 4,
    end: 8,
    fullStart: 2,
    fullEnd: 10,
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
  return merged
}

describe('trimLimits', () => {
  const edit = layer({})

  it('lets an end go out to the seconds the edit was rendered for', () => {
    expect(trimLimits('start', edit, [edit])).toEqual({ min: 2, max: 7.5 })
    expect(trimLimits('end', edit, [edit])).toEqual({ min: 4.5, max: 10 })
  })

  it('stops at a neighbour on the same lane', () => {
    const before = layer({ id: 'b', start: 1, end: 3.2, fullStart: 1, fullEnd: 3.2 })
    const after = layer({ id: 'c', start: 8.6, end: 12, fullStart: 8.6, fullEnd: 12 })
    const all = [before, edit, after]
    expect(trimLimits('start', edit, all).min).toBe(3.2)
    expect(trimLimits('end', edit, all).max).toBe(8.6)
  })

  it('takes no notice of edits on other lanes', () => {
    const above = layer({ id: 'b', track: 1, start: 0, end: 3.5 })
    expect(trimLimits('start', edit, [edit, above]).min).toBe(2)
  })
})

describe('clampTrim', () => {
  const edit = layer({})

  it('moves one end and leaves the other', () => {
    expect(clampTrim('start', 5, edit, [edit])).toEqual({ start: 5, end: 8 })
    expect(clampTrim('end', 6.5, edit, [edit])).toEqual({ start: 4, end: 6.5 })
  })

  it('snaps to tenths of a second', () => {
    expect(clampTrim('start', 5.04, edit, [edit]).start).toBe(5)
    expect(clampTrim('end', 6.26, edit, [edit]).end).toBe(6.3)
  })

  it('cannot go beyond the rendered seconds', () => {
    expect(clampTrim('start', 0, edit, [edit]).start).toBe(2)
    expect(clampTrim('end', 30, edit, [edit]).end).toBe(10)
  })

  it('cannot make the edit shorter than the shortest trim', () => {
    expect(clampTrim('start', 7.9, edit, [edit])).toEqual({ start: 7.5, end: 8 })
    expect(clampTrim('end', 1, edit, [edit])).toEqual({ start: 4, end: 4.5 })
  })

  it('stops at a neighbour on the same lane', () => {
    const before = layer({ id: 'b', start: 1, end: 3.2, fullStart: 1, fullEnd: 3.2 })
    const after = layer({ id: 'c', start: 8.6, end: 12, fullStart: 8.6, fullEnd: 12 })
    expect(clampTrim('start', 2.5, edit, [before, edit, after]).start).toBe(3.2)
    expect(clampTrim('end', 9.5, edit, [before, edit, after]).end).toBe(8.6)
  })

  it('leaves an edit alone when the end has no room to move', () => {
    const tiny = layer({ start: 4, end: 4.4, fullStart: 4, fullEnd: 4.4 })
    expect(clampTrim('start', 3, tiny, [tiny])).toEqual({ start: 4, end: 4.4 })
  })
})
