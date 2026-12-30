import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudioState } from '../../studio/store'
import type { Clip, EditLayer } from '../../studio/types'

/*
  Server rendering reads a zustand store's initial state, not its current one.
  Reading the current state instead lets these tests set up a project and look
  at the markup, without a browser. Widths are zero here (nothing is measured),
  so this checks names, labels, states and lanes, not positions along the clip.
*/
vi.mock('../../studio/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../studio/store')>()
  const useStudio = Object.assign(
    <T>(selector: (state: StudioState) => T) => selector(actual.useStudio.getState()),
    actual.useStudio,
  )
  return { ...actual, useStudio }
})

// The timeline's own hover store gets the same treatment, so a test can put the pointer on something.
vi.mock('./hover', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./hover')>()
  type HoverState = ReturnType<typeof actual.useTimelineHover.getState>
  const useTimelineHover = Object.assign(
    <T>(selector: (state: HoverState) => T) => selector(actual.useTimelineHover.getState()),
    actual.useTimelineHover,
  )
  return { ...actual, useTimelineHover }
})

// And the tip's store: in a test it starts as seen, since there is no browser storage to ask.
vi.mock('./coach', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./coach')>()
  type CoachState = ReturnType<typeof actual.useCoach.getState>
  const useCoach = Object.assign(
    <T>(selector: (state: CoachState) => T) => selector(actual.useCoach.getState()),
    actual.useCoach,
  )
  return { ...actual, useCoach }
})

// The live store too, so a test can say a real edit is under way. Nothing here starts it or reaches a wallet.
vi.mock('../../live', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../live')>()
  type LiveState = ReturnType<typeof actual.useLive.getState>
  const useLive = Object.assign(<T>(selector: (state: LiveState) => T) => selector(actual.useLive.getState()), {
    getState: actual.useLive.getState,
    setState: actual.useLive.setState,
    subscribe: actual.useLive.subscribe,
  })
  return { ...actual, useLive }
})

const { useStudio } = await import('../../studio/store')
const { useLive } = await import('../../live')
const { liveLayer } = await import('../../live/testLayer')
const { clearResultFrames, setResultFrames } = await import('./resultFrames')
const { getTool } = await import('../../studio/catalog')
const { useTimelineHover } = await import('./hover')
const { useCoach } = await import('./coach')
const { DraftStrip } = await import('./DraftStrip')
const { Lanes } = await import('./Lanes')
const { ScrubLine } = await import('./ScrubLine')
const { Timeline } = await import('./Timeline')
const { BASE_HEIGHT, FILM_HEIGHT, FLAG_WIDTH, LANE_PITCH, MIN_LANES, TRANSPORT_HEIGHT, laneTop } =
  await import('./geometry')

const clip: Clip = {
  id: 'clip_1',
  name: 'street.mp4',
  url: 'blob:street',
  duration: 12,
  width: 1920,
  height: 1080,
  thumbnails: [],
}

function layer(partial: Partial<EditLayer>): EditLayer {
  const merged: EditLayer = {
    id: 'edit_1',
    kind: 'relight',
    start: 2,
    end: 7,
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
    fullStart: 0,
    fullEnd: 0,
    ...partial,
  }
  // Unless a test says otherwise, an edit is untrimmed: it shows all the seconds it was rendered for.
  return { ...merged, fullStart: partial.fullStart ?? merged.start, fullEnd: partial.fullEnd ?? merged.end }
}

function render(): string {
  return renderToStaticMarkup(createElement(Timeline))
}

/** The words on the time flag. */
function flag(html: string): string | undefined {
  return /aria-label="Playhead"[^>]*>([^<]*)</.exec(html)?.[1]
}

