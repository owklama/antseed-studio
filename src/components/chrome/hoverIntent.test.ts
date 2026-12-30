import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOSE_DELAY_MS, OPEN_DELAY_MS, createHoverIntent } from './hoverIntent'

type Menu = 'image' | 'video'

function setup() {
  let open: Menu | null = null
  const shown: (Menu | null)[] = []
  const intent = createHoverIntent<Menu>(
    () => open,
    (id) => {
      open = id
      shown.push(id)
    },
  )
  return { intent, shown, open: () => open }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createHoverIntent', () => {
  it('opens a menu only after the pointer has rested on its name', () => {
    const { intent, open } = setup()
    intent.enter('image')
    vi.advanceTimersByTime(OPEN_DELAY_MS - 1)
    expect(open()).toBeNull()
    vi.advanceTimersByTime(1)
    expect(open()).toBe('image')
  })

  it('opens nothing for a pointer that only crosses the name', () => {
    const { intent, shown } = setup()
    intent.enter('image')
    vi.advanceTimersByTime(OPEN_DELAY_MS / 2)
    intent.leave()
    vi.advanceTimersByTime(1000)
    expect(shown).toEqual([])
  })

  it('closes a while after the pointer leaves, not at once', () => {
    const { intent, open } = setup()
    intent.openNow('video')
    intent.leave()
    vi.advanceTimersByTime(CLOSE_DELAY_MS - 1)
    expect(open()).toBe('video')
    vi.advanceTimersByTime(1)
    expect(open()).toBeNull()
  })

  it('stays open when the pointer comes back in time: from the name to the menu, or to its card', () => {
    const { intent, open, shown } = setup()
    intent.openNow('video')
    intent.leave()
    vi.advanceTimersByTime(CLOSE_DELAY_MS - 10)
    intent.enter('video')
    vi.advanceTimersByTime(1000)
    expect(open()).toBe('video')
    expect(shown).toEqual(['video'])
  })

  it('swaps from one menu to the other at once, with no moment of nothing open', () => {
    const { intent, shown } = setup()
    intent.openNow('image')
    intent.leave()
    intent.enter('video')
    expect(shown).toEqual(['image', 'video'])
    // The close that leaving the first name started is gone too.
    vi.advanceTimersByTime(1000)
    expect(shown).toEqual(['image', 'video'])
  })

  it('opens at once for a click or a key, ahead of a hover still waiting', () => {
    const { intent, shown } = setup()
    intent.enter('image')
    intent.openNow('image')
    expect(shown).toEqual(['image'])
    vi.advanceTimersByTime(1000)
    expect(shown).toEqual(['image'])
  })

  it('closes at once for Escape or a press outside, and nothing reopens it', () => {
    const { intent, shown } = setup()
    intent.openNow('image')
    intent.leave()
    intent.closeNow()
    expect(shown).toEqual(['image', null])
    vi.advanceTimersByTime(1000)
    expect(shown).toEqual(['image', null])
  })

  it('does not report a change that is not one', () => {
    const { intent, shown } = setup()
    intent.closeNow()
    intent.openNow('video')
    intent.openNow('video')
    intent.enter('video')
    expect(shown).toEqual(['video'])
  })

  it('lets the last thing the pointer did decide', () => {
    const { intent, open } = setup()
    intent.openNow('image')
    intent.leave()
    intent.enter('image')
    intent.leave()
    vi.advanceTimersByTime(CLOSE_DELAY_MS)
    expect(open()).toBeNull()
  })

  it('drops what is waiting when the menus go away', () => {
    const { intent, shown } = setup()
    intent.enter('image')
    intent.dispose()
    vi.advanceTimersByTime(1000)
    expect(shown).toEqual([])
  })
})
