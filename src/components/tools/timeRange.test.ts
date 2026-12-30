import { describe, expect, it } from 'vitest'
import { formatFieldTime, moveEdge, nudgeStep, parseFieldTime, sameRange } from './timeRange'

describe('formatFieldTime', () => {
  it('writes minutes, seconds and tenths', () => {
    expect(formatFieldTime(0)).toBe('0:00.0')
    expect(formatFieldTime(7.5)).toBe('0:07.5')
    expect(formatFieldTime(65.43)).toBe('1:05.4')
    expect(formatFieldTime(600)).toBe('10:00.0')
  })

  it('rounds to the nearest tenth and carries into the next second', () => {
    expect(formatFieldTime(59.96)).toBe('1:00.0')
    expect(formatFieldTime(-3)).toBe('0:00.0')
  })
})

describe('parseFieldTime', () => {
  it('reads minutes and seconds', () => {
    expect(parseFieldTime('1:05.5')).toBe(65.5)
    expect(parseFieldTime('0:07')).toBe(7)
    expect(parseFieldTime(' 2:00.0 ')).toBe(120)
  })

  it('reads plain seconds, with a point or a comma', () => {
    expect(parseFieldTime('65.5')).toBe(65.5)
    expect(parseFieldTime('7')).toBe(7)
    expect(parseFieldTime('7,5')).toBe(7.5)
    expect(parseFieldTime('.5')).toBe(0.5)
    expect(parseFieldTime('5.')).toBe(5)
  })

  it('reads back what the field itself writes', () => {
    for (const seconds of [0, 0.1, 7.5, 59.9, 60, 65.4, 600]) {
      expect(parseFieldTime(formatFieldTime(seconds))).toBe(seconds)
    }
  })

  it('refuses nonsense', () => {
    for (const text of ['', '  ', 'abc', '1:75', '1:2:3', '-4', '1e3', ':', '.', '4s', '1:']) {
      expect(parseFieldTime(text)).toBeNull()
    }
  })
})

describe('moveEdge', () => {
  const range = { start: 2, end: 7 }

  it('puts the start where it was asked and keeps the length whole', () => {
    expect(moveEdge(range, 'start', 4, 15)).toEqual({ start: 4, end: 7 })
    // 3.6 seconds asked for rounds to 4, so the end follows by a tenth or two.
    expect(moveEdge(range, 'start', 3.4, 15)).toEqual({ start: 3.4, end: 7.4 })
  })

  it('puts the end where it was asked and lets the start follow', () => {
    expect(moveEdge(range, 'end', 9, 15)).toEqual({ start: 2, end: 9 })
    expect(moveEdge(range, 'end', 9.4, 15)).toEqual({ start: 2.4, end: 9.4 })
  })

  it('moves the selection by a tenth when an end is nudged by a tenth', () => {
    expect(moveEdge(range, 'start', 2.1, 15)).toEqual({ start: 2.1, end: 7.1 })
    expect(moveEdge(range, 'end', 6.9, 15)).toEqual({ start: 1.9, end: 6.9 })
  })

  it('moves the whole selection when an end is put past the other', () => {
    expect(moveEdge(range, 'start', 9, 15)).toEqual({ start: 9, end: 14 })
    expect(moveEdge(range, 'end', 1, 15)).toEqual({ start: 0, end: 5 })
  })

  it('keeps the selection inside the clip', () => {
    expect(moveEdge(range, 'start', 13, 15)).toEqual({ start: 10, end: 15 })
    expect(moveEdge(range, 'end', 99, 15)).toEqual({ start: 2, end: 15 })
    expect(moveEdge(range, 'start', -4, 15)).toEqual({ start: 0, end: 7 })
    // 22.6 seconds asked for rounds up to 23, which only fits if the start gives way.
    expect(moveEdge({ start: 20.6, end: 27.6 }, 'start', 5, 27.6)).toEqual({ start: 4.6, end: 27.6 })
  })

  it('never goes under the shortest edit', () => {
    expect(moveEdge(range, 'start', 6.8, 15)).toEqual({ start: 6.8, end: 7.8 })
    expect(moveEdge(range, 'end', 2.2, 15)).toEqual({ start: 1.2, end: 2.2 })
  })

  it('has nothing to offer on a clip too short to edit, or for a time that is not a number', () => {
    expect(moveEdge({ start: 0, end: 0.5 }, 'end', 0.4, 0.5)).toBeNull()
    expect(moveEdge(range, 'start', Number.NaN, 15)).toBeNull()
  })
})