beforeEach(() => {
  useStudio.setState({
    clip: null,
    opening: null,
    volume: 1,
    muted: false,
    cuts: [],
    layers: [],
    playhead: 0,
    playing: false,
    range: null,
    selectedLayerId: null,
    activeTool: null,
    zoom: 1,
  })
  useTimelineHover.setState({ target: null, trim: null })
  useCoach.setState({ seen: true })
  useStudio.setState({ wholeSeconds: false })
  useLive.setState({ jobOpen: false })
  clearResultFrames()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Timeline markup', () => {
  it('shows a quiet empty state with the transport disabled', () => {
    const html = render()
    expect(html).toContain('Open a video to start cutting.')
    expect(html).toMatch(/<button[^>]*aria-label="Play"[^>]*disabled/)
    expect(html).toMatch(/<button[^>]*disabled[^>]*>.*?Cut here<\/button>/)
    expect(html).not.toContain('role="slider"')
  })

  it('has one empty lane above the film when there are no edits, with or without a video', () => {
    const lane = /class="(relative )?rounded-strip bg-well"/g
    expect(render().match(lane)).toHaveLength(1)
    useStudio.setState({ clip })
    expect(render().match(lane)).toHaveLength(1)
  })

  it('names each strip by its tool and its seconds', () => {
    useStudio.setState({ clip, layers: [layer({})] })
    const html = render()
    expect(html).toContain('aria-label="Relight, 00:02 to 00:07"')
    expect(html).not.toContain('Open a video to start cutting.')
  })

  it('marks the selected strip and no other', () => {
    useStudio.setState({
      clip,
      layers: [layer({}), layer({ id: 'edit_2', kind: 'camera', start: 8, end: 10 })],
      selectedLayerId: 'edit_2',
    })
    const html = render()
    expect(html).toMatch(/aria-label="Move camera, 00:08 to 00:10"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/aria-label="Relight, 00:02 to 00:07"[^>]*aria-pressed="false"/)
  })

  it('shows progress on a rendering strip, marks a failed one, and dims a hidden one', () => {
    useStudio.setState({
      clip,
      layers: [
        layer({ status: 'rendering', progress: 0.42 }),
        layer({ id: 'edit_2', track: 1, status: 'failed' }),
        layer({ id: 'edit_3', track: 2, enabled: false }),
      ],
    })
    const html = render()
    expect(html).toContain('strip-rendering')
    expect(html).toContain('aria-description="Rendering, 42 percent"')
    expect(html).toMatch(/aria-description="Failed".*?bg-danger text-paper/)
    expect(html).toMatch(/aria-description="Hidden, left out of the result".*?transition-\[opacity,filter\] duration-\[120ms\] opacity-40/)
  })

  it('fills the selected strip’s tab with the accent and outlines it', () => {
    useStudio.setState({ clip, layers: [layer({})], selectedLayerId: 'edit_1' })
    const html = render()
    expect(html).toContain('bg-seed text-on-seed')
    expect(html).toContain('border-2 border-seed')
    useStudio.setState({ selectedLayerId: null })
    expect(render()).not.toContain('border-seed')
  })

  it('puts the highest lane first and lane 0 last, next to the film', () => {
    useStudio.setState({
      clip,
      layers: [layer({ kind: 'relight', track: 0 }), layer({ id: 'edit_2', kind: 'upscale', track: 1 })],
    })
    const html = render()
    expect(html.indexOf('aria-label="Upscale,')).toBeGreaterThan(-1)
    expect(html.indexOf('aria-label="Upscale,')).toBeLessThan(html.indexOf('aria-label="Relight,'))
  })

  it('draws each cut as a line through every lane', () => {
    const line = /class="pointer-events-none absolute inset-y-0 w-px bg-line"/g
    useStudio.setState({ clip })
    expect(render().match(line)).toBeNull()
    useStudio.setState({ cuts: [4, 9.5], layers: [layer({}), layer({ id: 'edit_2', track: 1 })] })
    // Two cuts in each of three lanes: the two in use and the spare above them.
    expect(render().match(line)).toHaveLength(6)
  })

  it('gives every cut a handle that says which cut it removes', () => {
    useStudio.setState({ clip, cuts: [4, 9.5] })
    const html = render()
    expect(html).toContain('aria-label="Remove cut at 00:04"')
    expect(html).toContain('aria-label="Remove cut at 00:09"')
  })

  it('draws the selection as a draft strip with its length, two ends and a way to clear it', () => {
    useStudio.setState({ clip, range: { start: 2, end: 7 } })
    const html = render()
    expect(html).toContain('aria-label="Selection, 5 seconds"')
    expect(html).toContain('aria-label="Clear selection"')
    expect(html).toContain('aria-label="Selection start"')
    expect(html).toContain('aria-label="Selection end"')
    expect(html).toContain('border-seed')
  })

  it('has no draft strip until seconds are picked', () => {
    useStudio.setState({ clip })
    const html = render()
    expect(html).not.toContain('Clear selection')
    expect(html).not.toContain('border-seed')
  })

  it('puts the draft in the first lane that is free for those seconds', () => {
    const top = (html: string) => /aria-label="Selection, [^"]*"[^>]*style="[^"]*top:(\d+)px/.exec(html)?.[1]
    // Free on the lowest lane: the draft goes there, under the spare lane.
    useStudio.setState({ clip, range: { start: 8, end: 10 }, layers: [layer({})] })
    expect(top(render())).toBe(String(laneTop(0, 2)))
    // Both lanes in use are taken over those seconds: it goes in the spare lane above them.
    useStudio.setState({
      range: { start: 3, end: 5 },
      layers: [layer({}), layer({ id: 'edit_2', track: 1 })],
    })
    const html = render()
    expect(top(html)).toBe(String(laneTop(2, 3)))
    expect(html.match(/class="relative rounded-strip bg-well"/g)).toHaveLength(3)
  })

  it('shows the playhead time on the flag and in the readout, in whole seconds while the clip is fitted', () => {
    useStudio.setState({ clip, playhead: 3.4 })
    const html = render()
    // The exact time is still there for anything reading the slider.
    expect(html).toMatch(/role="slider"[^>]*aria-label="Playhead"[^>]*aria-valuetext="00:03.4"/)
    expect(flag(html)).toBe('00:03')
    expect(html).toContain('00:03</span> / 00:12')
  })

  it('adds tenths to the readout once zoomed in, and never to the flag', () => {
    useStudio.setState({ clip, playhead: 3.4, zoom: 2 })
    const html = render()
    expect(html).toContain('00:03.4</span> / 00:12')
    expect(flag(html)).toBe('00:03')
  })

  it('keeps the flag centred on the playhead line at a fixed width, with nothing else on the scrub row', () => {
    useStudio.setState({ clip, playhead: 0 })
    const html = render()
    expect(html).toMatch(
      new RegExp(`aria-label="Playhead"[^>]*style="[^"]*left:-${FLAG_WIDTH / 2}px;width:${FLAG_WIDTH}px;height:26px"`),
    )
  })

  it('writes no times under the scrub line, at any scale', () => {
    for (const pxPerSecond of [20, 100, 400]) {
      const html = renderToStaticMarkup(
        createElement(ScrubLine, {
          duration: 12,
          pxPerSecond,
          contentWidth: 12 * pxPerSecond,
          contentRef: { current: null },
        }),
      )
      expect(html.replace(/<[^>]*>/g, '')).toBe('')
      expect(html).toContain('rounded-full bg-line-soft')
    }
  })

  it('switches the play button between Play and Pause', () => {
    useStudio.setState({ clip })
    expect(render()).toContain('aria-label="Play"')
    useStudio.setState({ playing: true })
    const html = render()
    expect(html).toContain('aria-label="Pause"')
    expect(html).not.toContain('aria-label="Play"')
  })

  it('offers to mute, with a volume slider that says the level', () => {
    useStudio.setState({ clip, volume: 0.8 })
    const html = render()
    expect(html).toContain('aria-label="Mute"')
    expect(html).toMatch(/<input[^>]*aria-label="Volume"[^>]*aria-valuetext="80%"[^>]*value="0.8"/)
  })

  it('shows zero and offers to unmute when muted, keeping the stored volume', () => {
    useStudio.setState({ clip, volume: 0.8, muted: true })
    const html = render()
    expect(html).toContain('aria-label="Unmute"')
    expect(html).not.toContain('aria-label="Mute"')
    expect(html).toMatch(/aria-label="Volume"[^>]*aria-valuetext="0%"[^>]*value="0"/)
    expect(useStudio.getState().volume).toBe(0.8)
  })

  it('keeps the volume slider out of sight until the control is hovered or focused', () => {
    useStudio.setState({ clip })
    expect(render()).toMatch(/class="[^"]*invisible opacity-0[^"]*"[^>]*>(?:(?!<\/section>).)*aria-label="Volume"/)
  })

  it('has no full screen button where the browser does not allow it', () => {
    useStudio.setState({ clip })
    const html = render()
    expect(html).not.toContain('Full screen')
    expect(html).not.toContain('aria-label="Fit"')
  })

  it('offers full screen where allowed, and the way out once in it', () => {
    useStudio.setState({ clip })
    vi.stubGlobal('document', { fullscreenEnabled: true, fullscreenElement: null })
    expect(render()).toContain('aria-label="Full screen"')
    vi.stubGlobal('document', { fullscreenEnabled: true, fullscreenElement: {} })
    const html = render()
    expect(html).toContain('aria-label="Exit full screen"')
    expect(html).not.toContain('aria-label="Full screen"')
  })

  it('shows only quiet placeholder shapes while a video is being read in', () => {
    const opening = { name: 'street.mp4', duration: null, poster: null, progress: 0.3 }
    for (const state of [{ opening }, { opening, clip }]) {
      useStudio.setState(state)
      const html = render()
      expect(html).toContain('animate-pulse')
      expect(html).toContain('motion-reduce:animate-none')
      expect(html).not.toContain('<button')
      expect(html).not.toContain('<input')
      expect(html).not.toContain('role="slider"')
      expect(html).not.toContain('Cut here')
      expect(html).not.toContain('Open a video to start cutting.')
      // Everything inside the section is one hidden block.
      expect(html).toMatch(/^<section[^>]*><div aria-hidden="true">/)
    }
  })

  it('is as tall while reading in as the timeline the video opens into', () => {
    // Same vertical budget: scrub line, gap, one lane, film and its foot.
    useStudio.setState({ opening: { name: 'a.mp4', duration: null, poster: null, progress: 0 } })
    const html = render()
    const budget = laneTop(MIN_LANES - 1, MIN_LANES) + MIN_LANES * LANE_PITCH
    expect(html).toContain(`padding-top:${budget}px`)
    expect(html).toContain(`height:${FILM_HEIGHT}px;margin-bottom:${BASE_HEIGHT - FILM_HEIGHT}px`)
    // The transport row is the same height in the placeholder, the empty state and with a video open.
    const row = `height:${TRANSPORT_HEIGHT}px;padding-top:`
    expect(html).toContain(row)
    useStudio.setState({ opening: null })
    expect(render()).toContain(row)
    useStudio.setState({ clip })
    expect(render()).toContain(row)
  })

  it('keeps a spare empty lane above the highest edit', () => {
    const lane = /class="relative rounded-strip bg-well"/g
    useStudio.setState({ clip, layers: [layer({})] })
    expect(render().match(lane)).toHaveLength(2)
    useStudio.setState({ layers: [layer({}), layer({ id: 'edit_2', track: 2 })] })
    expect(render().match(lane)).toHaveLength(4)
  })

  it('dims the film outside the focused seconds, and not at all with nothing in focus', () => {
    const veil = (html: string) => html.match(/bg-panel\/60 transition-opacity duration-\[120ms\] (opacity-\d+)/g)
    useStudio.setState({ clip, layers: [layer({})] })
    expect(veil(render())).toEqual([expect.stringContaining('opacity-0'), expect.stringContaining('opacity-0')])
    useStudio.setState({ selectedLayerId: 'edit_1' })
    expect(veil(render())).toEqual([expect.stringContaining('opacity-100'), expect.stringContaining('opacity-100')])
    useStudio.setState({ selectedLayerId: null, range: { start: 1, end: 3 } })
    expect(veil(render())?.[0]).toContain('opacity-100')
  })

  it('greys the film outside the draft while a tool is open, and leaves the draft’s seconds untinted', () => {
    useStudio.setState({ clip, range: { start: 1, end: 3 } })
    // Seconds picked with no tool open: dimmed around them, in colour, with the accent tint on the film.
    let html = render()
    expect(html).not.toContain('backdrop-grayscale')
    expect(html).toContain('border-y-2 border-seed')
    useStudio.setState({ activeTool: 'relight' })
    html = render()
    expect(html.match(/opacity-100 backdrop-grayscale/g)).toHaveLength(2)
    expect(html).not.toContain('border-y-2 border-seed')
  })

  it('shows the tip above the draft the first time an edit is composed, without taking the focus', () => {
    useCoach.setState({ seen: false })
    useStudio.setState({ clip, activeTool: 'relight', range: { start: 2, end: 4 } })
    const html = render()
    expect(html).toContain('role="note"')
    expect(html).toContain('Pick the seconds to change')
    expect(html).toContain('Only this part changes. Drag it to move, pull an end to resize.')
    expect(html).toContain('aria-label="Close tip"')
    expect(html).not.toMatch(/autofocus/i)
    // Its drawing moves, and holds still for people who ask for less motion.
    expect(html).toContain('@keyframes coach-pull')
    expect(html).toContain('motion-reduce:animate-none')
    // Outside the scroll box, which would cut it off.
    expect(html.indexOf('role="note"')).toBeGreaterThan(html.indexOf('aria-label="Selection end"'))
    expect(html).toMatch(/role="note"[^>]*style="left:8px;top:-\d+px;width:256px"/)
  })

  it('asks for whole seconds in the tip while real edits are on', () => {
    useCoach.setState({ seen: false })
    useStudio.setState({ clip, activeTool: 'relight', range: { start: 2, end: 4 }, wholeSeconds: true })
    const html = render()
    expect(html).toContain('Pick whole seconds to change')
    expect(html).not.toContain('Pick the seconds to change')
  })

  it('has no tip without a tool open, without seconds picked, or once it has been seen', () => {
    useCoach.setState({ seen: false })
    useStudio.setState({ clip, range: { start: 2, end: 4 } })
    expect(render()).not.toContain('role="note"')
    useStudio.setState({ activeTool: 'relight', range: null })
    expect(render()).not.toContain('role="note"')
    useStudio.setState({ range: { start: 2, end: 4 } })
    expect(render()).toContain('role="note"')
    useCoach.getState().dismiss()
    expect(render()).not.toContain('role="note"')
  })

  it('offers to add an effect to the piece of film under the pointer', () => {
    useStudio.setState({ clip, cuts: [4] })
    expect(render()).not.toContain('Add an effect')
    useTimelineHover.setState({ target: { kind: 'segment', start: 4, end: 12 } })
    const html = render()
    expect(html).toContain('aria-label="Add an effect to 00:04 to 00:12"')
    expect(html).toContain('Click to add an effect to this part of the clip')
  })

  it('names the film slot for the whole seconds a new edit would get', () => {
    useStudio.setState({ clip, cuts: [4.4] })
    useTimelineHover.setState({ target: { kind: 'segment', start: 0, end: 4.4 } })
    // 4.4 seconds rounds to 4.
    expect(render()).toContain('aria-label="Add an effect to 00:00 to 00:04"')
  })
})

