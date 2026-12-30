import { describe, expect, it } from 'vitest'
import type { ResultStore, StoredEdit } from './results.ts'
import { liveLayer } from './testLayer.ts'
import { createTimelineSaver } from './timelineSaver.ts'

/** A result store that only records which records were patched, and to what. */
function recording() {
  const writes: { id: string; onTimeline: boolean; start: number }[] = []
  const results = {
    async patch(id: string, change: (record: StoredEdit) => StoredEdit) {
      const next = change({ layer: liveLayer(id), onTimeline: true, savedAt: 0 } as StoredEdit)
      writes.push({ id, onTimeline: next.onTimeline !== false, start: next.layer.start })
    },
  } as unknown as ResultStore
  return { writes, saver: createTimelineSaver(() => ({ results, now: () => 5 })) }
}

describe('the timeline saver', () => {
  it('stores a strip once, and again only when it moves', () => {
    const { writes, saver } = recording()
    const strip = liveLayer('a')
    saver.save('clip', [strip])
    saver.save('clip', [strip])
    expect(writes).toEqual([{ id: 'a', onTimeline: true, start: 2 }])
    saver.save('clip', [{ ...strip, start: 3 }])
    expect(writes).toHaveLength(2)
    expect(writes[1]).toEqual({ id: 'a', onTimeline: true, start: 3 })
  })

  it('marks a strip the user removed, once, and sees it come back', () => {
    const { writes, saver } = recording()
    const strip = liveLayer('a')
    expect(saver.removed('a')).toBeNull()
    saver.save('clip', [strip])
    expect(saver.removed('a')).toBe(false)
    saver.save('clip', [])
    saver.save('clip', [])
    expect(saver.removed('a')).toBe(true)
    expect(writes.filter((write) => !write.onTimeline)).toHaveLength(1)
    saver.save('clip', [strip])
    expect(saver.removed('a')).toBe(false)
  })

  it('does not take another video opening as the strips being removed', () => {
    const { writes, saver } = recording()
    saver.save('clip', [liveLayer('a')])
    saver.save('other', [])
    expect(writes.every((write) => write.onTimeline)).toBe(true)
    expect(saver.removed('a')).toBeNull()
  })

  it('leaves sample strips alone', () => {
    const { writes, saver } = recording()
    const { live: _live, ...sample } = liveLayer('sample')
    saver.save('clip', [sample])
    expect(writes).toEqual([])
  })
})
