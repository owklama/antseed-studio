import { describe, expect, it } from 'vitest'
import {
  BASE_HEIGHT,
  BASE_PAD_BOTTOM,
  CONTROL_HEIGHT,
  FILM_HEIGHT,
  FLAG_HEIGHT,
  FLAG_WIDTH,
  GUTTER,
  LANES_PAD_TOP,
  LANE_GAP,
  LANE_HEIGHT,
  LANE_PITCH,
  MAX_TRACKS_HEIGHT,
  MIN_LANES,
  SCRUB_HEIGHT,
  SCRUB_LINE_HEIGHT,
  SCRUB_LINE_Y,
  TRANSPORT_HEIGHT,
  TRANSPORT_PAD_BOTTOM,
  TRANSPORT_PAD_TOP,
  anchoredRange,
  followScroll,
  laneCount,
  laneTop,
  movedRange,
  revealScrollTop,
  scrollAfterZoom,
  stripDensity,
  thumbnailAt,
  tileLayout,
  tileThumbnails,
  tilesInSpan,
  tooltipBox,
  xToTime,
  zoomAfterWheel,
} from './geometry'

describe('xToTime', () => {
  it('divides by the scale', () => {
    expect(xToTime(300, 100)).toBe(3)
  })

  it('is zero before the width is known', () => {
    expect(xToTime(300, 0)).toBe(0)
  })
})

describe('measured sizes', () => {
  it('centres the flag on the scrub line with its top at the very top of the timeline', () => {
    expect(SCRUB_LINE_Y - FLAG_HEIGHT / 2).toBe(0)
    // The half flag above the 6px line, the line, then 16px: the first lane starts 32px down.
    expect(SCRUB_LINE_Y - SCRUB_LINE_HEIGHT / 2).toBe(10)
    expect(SCRUB_HEIGHT).toBe(10 + 6)
    expect(laneTop(0, 1)).toBe(32)
  })

  it('makes the flag exactly two gutters wide, so it is centred at both ends of the clip without leaving the box', () => {
    expect(GUTTER).toBe(22)
    expect(FLAG_WIDTH / 2).toBe(GUTTER)
  })

  it('has 48px lanes and film, 4px apart', () => {
    expect(LANE_HEIGHT).toBe(48)
    expect(FILM_HEIGHT).toBe(48)
    expect(LANE_GAP).toBe(4)
  })

  it('puts 36px controls 20px under the film and 12px above the stage edge', () => {
    expect(CONTROL_HEIGHT).toBe(36)
    expect(BASE_PAD_BOTTOM + TRANSPORT_PAD_TOP).toBe(20)
    expect(TRANSPORT_PAD_TOP).toBe(14)
    expect(TRANSPORT_PAD_BOTTOM).toBe(12)
    expect(TRANSPORT_HEIGHT).toBe(TRANSPORT_PAD_TOP + CONTROL_HEIGHT + TRANSPORT_PAD_BOTTOM)
  })

  it('is 200px tall with one lane', () => {
    expect(laneTop(0, MIN_LANES) + LANE_PITCH + BASE_HEIGHT + TRANSPORT_HEIGHT).toBe(200)
  })
})

describe('lanes', () => {
  const onTracks = (...tracks: number[]) => tracks.map((track) => ({ track }))

  it('shows one empty lane when there are no edits', () => {
    expect(laneCount([], null)).toBe(MIN_LANES)
  })

  it('keeps one spare lane above the highest edit, so adding never grows the timeline under the pointer', () => {
    expect(laneCount(onTracks(0), null)).toBe(2)
    expect(laneCount(onTracks(0, 0, 2, 3), null)).toBe(5)
  })

  it('has room for the draft wherever it lands', () => {
    expect(laneCount(onTracks(0, 1), 2)).toBe(3)
    expect(laneCount([], 0)).toBe(1)
    expect(laneCount(onTracks(0), 4)).toBe(5)
  })

  it('puts track 0 at the bottom and the highest track under the scrub line', () => {
    expect(laneTop(2, 3)).toBe(SCRUB_HEIGHT + LANES_PAD_TOP)
    expect(laneTop(0, 3)).toBe(SCRUB_HEIGHT + LANES_PAD_TOP + 2 * LANE_PITCH)
  })

  it('caps the tracks at five lanes', () => {
    expect(MAX_TRACKS_HEIGHT).toBe(laneTop(0, 5) + LANE_PITCH + BASE_HEIGHT)
  })
})