/*
  The draft strip on its own, at scales that give it real widths.
*/
describe('Draft strip markup', () => {
  const draft = (pxPerSecond: number) =>
    renderToStaticMarkup(
      createElement(DraftStrip, {
        lanes: 1,
        duration: 12,
        pxPerSecond,
        contentWidth: 12 * pxPerSecond,
        contentRef: { current: null },
      }),
    )
  /** What is written in the middle of the strip, tags removed. */
  const words = (html: string) => html.replace(/<[^>]*>/g, '')
  /** Icons drawn, the clear button's cross included. */
  const icons = (html: string) => html.match(/<svg/g)?.length ?? 0

  it('is an accent outline around a dark middle, as tall as its lane, with an accent grip at each end', () => {
    useStudio.setState({ clip, activeTool: 'upscale', range: { start: 2, end: 4 } })
    const html = draft(100)
    expect(html).toMatch(/aria-label="Selection, 2 seconds"[^>]*rounded-\[10px\] border-2 border-seed bg-panel/)
    expect(html).toContain(`style="left:200px;width:200px;top:${laneTop(0, 1)}px;height:48px"`)
    expect(html).toMatch(/aria-label="Selection start"[^>]*bg-seed[^>]*left-0[^>]*style="width:8px"/)
    expect(html).toMatch(/aria-label="Selection end"[^>]*bg-seed[^>]*right-0[^>]*style="width:8px"/)
    // A short dark bar in the middle of each grip.
    expect(html.match(/rounded-full bg-on-seed/g)).toHaveLength(2)
  })

  it('names the tool and the length on a wide strip, the length dimmer', () => {
    useStudio.setState({ clip, activeTool: 'upscale', range: { start: 2, end: 4 } })
    const html = draft(100)
    expect(words(html)).toBe(`${getTool('upscale').label}2s`)
    expect(html).toContain('<span class="tnum shrink-0 text-paper/60">2s</span>')
    expect(icons(html)).toBe(2)
  })

  it('drops the length and lets the name be cut short as the strip narrows', () => {
    useStudio.setState({ clip, activeTool: 'swap-person', range: { start: 2, end: 3 } })
    // One second at 100px: room for the icon and some of the name.
    const html = draft(100)
    expect(words(html)).toBe(getTool('swap-person').label)
    expect(html).toContain(`<span class="truncate">${getTool('swap-person').label}</span>`)
    expect(icons(html)).toBe(2)
  })

  it('keeps only the icon on a narrow strip, and nothing on a sliver', () => {
    useStudio.setState({ clip, activeTool: 'swap-person', range: { start: 2, end: 3 } })
    expect(words(draft(50))).toBe('')
    expect(icons(draft(50))).toBe(2)
    // 20px: the grips are all there is, without their bars. Only the clear button's cross is drawn.
    const sliver = draft(20)
    expect(words(sliver)).toBe('')
    expect(icons(sliver)).toBe(1)
    expect(sliver).not.toContain('bg-on-seed')
  })

  it('says only the length when seconds are picked before any tool', () => {
    useStudio.setState({ clip, range: { start: 2, end: 7 } })
    expect(words(draft(100))).toBe('5 seconds')
    expect(words(draft(10))).toBe('5s')
    expect(icons(draft(100))).toBe(1)
  })
})