describe('sameRange', () => {
  it('compares both ends', () => {
    expect(sameRange({ start: 2, end: 7 }, { start: 2, end: 7 })).toBe(true)
    expect(sameRange({ start: 2, end: 7 }, { start: 2, end: 8 })).toBe(false)
  })
})

describe('on whole seconds', () => {
  it('shows minutes and seconds with no tenths', () => {
    expect(formatFieldTime(7, true)).toBe('0:07')
    expect(formatFieldTime(65, true)).toBe('1:05')
    expect(formatFieldTime(0, true)).toBe('0:00')
    // The store keeps a live range whole; a stray fraction still shows as a second.
    expect(formatFieldTime(6.6, true)).toBe('0:07')
  })

  it('steps by a second, and by five with Shift', () => {
    expect(nudgeStep(true, false)).toBe(1)
    expect(nudgeStep(true, true)).toBe(5)
    expect(nudgeStep(false, false)).toBe(0.1)
    expect(nudgeStep(false, true)).toBe(1)
  })

  it('lands a moved end on a whole second, with the other end where it was', () => {
    expect(moveEdge({ start: 2, end: 7 }, 'end', 8, 15, true)).toEqual({ start: 2, end: 8 })
    expect(moveEdge({ start: 2, end: 7 }, 'start', 3, 15, true)).toEqual({ start: 3, end: 7 })
    // Typed between seconds: the nearest one.
    expect(moveEdge({ start: 2, end: 7 }, 'end', 8.4, 15, true)).toEqual({ start: 2, end: 8 })
    expect(moveEdge({ start: 2, end: 7 }, 'start', 2.6, 15, true)).toEqual({ start: 3, end: 7 })
  })

  it('nudges one second at a time from a whole range', () => {
    const range = { start: 2, end: 7 }
    expect(moveEdge(range, 'end', range.end + nudgeStep(true, false), 15, true)).toEqual({ start: 2, end: 8 })
    expect(moveEdge(range, 'end', range.end - nudgeStep(true, false), 15, true)).toEqual({ start: 2, end: 6 })
    expect(moveEdge(range, 'start', range.start + nudgeStep(true, true), 15, true)).toEqual({ start: 7, end: 12 })
  })

  it('stops at the last full second of a video that ends between seconds', () => {
    expect(moveEdge({ start: 2, end: 7 }, 'end', 99, 27.58, true)).toEqual({ start: 2, end: 27 })
    const result = moveEdge({ start: 20, end: 25 }, 'start', 26, 27.58, true)
    expect(result).toEqual({ start: 22, end: 27 })
  })

  it('always gives whole seconds, whatever is asked', () => {
    for (const time of [-3, 0, 0.49, 1.5, 6.99, 14.2, 15, 40]) {
      for (const edge of ['start', 'end'] as const) {
        const next = moveEdge({ start: 2, end: 7 }, edge, time, 15.4, true)
        expect(next, `${edge} ${time}`).not.toBeNull()
        expect(Number.isInteger(next!.start) && Number.isInteger(next!.end), `${edge} ${time}`).toBe(true)
        expect(next!.start).toBeGreaterThanOrEqual(0)
        expect(next!.end).toBeLessThanOrEqual(15)
        expect(next!.end - next!.start).toBeGreaterThanOrEqual(1)
      }
    }
  })
})