describe('anchoredRange', () => {
  it('grows to the right in whole seconds from the anchor', () => {
    expect(anchoredRange(2, 5.4, 20)).toEqual({ start: 2, end: 5 })
    expect(anchoredRange(2, 6.6, 20)).toEqual({ start: 2, end: 7 })
  })

  it('grows to the left and keeps the anchor as the end', () => {
    expect(anchoredRange(7, 3.6, 20)).toEqual({ start: 4, end: 7 })
    expect(anchoredRange(7, 3.4, 20)).toEqual({ start: 3, end: 7 })
  })

  it('is never shorter than one second', () => {
    expect(anchoredRange(4, 4.1, 20)).toEqual({ start: 4, end: 5 })
    expect(anchoredRange(4, 3.9, 20)).toEqual({ start: 3, end: 4 })
  })

  it('stops at the ends of the clip without moving the anchor', () => {
    expect(anchoredRange(8.4, 30, 10)).toEqual({ start: 8.4, end: 9.4 })
    expect(anchoredRange(2.5, -4, 10)).toEqual({ start: 0.5, end: 2.5 })
  })

  it('slides inside the clip when the anchor is closer than a second to an end', () => {
    expect(anchoredRange(9.6, 12, 10)).toEqual({ start: 9, end: 10 })
    expect(anchoredRange(0.3, -2, 10)).toEqual({ start: 0, end: 1 })
  })

  it('gives nothing for a clip shorter than the shortest edit', () => {
    expect(anchoredRange(0.2, 0.6, 0.8)).toBeNull()
  })
})

describe('movedRange', () => {
  const range = { start: 2, end: 7 }

  it('slides the range and keeps its length', () => {
    expect(movedRange(range, 4.26, 20)).toEqual({ start: 4.3, end: 9.3 })
  })

  it('stops at the start of the clip without shrinking', () => {
    expect(movedRange(range, -3, 20)).toEqual({ start: 0, end: 5 })
  })

  it('stops at the end of the clip without shrinking', () => {
    expect(movedRange(range, 19, 20)).toEqual({ start: 15, end: 20 })
    expect(movedRange(range, 19, 12.5)).toEqual({ start: 7.5, end: 12.5 })
  })
})

describe('zoomAfterWheel', () => {
  it('zooms in when the wheel rolls up and out when it rolls down', () => {
    expect(zoomAfterWheel(2, -10, 0)).toBeGreaterThan(2)
    expect(zoomAfterWheel(2, 10, 0)).toBeLessThan(2)
  })

  it('caps one notch', () => {
    expect(zoomAfterWheel(1, -100, 0)).toBe(zoomAfterWheel(1, -1000, 0))
    expect(zoomAfterWheel(1, -100, 0)).toBeLessThan(2)
  })

  it('reads line deltas as larger than pixel deltas', () => {
    expect(zoomAfterWheel(1, -3, 1)).toBeGreaterThan(zoomAfterWheel(1, -3, 0))
  })
})

describe('scrollAfterZoom', () => {
  it('keeps the playhead at the same place on screen', () => {
    const prev = { playhead: 10, prevPxPerSecond: 50, prevScrollLeft: 300, viewWidth: 800 }
    const next = scrollAfterZoom({ ...prev, nextPxPerSecond: 100 })
    // On screen before: 10 * 50 - 300 = 200. After: 10 * 100 - next.
    expect(10 * 100 - next).toBe(200)
  })

  it('holds the middle of the view when the playhead is out of sight', () => {
    const next = scrollAfterZoom({
      playhead: 0,
      prevPxPerSecond: 50,
      nextPxPerSecond: 100,
      prevScrollLeft: 1000,
      viewWidth: 800,
    })
    // Middle of the view was at 1400px = 28s. It should still be 400px in.
    expect(28 * 100 - next).toBe(400)
  })

  it('never scrolls before the start', () => {
    const next = scrollAfterZoom({
      playhead: 1,
      prevPxPerSecond: 100,
      nextPxPerSecond: 20,
      prevScrollLeft: 0,
      viewWidth: 800,
    })
    expect(next).toBe(0)
  })
})

