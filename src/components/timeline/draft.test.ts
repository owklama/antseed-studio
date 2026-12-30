import { describe, expect, it } from 'vitest'
import { DRAFT_GRIP, draftGripHasBar, draftGripWidth, draftLabel, shortLength } from './draft'

describe('draftLabel', () => {
  it('shows the icon, the name and the length on a wide strip', () => {
    expect(draftLabel(400)).toBe('full')
    expect(draftLabel(112)).toBe('full')
  })

  it('drops the length first, leaving the icon and a name that may be cut short', () => {
    expect(draftLabel(111)).toBe('name')
    expect(draftLabel(80)).toBe('name')
  })

  it('keeps only the icon on a narrow strip', () => {
    expect(draftLabel(79)).toBe('icon')
    expect(draftLabel(44)).toBe('icon')
  })

  it('shows nothing when there is no room between the grips', () => {
    expect(draftLabel(43)).toBe('bare')
    expect(draftLabel(8)).toBe('bare')
  })

  it('never shows more as the strip gets narrower', () => {
    const order = ['bare', 'icon', 'name', 'full']
    let last = 0
    for (let width = 0; width <= 300; width += 1) {
      const rank = order.indexOf(draftLabel(width))
      expect(rank).toBeGreaterThanOrEqual(last)
      last = rank
    }
  })
})

describe('draft grips', () => {
  it('are the full width where there is room', () => {
    expect(draftGripWidth(200)).toBe(DRAFT_GRIP)
    expect(draftGripWidth(20)).toBe(DRAFT_GRIP)
  })

  it('share what is inside the border on a strip too narrow for two', () => {
    // 12px wide, 2px of border each side: 8px inside, 4px each.
    expect(draftGripWidth(12)).toBe(4)
    expect(draftGripWidth(8)).toBe(2)
  })

  it('never overlap and never go negative', () => {
    for (let width = 0; width <= 60; width += 1) {
      expect(draftGripWidth(width)).toBeGreaterThanOrEqual(0)
      expect(draftGripWidth(width) * 2).toBeLessThanOrEqual(Math.max(0, width - 4))
    }
  })

  it('lose their dark bars once the two would touch', () => {
    expect(draftGripHasBar(28)).toBe(true)
    expect(draftGripHasBar(27)).toBe(false)
  })
})

describe('shortLength', () => {
  it('writes seconds as a number and an s', () => {
    expect(shortLength(2)).toBe('2s')
    expect(shortLength(59)).toBe('59s')
    expect(shortLength(4.6)).toBe('5s')
  })

  it('writes a minute or more in minutes and seconds', () => {
    expect(shortLength(60)).toBe('1m')
    expect(shortLength(75)).toBe('1m 15s')
    expect(shortLength(600)).toBe('10m')
  })
})
