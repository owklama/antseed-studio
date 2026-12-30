import { beforeEach, describe, expect, it } from 'vitest'
import { COACH_GAP, COACH_WIDTH, coachPlacement, coachShows, eraseSeen, readSeen, useCoach, writeSeen } from './coach'

/** A stand-in for the browser's storage. */
function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

describe('remembering the tip', () => {
  it('has not been seen on a first visit', () => {
    expect(readSeen(memory())).toBe(false)
  })

  it('has been seen once that was written down', () => {
    const storage = memory()
    writeSeen(storage)
    expect(storage.items.size).toBe(1)
    expect(readSeen(storage)).toBe(true)
  })

  it('counts as seen where there is no storage, or storage that refuses', () => {
    expect(readSeen(undefined)).toBe(true)
    expect(
      readSeen({
        getItem: () => {
          throw new Error('blocked')
        },
      }),
    ).toBe(true)
  })

  it('does not throw when the storage refuses to be written', () => {
    expect(() =>
      writeSeen({
        setItem: () => {
          throw new Error('full')
        },
      }),
    ).not.toThrow()
    expect(() => writeSeen(undefined)).not.toThrow()
  })
})

describe('when the tip shows', () => {
  it('shows while an edit is composed and the tip has not been seen', () => {
    expect(coachShows({ seen: false, composing: true, hasDraft: true })).toBe(true)
  })

  it('stays away once seen', () => {
    expect(coachShows({ seen: true, composing: true, hasDraft: true })).toBe(false)
  })

  it('needs a tool open and seconds picked', () => {
    expect(coachShows({ seen: false, composing: false, hasDraft: true })).toBe(false)
    expect(coachShows({ seen: false, composing: true, hasDraft: false })).toBe(false)
  })
})

describe('dismissing the tip', () => {
  beforeEach(() => useCoach.setState({ seen: false }))

  it('starts as seen where there is no browser storage, as here', () => {
    expect(useCoach.getInitialState().seen).toBe(true)
  })

  it('is seen from then on, however often it is dismissed', () => {
    useCoach.getState().dismiss()
    expect(useCoach.getState().seen).toBe(true)
    useCoach.getState().dismiss()
    expect(useCoach.getState().seen).toBe(true)
  })
})

describe('coachPlacement', () => {
  const base = { draftLeft: 400, draftWidth: 100, draftTop: 32, cardHeight: 220, boxWidth: 1000, roomAbove: 500 }

  it('sits centred over the draft, a gap above it', () => {
    const place = coachPlacement(base)
    expect(place.left + COACH_WIDTH / 2).toBe(450)
    expect(place.top + 220 + COACH_GAP).toBe(32)
  })

  it('stays inside the tracks at both ends of the clip', () => {
    expect(coachPlacement({ ...base, draftLeft: 22, draftWidth: 40 }).left).toBe(8)
    expect(coachPlacement({ ...base, draftLeft: 950, draftWidth: 28 }).left).toBe(1000 - COACH_WIDTH - 8)
    // A draft scrolled out of view does not take the tip with it.
    expect(coachPlacement({ ...base, draftLeft: -600 }).left).toBe(8)
  })

  it('stays put in tracks narrower than itself', () => {
    expect(coachPlacement({ ...base, boxWidth: 200 }).left).toBe(8)
  })

  it('comes down over the draft rather than leave a stage too short for it', () => {
    // 100px of picture above the tracks: the tip may rise 92px, no more.
    expect(coachPlacement({ ...base, roomAbove: 100 }).top).toBe(-92)
    expect(coachPlacement({ ...base, roomAbove: Number.POSITIVE_INFINITY }).top).toBe(32 - COACH_GAP - 220)
  })
})

describe('showing the tip again', () => {
  it('forgets that it was seen, in the store and in storage', () => {
    useCoach.setState({ seen: true })
    useCoach.getState().showAgain()
    expect(useCoach.getState().seen).toBe(false)

    const kept = new Map<string, string>([['antseed-studio.draft-tip-seen', '1']])
    eraseSeen({ removeItem: (key) => void kept.delete(key) })
    expect(kept.size).toBe(0)
  })

  it('does not throw where storage refuses', () => {
    expect(() =>
      eraseSeen({
        removeItem: () => {
          throw new Error('blocked')
        },
      }),
    ).not.toThrow()
    expect(() => eraseSeen(undefined)).not.toThrow()
  })
})