describe('followScroll', () => {
  const view = { viewWidth: 800, maxScrollLeft: 4000 }

  it('leaves the view alone while the playhead is well inside it', () => {
    expect(followScroll({ ...view, playheadX: 500, scrollLeft: 100 })).toBeNull()
  })

  it('turns the page when the playhead nears the right edge', () => {
    expect(followScroll({ ...view, playheadX: 860, scrollLeft: 100 })).toBe(796)
  })

  it('comes back when the playhead jumps behind the view', () => {
    expect(followScroll({ ...view, playheadX: 12, scrollLeft: 900 })).toBe(0)
  })

  it('stops asking once the content cannot scroll further', () => {
    expect(followScroll({ ...view, playheadX: 4790, scrollLeft: 4000 })).toBeNull()
    expect(followScroll({ viewWidth: 800, maxScrollLeft: 0, playheadX: 790, scrollLeft: 0 })).toBeNull()
  })
})

describe('revealScrollTop', () => {
  // Eight lanes, five showing.
  const viewHeight = MAX_TRACKS_HEIGHT

  it('does nothing for a lane already showing', () => {
    expect(revealScrollTop({ laneTop: laneTop(5, 8), scrollTop: 0, viewHeight })).toBeNull()
    expect(revealScrollTop({ laneTop: laneTop(3, 8), scrollTop: 0, viewHeight })).toBeNull()
  })

  it('scrolls down to a lane hidden behind the film', () => {
    expect(revealScrollTop({ laneTop: laneTop(0, 8), scrollTop: 0, viewHeight })).toBe(3 * LANE_PITCH)
  })

  it('leaves the lane clear of the film, gap included', () => {
    const scrollTop = revealScrollTop({ laneTop: laneTop(0, 8), scrollTop: 0, viewHeight }) ?? 0
    const filmTop = scrollTop + viewHeight - BASE_HEIGHT
    expect(filmTop - (laneTop(0, 8) + LANE_HEIGHT)).toBe(LANE_GAP)
  })

  it('scrolls up to a lane hidden behind the scrub line', () => {
    expect(revealScrollTop({ laneTop: laneTop(7, 8), scrollTop: 3 * LANE_PITCH, viewHeight })).toBe(0)
  })
})

describe('whole seconds, for real edits', () => {
  it('pulls an end a second at a time from the fixed one', () => {
    expect(anchoredRange(2, 5.4, 20, true)).toEqual({ start: 2, end: 5 })
    expect(anchoredRange(2, 5.6, 20, true)).toEqual({ start: 2, end: 6 })
    expect(anchoredRange(8, 3.2, 20, true)).toEqual({ start: 3, end: 8 })
  })

  it('brings an anchor that is off the second onto it', () => {
    expect(anchoredRange(2.4, 6, 20, true)).toEqual({ start: 2, end: 6 })
    expect(anchoredRange(2.6, 6, 20, true)).toEqual({ start: 3, end: 6 })
  })

  it('never closes under one second, on either side of the anchor', () => {
    expect(anchoredRange(4, 4.2, 20, true)).toEqual({ start: 4, end: 5 })
    expect(anchoredRange(4, 3.8, 20, true)).toEqual({ start: 3, end: 4 })
  })

  it('stays inside the clip, whose last whole second is the furthest end', () => {
    expect(anchoredRange(10, 30, 12.5, true)).toEqual({ start: 10, end: 12 })
    expect(anchoredRange(3, -4, 12.5, true)).toEqual({ start: 0, end: 3 })
    // Against a wall the range opens the only way it can.
    expect(anchoredRange(12.4, 20, 12.5, true)).toEqual({ start: 11, end: 12 })
    expect(anchoredRange(0, -3, 12.5, true)).toEqual({ start: 0, end: 1 })
  })

  it('has no range on a clip under a second', () => {
    expect(anchoredRange(0, 0.5, 0.8, true)).toBeNull()
    expect(movedRange({ start: 0, end: 1 }, 0, 0.8, true)).toBeNull()
  })

  it('moves the whole draft a second at a time without changing its length', () => {
    const range = { start: 2, end: 5 }
    expect(movedRange(range, 4.4, 20, true)).toEqual({ start: 4, end: 7 })
    expect(movedRange(range, 4.6, 20, true)).toEqual({ start: 5, end: 8 })
  })

  it('stops the moved draft at both ends of the clip with its length intact', () => {
    const range = { start: 2, end: 5 }
    expect(movedRange(range, -3, 12.5, true)).toEqual({ start: 0, end: 3 })
    // The last whole second of a 12.5 second clip is 12.
    expect(movedRange(range, 11.7, 12.5, true)).toEqual({ start: 9, end: 12 })
  })

  it('leaves the usual tenth-of-a-second moves alone when it is off', () => {
    expect(movedRange({ start: 2, end: 5 }, 4.4, 20)).toEqual({ start: 4.4, end: 7.4 })
    expect(anchoredRange(2.4, 6, 20)).toEqual({ start: 2.4, end: 6.4 })
  })
})

