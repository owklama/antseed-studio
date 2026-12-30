import { describe, expect, it } from 'vitest'
import { CARD_MARGIN, cardTop, stepIndex } from './menuLayout'

describe('stepIndex', () => {
  it('moves one item down or up', () => {
    expect(stepIndex(2, 6, 1)).toBe(3)
    expect(stepIndex(2, 6, -1)).toBe(1)
  })

  it('stops at the ends', () => {
    expect(stepIndex(5, 6, 1)).toBe(5)
    expect(stepIndex(0, 6, -1)).toBe(0)
  })

  it('starts at the first item when focus was on none of them', () => {
    expect(stepIndex(-1, 6, 1)).toBe(0)
    expect(stepIndex(-1, 6, -1)).toBe(0)
  })

  it('has nowhere to go in an empty column', () => {
    expect(stepIndex(-1, 0, 1)).toBe(-1)
  })
})

describe('cardTop', () => {
  it('sits level with the row when the whole card fits below it', () => {
    expect(cardTop(300, 240, 900, 64)).toBe(300)
  })

  it('moves up to stay inside the window', () => {
    expect(cardTop(760, 240, 900, 64)).toBe(900 - CARD_MARGIN - 240)
  })

  it('never goes above the top of the menu, even in a window too short for the card', () => {
    expect(cardTop(100, 400, 300, 64)).toBe(64)
    expect(cardTop(20, 240, 900, 64)).toBe(64)
  })
})