/*
  The lanes on their own, at a real scale: 100px a second, so widths, the eye
  button, the lit part of a strip and the add slot can be checked.
*/
describe('Lanes markup at 100px a second', () => {
  const SCALE = 100
  const lanes = (count: number) =>
    renderToStaticMarkup(
      createElement(Lanes, { lanes: count, pxPerSecond: SCALE, duration: 12, contentWidth: 12 * SCALE }),
    )
  /** The markup of one strip's wrapper, from its opening tag to the next strip or the end. */
  const strip = (html: string, name: string) => {
    const at = html.indexOf(`aria-label="${name}`)
    const from = html.lastIndexOf('<div class="absolute inset-y-0" style="left:', at)
    const next = html.indexOf('<div class="absolute inset-y-0" style="left:', at)
    return html.slice(from, next === -1 ? undefined : next)
  }

  it('places a strip by its seconds', () => {
    useStudio.setState({ clip, layers: [layer({})] })
    // Seconds 2 to 7, less a 2px gap shared with its neighbours.
    expect(lanes(2)).toContain('style="left:201px;width:498px"')
  })

  it('gives the selected strip two trim handles and an eye', () => {
    useStudio.setState({ clip, layers: [layer({ fullStart: 1, fullEnd: 9 })], selectedLayerId: 'edit_1' })
    const html = lanes(2)
    expect(html).toMatch(/role="slider"[^>]*aria-label="Edit start"[^>]*aria-valuemin="1"[^>]*aria-valuetext="00:02.0"/)
    expect(html).toMatch(/role="slider"[^>]*aria-label="Edit end"[^>]*aria-valuemax="9"[^>]*aria-valuetext="00:07.0"/)
    expect(html).toContain('aria-label="Hide edit"')
  })

  it('offers to show a hidden edit again', () => {
    useStudio.setState({ clip, layers: [layer({ enabled: false })], selectedLayerId: 'edit_1' })
    const html = lanes(2)
    expect(html).toContain('aria-label="Show edit"')
    expect(html).not.toContain('aria-label="Hide edit"')
  })

  it('has no handles or eye on a strip that is not selected, and no eye on a narrow one', () => {
    useStudio.setState({ clip, layers: [layer({})] })
    expect(lanes(2)).not.toContain('role="slider"')
    expect(lanes(2)).not.toContain('Hide edit')
    // Half a second is 48px: handles, but no room for the eye.
    useStudio.setState({ layers: [layer({ start: 2, end: 2.5 })], selectedLayerId: 'edit_1' })
    expect(lanes(2)).toContain('aria-label="Edit start"')
    expect(lanes(2)).not.toContain('Hide edit')
  })

  it('dims nothing while nothing is in focus', () => {
    useStudio.setState({ clip, layers: [layer({}), layer({ id: 'edit_2', kind: 'camera', start: 8, end: 10 })] })
    expect(lanes(2)).not.toContain('opacity-35')
  })

  it('dims strips outside the selected strip’s seconds and leaves the selected one bright', () => {
    useStudio.setState({
      clip,
      layers: [layer({}), layer({ id: 'edit_2', kind: 'camera', start: 8, end: 10 })],
      selectedLayerId: 'edit_1',
    })
    const html = lanes(2)
    expect(strip(html, 'Move camera')).toContain('opacity-35')
    expect(strip(html, 'Relight')).not.toContain('opacity-35')
  })

  it('lights only the part of a strip that lies under the selected seconds', () => {
    useStudio.setState({
      clip,
      layers: [layer({ track: 1 }), layer({ id: 'edit_2', kind: 'camera', start: 5, end: 10 })],
      selectedLayerId: 'edit_1',
    })
    const below = strip(lanes(3), 'Move camera')
    // Dim as a whole, with seconds 5 to 7 bright again on top: 200px from its own left edge, less the gap.
    expect(below).toContain('opacity-35')
    expect(below).toContain('style="left:0;width:199px"')
    expect(below).toContain('border border-dashed border-paper')
    // The bright copy carries the label a second time.
    expect(below.match(/>Move camera</g)).toHaveLength(2)
  })

  it('keeps a strip wholly under the selected seconds bright, with no second copy', () => {
    useStudio.setState({
      clip,
      layers: [layer({ track: 1 }), layer({ id: 'edit_2', kind: 'camera', start: 3, end: 6 })],
      selectedLayerId: 'edit_1',
    })
    const below = strip(lanes(3), 'Move camera')
    expect(below).not.toContain('opacity-35')
    expect(below.match(/>Move camera</g)).toHaveLength(1)
  })

  it('greys and fades the other edits while a tool is open, and lights the part under the draft', () => {
    useStudio.setState({
      clip,
      layers: [layer({}), layer({ id: 'edit_2', kind: 'camera', start: 8, end: 10 })],
      activeTool: 'upscale',
      range: { start: 5, end: 7 },
    })
    const html = lanes(3)
    // Wholly outside the draft's seconds.
    expect(strip(html, 'Move camera')).toContain('opacity-45 grayscale')
    // Seconds 2 to 7 against a draft over 5 to 7: grey as a whole, with the last two seconds lit on top.
    const under = strip(html, 'Relight')
    expect(under).toContain('opacity-45 grayscale')
    expect(under).toContain('style="left:299px;width:199px"')
    // The lit part belongs to the column: no outline of its own.
    expect(under).not.toContain('border-dashed')
    expect(html).not.toContain('opacity-35')
  })

  it('keeps the lit column on the draft while the pointer is on another edit', () => {
    useStudio.setState({
      clip,
      layers: [layer({}), layer({ id: 'edit_2', kind: 'camera', start: 8, end: 10 })],
      activeTool: 'upscale',
      range: { start: 2, end: 7 },
    })
    useTimelineHover.setState({ target: { kind: 'layer', id: 'edit_2' } })
    const html = lanes(3)
    expect(strip(html, 'Move camera')).toContain('opacity-45 grayscale')
    // Wholly under the draft: as bright as ever.
    expect(strip(html, 'Relight')).not.toContain('grayscale')
  })

  it('makes the strip under the pointer the focus, over the selected one', () => {
    useStudio.setState({
      clip,
      layers: [layer({}), layer({ id: 'edit_2', kind: 'camera', start: 8, end: 10 })],
      selectedLayerId: 'edit_1',
    })
    useTimelineHover.setState({ target: { kind: 'layer', id: 'edit_2' } })
    const html = lanes(2)
    expect(strip(html, 'Relight')).toContain('opacity-35')
    const hovered = strip(html, 'Move camera')
    expect(hovered).not.toContain('opacity-35')
    expect(hovered).toContain('border border-dashed border-paper')
  })

  it('shows the add slot in the free lane above the hovered strip, with its tooltip', () => {
    useStudio.setState({ clip, layers: [layer({})] })
    expect(lanes(2)).not.toContain('Add an effect')
    useTimelineHover.setState({ target: { kind: 'layer', id: 'edit_1' } })
    const html = lanes(2)
    expect(html).toContain('aria-label="Add an effect to 00:02 to 00:07"')
    expect(html).toContain('Click to add an effect to this part of the clip')
    // One lane up from the strip, starting a pixel left of it (the strip is inset by half its gap).
    expect(html).toMatch(/aria-label="Add an effect[^>]*style="left:-1px;top:-52px;width:500px;height:48px"/)
  })

  it('says an edit is already in progress on the slot while a real one is open, and keeps the slot', () => {
    useStudio.setState({ clip, layers: [layer({})] })
    useTimelineHover.setState({ target: { kind: 'layer', id: 'edit_1' } })
    useLive.setState({ jobOpen: true })
    const html = lanes(2)
    expect(html).toContain('aria-label="Add an effect to 00:02 to 00:07"')
    expect(html).toContain('An edit is already in progress')
    expect(html).not.toContain('Click to add an effect')
  })

  it('offers whole seconds on the slot while real edits are on', () => {
    useStudio.setState({ clip, layers: [layer({ start: 2.4, end: 6.4 })], wholeSeconds: true })
    useTimelineHover.setState({ target: { kind: 'layer', id: 'edit_1' } })
    expect(lanes(2)).toMatch(/aria-label="Add an effect to 00:02 to 00:06"[^>]*width:400px/)
  })

  it('skips a lane that is busy over those seconds', () => {
    useStudio.setState({
      clip,
      layers: [layer({}), layer({ id: 'edit_2', kind: 'camera', track: 1, start: 6, end: 9 })],
    })
    useTimelineHover.setState({ target: { kind: 'layer', id: 'edit_1' } })
    expect(lanes(3)).toMatch(/aria-label="Add an effect[^>]*top:-104px/)
  })

  it('names the slot for the whole seconds a new edit would get', () => {
    useStudio.setState({ clip, layers: [layer({ start: 2.3, end: 4.6 })] })
    useTimelineHover.setState({ target: { kind: 'layer', id: 'edit_1' } })
    // 2.3 seconds long rounds to 2: the slot covers 2.3 to 4.3.
    const html = lanes(2)
    expect(html).toContain('aria-label="Add an effect to 00:02 to 00:04"')
    expect(html).toMatch(/aria-label="Add an effect[^>]*width:200px/)
  })

  it('shows a dragged end at once, with the full rendered seconds ghosted behind', () => {
    useStudio.setState({ clip, layers: [layer({ fullStart: 1, fullEnd: 9 })], selectedLayerId: 'edit_1' })
    useTimelineHover.setState({ target: { kind: 'layer', id: 'edit_1' }, trim: { id: 'edit_1', start: 3, end: 7 } })
    const html = lanes(2)
    expect(html).toContain('style="left:301px;width:398px"')
    // The ghost runs from second 1 to second 9, measured from the strip's new left edge.
    expect(html).toContain('border border-dashed border-ink-3" style="left:-200px;width:798px"')
    expect(html).toMatch(/aria-label="Edit start"[^>]*aria-valuetext="00:03.0"/)
    // The store has not been told yet, and the slot stays out of the way.
    expect(useStudio.getState().layers[0].start).toBe(2)
    expect(html).not.toContain('Add an effect')
  })

  /** What is written on a strip's label tab. */
  const tab = (html: string) => /tracking-\[0\.2px\]">([^<]*)</.exec(html)?.[1]
  const withFrames = { ...clip, thumbnails: ['original-0', 'original-1', 'original-2', 'original-3'] }

  it('names the phase of a real edit under way, with moving light and no percentage', () => {
    const phases = [
      ['preparing', 'Preparing'],
      ['uploading', 'Sending'],
      ['queued', 'Queued'],
      ['processing', 'Making the video'],
      ['downloading', 'Downloading 1.3 MB'],
    ] as const
    for (const [phase, text] of phases) {
      useStudio.setState({ clip, layers: [liveLayer('edit_1', { phase, bytes: 1_300_000 }, { progress: 0.42 })] })
      const html = lanes(2)
      expect(tab(html)).toBe(text)
      expect(html).toContain(`aria-description="${text}"`)
      expect(html).toContain('strip-rendering')
      expect(html).not.toMatch(/%|42|Rendering/)
    }
  })

  it('keeps the percentage for a sample edit that pretends to render', () => {
    useStudio.setState({ clip, layers: [layer({ status: 'rendering', progress: 0.42 })] })
    const html = lanes(2)
    expect(tab(html)).toBe('Relight 42%')
    expect(html).toContain('strip-rendering')
  })

  it('marks a real edit that waits for an answer: no moving light, an attention mark, the state in words', () => {
    const failure = { reason: 'The page was closed while this edit was being made.', charged: 'no' as const }
    const phases = [
      ['kept', 'Paused', failure],
      ['price-check', 'Price changed', null],
      ['no-answer', 'No answer', failure],
    ] as const
    for (const [phase, text, why] of phases) {
      useStudio.setState({ clip, layers: [liveLayer('edit_1', { phase, failure: why })] })
      const html = lanes(2)
      expect(tab(html)).toBe(text)
      expect(html).toContain(`aria-description="${why ? `${text}. ${why.reason}` : text}"`)
      expect(html).not.toContain('strip-rendering')
      expect(html).toContain('lucide-circle-alert')
      // Still a strip to select: the tool panel holds what can be done about it.
      expect(html).toMatch(/<button[^>]*aria-pressed="false"/)
    }
  })

  it('has no attention mark on an edit that is moving or done', () => {
    useStudio.setState({ clip, layers: [liveLayer('edit_1', { phase: 'processing' })] })
    expect(lanes(2)).not.toContain('lucide-circle-alert')
    useStudio.setState({ layers: [liveLayer('edit_1')] })
    expect(lanes(2)).not.toContain('lucide-circle-alert')
  })

  it('leaves a failed real edit in place in the failure colour, with the reason and nothing to retry', () => {
    const failure = { reason: 'The seller refused the video. Nothing was charged.', charged: 'no' as const }
    useStudio.setState({ clip: withFrames, layers: [liveLayer('edit_1', { phase: 'failed', failure })] })
    const html = lanes(2)
    expect(tab(html)).toBe('Failed')
    expect(html).toContain('bg-danger text-paper')
    expect(html).toContain('aria-description="Failed. The seller refused the video. Nothing was charged."')
    expect(html).not.toContain('strip-rendering')
    // The frames are the original's, dimmed and untinted: the edit changed nothing.
    expect(html).toContain('opacity-45')
    expect(html).not.toContain('filter:')
    expect(html.match(/<button/g)).toHaveLength(1)
  })

  it('shows the original frames through the tool’s tint until a delivered edit’s own frames are read', () => {
    useStudio.setState({ clip: withFrames, layers: [liveLayer('edit_1', { resultUrl: 'blob:result' })] })
    const html = lanes(2)
    expect(tab(html)).toBe(getTool('prompt').label)
    expect(html).toContain('src="original-')
    expect(html).toContain('filter:')
    expect(html).not.toContain('strip-rendering')
  })

  it('shows the finished video’s frames on a delivered edit once they are read, untinted', () => {
    useStudio.setState({ clip: withFrames, layers: [liveLayer('edit_1', { resultUrl: 'blob:result' })] })
    setResultFrames('edit_1', ['result-0', 'result-1', 'result-2', 'result-3', 'result-4'])
    const html = lanes(2)
    expect(html).toContain('src="result-0"')
    expect(html).toContain('src="result-4"')
    expect(html).not.toContain('src="original-')
    expect(html).not.toContain('filter:')
  })

  it('finds a trimmed edit’s frames from the first second it was made for', () => {
    // Made for seconds 2 to 7, trimmed to its last two: only the end of the finished video shows.
    useStudio.setState({
      clip: withFrames,
      layers: [liveLayer('edit_1', { resultUrl: 'blob:result' }, { start: 5, end: 7, fullStart: 2, fullEnd: 7 })],
    })
    setResultFrames('edit_1', ['result-0', 'result-1', 'result-2', 'result-3', 'result-4'])
    const html = lanes(2)
    expect(html).not.toContain('src="result-0"')
    expect(html).not.toContain('src="result-2"')
    expect(html).toContain('src="result-4"')
  })

  it('keeps sample edits on the original frames whatever is in the cache', () => {
    useStudio.setState({ clip: withFrames, layers: [layer({})] })
    setResultFrames('edit_1', ['result-0'])
    expect(lanes(2)).not.toContain('src="result-0"')
  })
})