describe('film tiles', () => {
  it('fits a whole number of tiles across the strip', () => {
    const layout = tileLayout(1000, 96)
    expect(layout.count).toBe(10)
    expect(layout.width).toBe(100)
  })

  it('always has one tile when there is any width', () => {
    expect(tileLayout(30, 96).count).toBe(1)
    expect(tileLayout(0, 96).count).toBe(0)
  })

  it('finds the tiles that show through a segment', () => {
    const layout = tileLayout(1000, 100)
    expect(tilesInSpan(0, 1000, layout)).toEqual({ first: 0, last: 9 })
    expect(tilesInSpan(250, 420, layout)).toEqual({ first: 2, last: 4 })
    expect(tilesInSpan(300, 400, layout)).toEqual({ first: 3, last: 3 })
  })

  it('has no tiles for an empty span', () => {
    const { first, last } = tilesInSpan(400, 400, tileLayout(1000, 100))
    expect(last).toBeLessThan(first)
  })

  it('picks the thumbnail whose slice of the clip a moment falls in', () => {
    expect(thumbnailAt(0, 12, 24)).toBe(0)
    expect(thumbnailAt(6.1, 12, 24)).toBe(12)
    expect(thumbnailAt(12, 12, 24)).toBe(23)
    expect(thumbnailAt(3, 12, 0)).toBe(-1)
  })

  it('gives a strip the frames of its own seconds, in order', () => {
    // Seconds 2 to 7 of a 12 second clip with one thumbnail a second, in five tiles.
    expect(tileThumbnails(2, 7, 5, 12, 12)).toEqual([2, 3, 4, 5, 6])
    // More tiles than thumbnails in the range: frames repeat.
    expect(tileThumbnails(2, 4, 4, 12, 12)).toEqual([2, 2, 3, 3])
  })

  it('has no frames before the thumbnails arrive', () => {
    expect(tileThumbnails(2, 7, 5, 12, 0)).toEqual([])
  })
})

describe('tooltipBox', () => {
  it('matches an anchor wider than the tooltip', () => {
    expect(tooltipBox(100, 500, 1000, 320)).toEqual({ left: 100, width: 500 })
  })

  it('centres on a thin anchor', () => {
    expect(tooltipBox(500, 20, 1000, 320)).toEqual({ left: 350, width: 320 })
  })

  it('stays inside the tracks and their gutters at either end', () => {
    expect(tooltipBox(0, 10, 1000, 320).left).toBe(-GUTTER)
    expect(tooltipBox(990, 10, 1000, 320).left).toBe(1000 + GUTTER - 320)
  })
})

describe('stripDensity', () => {
  it('shows less in the label tab as the strip narrows', () => {
    expect(stripDensity(200)).toBe('full')
    expect(stripDensity(60)).toBe('full')
    expect(stripDensity(59)).toBe('icon')
    expect(stripDensity(24)).toBe('icon')
    expect(stripDensity(23)).toBe('bare')
  })
})
