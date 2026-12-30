import { describe, expect, it } from 'vitest'
import { moveIndex, placeAbove, placeMenu } from './menu'

describe('moveIndex', () => {
  it('moves one option at a time and stops at the ends', () => {
    expect(moveIndex('ArrowDown', 0, 3)).toBe(1)
    expect(moveIndex('ArrowDown', 2, 3)).toBe(2)
    expect(moveIndex('ArrowUp', 2, 3)).toBe(1)
    expect(moveIndex('ArrowUp', 0, 3)).toBe(0)
  })

  it('jumps to the first and last option', () => {
    expect(moveIndex('Home', 2, 3)).toBe(0)
    expect(moveIndex('End', 0, 3)).toBe(2)
  })

  it('starts from the first option when none has focus yet', () => {
    expect(moveIndex('ArrowDown', -1, 3)).toBe(0)
    expect(moveIndex('ArrowUp', -1, 3)).toBe(0)
  })

  it('leaves other keys, and an empty list, alone', () => {
    expect(moveIndex('Enter', 1, 3)).toBeNull()
    expect(moveIndex('a', 1, 3)).toBeNull()
    expect(moveIndex('ArrowDown', 0, 0)).toBeNull()
  })
})

describe('placeMenu', () => {
  const menu = { width: 248, height: 200 }
  const viewport = { width: 1300, height: 800 }

  it('sits beside the column, level with the control', () => {
    expect(placeMenu(240, 312, menu, viewport)).toEqual({ left: 320, top: 240 })
  })

  it('slides up when it would run off the bottom of the window', () => {
    expect(placeMenu(700, 312, menu, viewport)).toEqual({ left: 320, top: 592 })
  })

  it('slides left in a window too narrow to hold it beside the column', () => {
    expect(placeMenu(240, 312, menu, { width: 500, height: 800 })).toEqual({ left: 244, top: 240 })
  })

  it('stays on screen even when it is larger than the window', () => {
    expect(placeMenu(240, 312, menu, { width: 200, height: 100 })).toEqual({ left: 8, top: 8 })
  })
})

describe('placeAbove', () => {
  const menu = { width: 248, height: 300 }
  const viewport = { width: 1440, height: 900 }

  it('sits just above the control, level with its left edge', () => {
    expect(placeAbove({ left: 400, top: 820 }, menu, viewport)).toEqual({ left: 400, top: 512 })
  })

  it('slides back inside the window at the right edge and at the top', () => {
    expect(placeAbove({ left: 1400, top: 820 }, menu, viewport).left).toBe(1184)
    expect(placeAbove({ left: 400, top: 200 }, menu, viewport).top).toBe(8)
  })
})
