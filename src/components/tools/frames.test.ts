import { describe, expect, it } from 'vitest'
import { frameAt } from './frames'

const FRAMES = ['a', 'b', 'c', 'd']

describe('frameAt', () => {
  it('picks the frame of the slice the moment falls in', () => {
    expect(frameAt(FRAMES, 0, 20)).toBe('a')
    expect(frameAt(FRAMES, 4.9, 20)).toBe('a')
    expect(frameAt(FRAMES, 5, 20)).toBe('b')
    expect(frameAt(FRAMES, 10, 20)).toBe('c')
  })

  it('stays inside the strip at and past the ends', () => {
    expect(frameAt(FRAMES, 20, 20)).toBe('d')
    expect(frameAt(FRAMES, 99, 20)).toBe('d')
    expect(frameAt(FRAMES, -1, 20)).toBe('a')
  })

  it('has nothing to show before the frames exist', () => {
    expect(frameAt([], 3, 20)).toBeNull()
    expect(frameAt(undefined, 3, 20)).toBeNull()
  })

  it('falls back to the first frame for a clip with no length', () => {
    expect(frameAt(FRAMES, 3, 0)).toBe('a')
  })
})
