import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudioState } from '../../studio/store'
import type { Clip, EditLayer } from '../../studio/types'
import type { AppliedEditsState } from './AppliedEdits'

/*
  Server rendering reads a zustand store's initial state, not its current one.
  Reading the current state instead lets these tests set up a project and read
  the markup without a browser. Nothing plays or is measured here: this checks
  that each state of the viewer renders and says the right things.
*/
vi.mock('../../studio/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../studio/store')>()
  const useStudio = Object.assign(
    <T>(selector: (state: StudioState) => T) => selector(actual.useStudio.getState()),
    actual.useStudio,
  )
  return { ...actual, useStudio }
})

// The live store too, so a test can say a wallet is connected. Nothing here starts it or reaches a wallet.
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
const { Viewer } = await import('./Viewer')
const { WalkthroughPreview } = await import('./WalkthroughPreview')
const { AppliedEditsView } = await import('./AppliedEdits')
const { editName, numberedNewestFirst } = await import('./editList')
const { DEMO } = await import('../../studio/demo')

const CLIP: Clip = {
  id: 'clip_viewer',
  name: 'street.mp4',
  url: 'blob:street',
  duration: 12,
  width: 1920,
  height: 1080,
  thumbnails: [],
}

const studio = () => useStudio.getState()

/** A finished sample edit over seconds 2 to 7: a stand-in look that nobody made or paid for. */
const SAMPLE: EditLayer = (() => {
  const layer = liveLayer('sample_1', {}, { kind: 'relight' })
  delete layer.live
  return layer
})()

// An icon, if there is one. Tempered so it cannot run on past its own closing tag into a later element.
const ICON = '(?:<svg(?:(?!</svg>).)*</svg>)?'
/** A button carrying the given attribute whose content is the label, with or without icons around it. */
const button = (attribute: string, label: string) =>
  new RegExp(`<button[^>]*${attribute}[^>]*>${ICON}${label}${ICON}</button>`)
/** A toolbar tab: the word sits in its own span after the icon. */
const tab = (attribute: string, label: string) =>
  new RegExp(`<button[^>]*${attribute}[^>]*>${ICON}<span[^>]*>${label}</span></button>`)
const render = () => renderToStaticMarkup(createElement(Viewer))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('URL', { ...URL, revokeObjectURL: vi.fn() })
  studio().closeClip()
  useStudio.setState({ wallet: { connected: false, address: null, balanceUsd: 0 } })
  useLive.setState({ mode: 'demo' })
})

afterEach(() => {
  studio().closeClip()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the viewer', () => {
  it('invites a video and holds back what needs one', () => {
    const html = render()
    expect(html).toContain('Cut, relight and recast your video.')
    expect(html).toContain('Choose video')
    expect(html).toContain('accept="video/*"')
    expect(html).toMatch(button('', 'Try the sample video'))
    expect(html).toMatch(button('disabled=""', 'No edits yet'))
    expect(html).not.toContain('<video')
    // The view choice lives on the picture, and Export waits for a video.
    expect(html).not.toContain('aria-label="View"')
    expect(html).toMatch(button('disabled=""', 'Export'))
  })

  it('marks Edit as the current tab, with the other views one press away', () => {
    const html = render()
    expect(html).toMatch(tab('aria-current="page"', 'Edit'))
    expect(html).not.toMatch(tab('aria-current="page"', 'How it works'))
    expect(html).not.toMatch(tab('aria-current="page"', 'Shortcuts'))
    expect(html).toMatch(tab('', 'How it works'))
    expect(html).toMatch(tab('', 'Shortcuts'))
    // The shortcuts are a page of their own now, not a dialog waiting behind the button.
    expect(html).not.toMatch(tab('aria-haspopup="dialog"', 'Shortcuts'))
    expect(html).not.toContain('Keyboard shortcuts')
    expect(html).not.toContain('Cut at the playhead')
  })

  it('shows the original alone with a paint layer while the prompt tool is open', () => {
    studio().loadClip(CLIP)
    studio().setCompare('split')
    useStudio.setState({ layers: [SAMPLE] })
    studio().setPlayhead(4)
    expect(render()).toContain('filter:')

    studio().openTool('prompt')
    const html = render()
    // One picture, without the look of any edit, whatever view is chosen.
    expect(html.match(/<video/g)).toHaveLength(1)
    expect(html).not.toContain('filter:')
    expect(html).not.toMatch(/>(Input|Final)<\/span>/)
    expect(html).toContain(`100cqh * ${CLIP.width / CLIP.height})`)
    // The paint layer sits in the picture's own box, straight after the video.
    expect(html).toMatch(/<\/video><div class="absolute inset-0 cursor-none touch-none"><canvas[^>]*opacity-45[^>]*aria-hidden="true"/)
    expect(html).toContain('Paint over what should change')
    expect(html).toContain('With nothing painted, the edit applies to the whole picture.')
    // Nothing else floats over the picture while it is painted on.
    expect(html).not.toContain('aria-label="View"')
    expect(html).not.toContain('Placeholder look')
    // The chosen view was only set aside.
    expect(studio().compare).toBe('split')

    studio().closeTool()
    const after = render()
    expect(after.match(/<video/g)).toHaveLength(2)
    expect(after).not.toContain('<canvas')
    expect(after).toContain('aria-label="View"')
  })

  it('drops the hint at the first stroke and sizes the ring to the brush', () => {
    studio().loadClip(CLIP)
    studio().openTool('prompt')
    studio().setBrush({ size: 0.12, mode: 'paint' })
    const clean = render()
    expect(clean).toContain('Paint over what should change')
    expect(clean).toMatch(/<span[^>]*rounded-full border border-paper[^>]*style="width:12%"/)
    expect(clean).not.toContain('border-dashed')

    studio().addMaskStroke({ erase: false, size: 0.12, points: [0.2, 0.2, 0.6, 0.5] })
    studio().setBrush({ mode: 'erase' })
    const painted = render()
    expect(painted).not.toContain('Paint over what should change')
    expect(painted).toMatch(/<span[^>]*border-paper[^>]*border-dashed[^>]*style="width:12%"/)
  })

  it('keeps the paint layer off other tools and off the demo pill\'s place', () => {
    studio().loadDemo()
    studio().openTool('relight')
    expect(render()).not.toContain('<canvas')
    studio().openTool('prompt')
    const html = render()
    expect(html).toContain('<canvas')
    expect(html).not.toContain('Upload yours')
    expect(html.match(/<video/g)).toHaveLength(1)
  })

  it('shows the result alone, with the view choice floating on it', () => {
    studio().loadClip(CLIP)
    const html = render()
    expect(html.match(/<video/g)).toHaveLength(1)
    expect(html).not.toContain(' controls')
    expect(html).not.toContain('Choose video')
    expect(html).not.toContain('role="slider"')
    expect(html).not.toMatch(/>(Input|Final)<\/span>/)
    expect(html).toContain('role="radiogroup" aria-label="View"')
    expect(html).toMatch(button('role="radio" aria-checked="true"', 'Final'))
    expect(html).toMatch(button('role="radio" aria-checked="false"', 'Compare'))
    expect(html).toMatch(button('role="radio" aria-checked="false"', 'Split'))
  })

  it('lays the original over the result up to a divider in compare view', () => {
    studio().loadClip(CLIP)
    studio().setCompare('compare')
    studio().setSplitAt(0.25)
    const html = render()
    expect(html.match(/<video/g)).toHaveLength(2)
    expect(html).toContain('clip-path:inset(0 75% 0 0)')
    expect(html).toMatch(/role="slider"[^>]*aria-valuenow="25"/)
    expect(html).toMatch(/<span[^>]*bg-paper[^>]*left-3[^>]*>Input<\/span>/)
    expect(html).toMatch(/<span[^>]*bg-seed[^>]*right-3[^>]*>Final<\/span>/)
  })

  it('stacks the result over the original in split view, sized to fit both', () => {
    studio().loadClip(CLIP)
    const single = render()
    studio().setCompare('split')
    const html = render()
    expect(html.match(/<video/g)).toHaveLength(2)
    expect(html).not.toContain('role="slider"')
    expect(html).not.toContain('clip-path')
    // Final above, Input below.
    expect(html.indexOf('>Final</span>')).toBeGreaterThan(-1)
    expect(html.indexOf('>Input</span>')).toBeGreaterThan(html.indexOf('>Final</span>'))
    // Half the single picture's width-for-height, because two pictures share the height.
    const ratio = CLIP.width / CLIP.height
    expect(single).toContain(`100cqh * ${ratio})`)
    expect(html).toContain(`(100cqh - 2px) * ${ratio / 2})`)
  })

  it('follows a sample edit from rendering to the look on the picture', () => {
    studio().loadClip(CLIP)
    studio().setPlayhead(4)
    useStudio.setState({ layers: [{ ...SAMPLE, status: 'rendering', progress: 0.42 }] })

    const rendering = render()
    expect(rendering).toMatch(/<span class="shrink-0">Relight<\/span><span class="truncate text-ink-2">Rendering 42%<\/span>/)
    expect(rendering).toContain('animate-spin')
    expect(rendering).not.toContain('Placeholder look')
    expect(rendering).not.toContain('filter:')
    expect(rendering).toMatch(button('aria-expanded="false"', '1 edit'))

    useStudio.setState({ layers: [SAMPLE] })
    const ready = render()
    expect(ready).not.toContain('Rendering')
    expect(ready).toContain('Placeholder look')
    expect(ready).toContain('filter:sepia(0.45) brightness(1.12) saturate(1.2)')
    expect(ready).toMatch(new RegExp(`<li[^>]*bg-paper[^>]*>${ICON}<span[^>]*>Relight</span></li>`))
    // A sample is not a video: there is no second player for it.
    expect(ready).not.toContain('data-result')

    // In split view only the upper picture wears the look; the lower is the original.
    studio().setCompare('split')
    expect(render().match(/filter:sepia/g)).toHaveLength(1)

    // Away from the strip there is nothing to show.
    studio().setPlayhead(9)
    const away = render()
    expect(away).not.toContain('Placeholder look')
    expect(away).not.toContain('filter:')
  })

  it('shows how far along a video being read in is, in place of the picture', () => {
    studio().loadClip(CLIP)
    useStudio.setState({ layers: [SAMPLE] })
    studio().setOpening({ name: 'next.mp4', duration: 20, poster: null, progress: 0.5 })
    const html = render()
    expect(html).toContain('Preparing your video')
    expect(html).toMatch(/role="progressbar"[^>]*aria-valuemin="0"[^>]*aria-valuemax="100"[^>]*aria-valuenow="50"/)
    expect(html).toContain('width:50%')
    expect(html).not.toContain('<video')
    expect(html).not.toContain('aria-label="View"')
    // The edits and Export wait for the new video.
    expect(html).toMatch(button('disabled=""', '1 edit'))
    expect(html).toMatch(button('disabled=""', 'Export'))
  })

  it('reads in a first video without a picture behind it', () => {
    studio().setOpening({ name: 'first.mp4', duration: null, poster: null, progress: 0 })
    const html = render()
    expect(html).toContain('Preparing your video')
    expect(html).toMatch(/role="progressbar"[^>]*aria-valuenow="0"/)
    expect(html).not.toContain('Choose video')
  })
})

describe('real edits on the picture', () => {
  /** A delivered real edit over seconds 2 to 7, with its video here. */
  const delivered = (layer: Partial<EditLayer> = {}) => liveLayer('edit_1', { resultUrl: 'blob:result' }, { kind: 'relight', ...layer })
  const open = (layers: EditLayer[], playhead: number) => {
    studio().loadClip(CLIP)
    useStudio.setState({ layers })
    studio().setPlayhead(playhead)
  }
  const results = (html: string) => [...html.matchAll(/<video data-result="([^"]+)" src="([^"]+)"[^>]*>/g)]

  it('lays the edit\'s own video over the main one, silent, with no stand-in look and no note about one', () => {
    open([delivered()], 4)
    const html = render()
    const found = results(html)
    expect(found.map((match) => [match[1], match[2]])).toEqual([['edit_1', 'blob:result']])
    // Silent: the original's sound carries on from the main video. Clear until the sync has a frame to show.
    expect(found[0][0]).toMatch(/muted=""[^>]*playsInline=""[^>]*preload="auto"/)
    expect(found[0][0]).toContain('opacity-0')
    expect(found[0][0]).not.toContain(' controls')
    // Straight after the main video, in the same box.
    expect(html).toMatch(/<video src="blob:street"[^>]*><\/video><div class="pointer-events-none absolute inset-0" aria-hidden="true"><video data-result/)
    expect(html).not.toContain('filter:')
    expect(html).toMatch(new RegExp(`<li[^>]*bg-paper[^>]*>${ICON}<span[^>]*>Relight</span></li>`))
    expect(html).not.toContain('Placeholder look')
  })

  it('has the player ready a little before the playhead arrives, and none far from the edit', () => {
    open([delivered({ start: 6, end: 9, fullStart: 6, fullEnd: 9 })], 0)
    expect(results(render())).toHaveLength(0)
    studio().setPlayhead(4)
    expect(results(render())).toHaveLength(1)
    // Not yet under the playhead, so nothing says an edit is showing.
    expect(render()).not.toContain('aria-label="Edits at the playhead"')
    studio().setPlayhead(11)
    expect(results(render())).toHaveLength(0)
  })

  it('shows nothing of a hidden real edit', () => {
    open([delivered({ enabled: false })], 4)
    const html = render()
    expect(results(html)).toHaveLength(0)
    expect(html).not.toContain('aria-label="Edits at the playhead"')
  })

  it('keeps the original untouched on its side of the divider, over the result', () => {
    open([delivered()], 4)
    studio().setCompare('compare')
    studio().setSplitAt(0.25)
    const html = render()
    expect(html.match(/<video/g)).toHaveLength(3)
    // Main, then the result, then the original clipped to the left of the divider: later is on top.
    const main = html.indexOf('<video src="blob:street"')
    const result = html.indexOf('<video data-result')
    const original = html.indexOf('clip-path:inset(0 75% 0 0)')
    expect(main).toBeLessThan(result)
    expect(result).toBeLessThan(original)
    expect(html.slice(result, original)).toContain('src="blob:street"')
    expect(html).not.toContain('filter:')
  })

  it('puts the result in the upper picture of split view and leaves the lower one the original', () => {
    open([delivered()], 4)
    studio().setCompare('split')
    const html = render()
    expect(html.match(/<video/g)).toHaveLength(3)
    const upper = html.slice(0, html.indexOf('>Final</span>'))
    const lower = html.slice(html.indexOf('>Final</span>'), html.indexOf('>Input</span>'))
    expect(upper).toContain('data-result="edit_1"')
    expect(lower).not.toContain('data-result')
    expect(lower.match(/<video src="blob:street"/g)).toHaveLength(1)
  })

  it('names the phase of a real edit being made, over the untouched original', () => {
    const phases = [
      ['preparing', 'Preparing', true],
      ['uploading', 'Sending', true],
      ['queued', 'Queued', true],
      ['processing', 'Making the video', true],
      ['downloading', 'Downloading', true],
      ['kept', 'Paused', false],
      ['price-check', 'Price changed', false],
      ['no-answer', 'No answer', false],
    ] as const
    for (const [phase, words, busy] of phases) {
      open([liveLayer('edit_1', { phase }, { kind: 'relight', progress: 0.42 })], 4)
      const html = render()
      expect(html, phase).toContain(`<span class="shrink-0">Relight</span><span class="truncate text-ink-2">${words}</span>`)
      expect(html.includes('animate-spin'), phase).toBe(busy)
      // Never a made-up result for an edit that is being paid for, and never a made-up percentage.
      expect(html, phase).not.toContain('filter:')
      expect(html, phase).not.toContain('Placeholder look')
      expect(html, phase).not.toContain('data-result')
      expect(html, phase).not.toMatch(/\d+%</)
    }
    // Only over its own seconds.
    studio().setPlayhead(9)
    expect(render()).not.toContain('No answer')
  })

  it('puts nothing over the picture for a real edit that failed', () => {
    open([liveLayer('edit_1', { phase: 'failed', failure: { reason: 'Refused', charged: 'no' } }, { kind: 'relight' })], 4)
    const html = render()
    expect(html).not.toContain('Failed')
    expect(html).not.toContain('animate-spin')
    expect(html).not.toContain('filter:')
    expect(html).not.toContain('data-result')
  })

  it('keeps showing a finished edit under one still being made above it', () => {
    open([delivered(), liveLayer('edit_2', { phase: 'processing' }, { kind: 'location', track: 1 })], 4)
    const html = render()
    expect(results(html).map((match) => match[1])).toEqual(['edit_1'])
    expect(html).toContain('<span class="shrink-0">Change location</span><span class="truncate text-ink-2">Making the video</span>')
  })

  it('has no paint layer for the prompt tool once a wallet is connected, and keeps the chosen view', () => {
    open([delivered()], 4)
    studio().setCompare('split')
    studio().openTool('prompt')
    expect(render()).toContain('<canvas')
    expect(render()).not.toContain('data-result')

    useLive.setState({ mode: 'live' })
    const html = render()
    expect(html).not.toContain('<canvas')
    expect(html).not.toContain('Paint over what should change')
    // The stage is as it is with any other tool open: both pictures, the result on show, the view switch in reach.
    expect(html).toContain('data-result="edit_1"')
    expect(html).toContain('>Input</span>')
    expect(html).toContain('aria-label="View"')
  })

  it('says what real edits cost in the Export window, to the cent with the exact amount behind it', () => {
    open([delivered(), liveLayer('edit_2', { resultUrl: 'blob:two', priceUsdc: '159250' }, { track: 1 }), SAMPLE], 4)
    // Without a wallet there is no true figure to show, and the pretend one is not shown.
    useStudio.setState({ spentUsd: 4.5 })
    const before = render()
    expect(before).not.toContain('Spent on this video')
    expect(before).not.toContain('4.50')

    useLive.setState({ mode: 'live' })
    const html = render()
    expect(html).toMatch(/Spent on this video<\/dt><dd[^>]*><span title="0\.32175 USDC">\$0\.33<\/span>/)
    expect(html).not.toContain('4.50')
    expect(html).toMatch(/Edits<\/dt><dd[^>]*>3 edits</)
    expect(html).toMatch(/Ready to download<\/dt><dd[^>]*>2</)
    expect(html).toContain('Export cannot join the video and its edits into one file yet.')
  })
})

describe('the sample project', () => {
  it('opens on the trailer, result over original, with the demo pill in place of the view switch', () => {
    studio().loadDemo()
    const html = render()
    expect(html.match(/<video/g)).toHaveLength(2)
    expect(html.match(new RegExp(`src="${DEMO.url}"`, 'g'))).toHaveLength(2)
    expect(html).toContain('Sample video')
    expect(html).toMatch(button('', 'Upload yours'))
    expect(html).toContain('accept="video/*"')
    expect(html).not.toContain('aria-label="View"')
    expect(html).not.toContain('role="slider"')
    expect(html).not.toContain('Choose video')
    // Final above, Input below, in a frame sized for two 16:9 pictures.
    expect(html.indexOf('>Input</span>')).toBeGreaterThan(html.indexOf('>Final</span>'))
    expect(html).toContain(`(100cqh - 2px) * ${DEMO.width / DEMO.height / 2})`)
  })

  it('counts the demo edits on the toolbar and lets the demo be exported like any video', () => {
    studio().loadDemo()
    const html = render()
    expect(html).toMatch(button('aria-haspopup="dialog" aria-expanded="false"', '7 edits'))
    expect(html).not.toMatch(button('disabled=""', '7 edits'))
    // The list of them is a popover, put away until the button is pressed.
    expect(html).not.toContain('Applied edits')
    expect(html).not.toContain('role="dialog"')
    expect(html).not.toMatch(button('disabled=""', 'Export'))
    // The Export window says plainly that it cannot make one file, and offers no button that pretends to.
    expect(html).toContain(
      'Export cannot join the video and its edits into one file yet. To save a finished edit, download its video from the edits list.',
    )
    expect(html).not.toContain('Export MP4')
    expect(html).not.toContain('not connected yet')
    expect(html).toMatch(/Edits<\/dt><dd[^>]*>7 edits</)
    // Samples are not files, and without a wallet there is no true figure for what was spent.
    expect(html).toMatch(/Ready to download<\/dt><dd[^>]*>0</)
    expect(html).not.toContain('Spent on this video')
    expect(html).not.toMatch(/\$\d/)
  })

  it('shows the edits under the playhead as on any video', () => {
    studio().loadDemo()
    studio().setPlayhead(3)
    const html = render()
    expect(html).toMatch(new RegExp(`<li[^>]*bg-paper[^>]*>${ICON}<span[^>]*>Relight</span></li>`))
    expect(html).toContain('Placeholder look')
    // Only the upper picture, the result, wears the look.
    expect(html.match(/filter:sepia/g)).toHaveLength(1)
  })

  it('gives the view switch back once the user opens a video of their own', () => {
    studio().loadDemo()
    studio().loadClip(CLIP)
    const html = render()
    expect(html).toContain('aria-label="View"')
    expect(html).not.toContain('Sample video')
    expect(html).not.toContain('Upload yours')
  })
})

describe('the applied edits popover', () => {
  const LIST: AppliedEditsState = { ticked: [], versionsOf: null }
  const nothing = () => {}
  const props = (state: AppliedEditsState, onDownload: (layers: EditLayer[]) => void = nothing) => ({
    state,
    titleId: 'edits-title',
    onTick: nothing,
    onTickAll: nothing,
    onDownload,
    onVersions: nothing,
    onGoTo: nothing,
    onClose: nothing,
  })
  const popover = (state: AppliedEditsState) => renderToStaticMarkup(createElement(AppliedEditsView, props(state)))
  /** The header's box, which ticks every edit. */
  const pickAll = (html: string) => html.match(/<input[^>]*aria-label="Pick all edits to download"[^>]*>/)?.[0] ?? ''
  const blocks = (html: string) => html.split('<li ').slice(1)
  /** Three real edits of the user's own video, made one after another, with their videos here. */
  const realEdits = () => {
    studio().loadClip(CLIP)
    useStudio.setState({
      layers: [
        liveLayer('edit_1', { resultUrl: 'blob:one', priceUsdc: '162500' }, { kind: 'relight', createdAt: 1_000 }),
        liveLayer('edit_2', { resultUrl: 'blob:two', priceUsdc: '159250' }, { kind: 'prompt', track: 1, createdAt: 2_000 }),
        liveLayer(
          'edit_3',
          { resultUrl: 'blob:three', priceUsdc: '90000' },
          { kind: 'location', track: 2, start: 8, end: 11, fullStart: 8, fullEnd: 11, createdAt: 3_000 },
        ),
      ],
    })
  }

  it('lists the sample edits newest first, each with its seconds, name, number and picture', () => {
    studio().loadDemo()
    const html = popover(LIST)
    expect(html).toContain('<h2 id="edits-title"')
    expect(html).toContain('Applied edits')

    const edits = numberedNewestFirst(studio().layers)
    expect(edits.map((edit) => edit.number)).toEqual([7, 6, 5, 4, 3, 2, 1])
    const rows = blocks(html)
    expect(rows).toHaveLength(7)
    edits.forEach((edit, index) => {
      const name = editName(edit)
      expect(rows[index]).toContain(`<span class="truncate">${name}</span>`)
      expect(rows[index]).toContain(`aria-label="Pick ${name} to download"`)
      expect(rows[index]).toContain(`aria-label="Download ${name}"`)
      expect(rows[index]).toContain(`aria-label="Go to ${name}"`)
      expect(rows[index]).toMatch(new RegExp(`<button[^>]*aria-label="History of ${name}"[^>]*>${ICON}History</button>`))
      expect(rows[index]).toMatch(/\d\d:\d\d to \d\d:\d\d/)
      // A frame of the trailer with the edit's stand-in look on it.
      expect(rows[index]).toMatch(/<img src="[^"]+"[^>]*style="filter:[^"]+"/)
    })
    // Nothing is ticked, hidden, rendering or failed.
    expect(pickAll(html)).toContain('data-state="unchecked"')
    expect(html).not.toContain('checked=""')
    expect(html).not.toMatch(/Hidden|Rendering|Failed/)
  })

  it('labels every sample edit "Sample" where a price and a seller would be, and offers no download of one', () => {
    studio().loadDemo()
    const html = popover(LIST)
    for (const [index, row] of blocks(html).entries()) {
      const { layer } = numberedNewestFirst(studio().layers)[index]
      expect(row).toMatch(/<span class="[^"]*rounded-full[^"]*">Sample<\/span>/)
      expect(row).not.toMatch(/USDC|\$|Paid|Price/)
      expect(row).not.toContain(layer.sellerName)
      expect(row).not.toContain(layer.modelName)
      expect(row).toMatch(/<input[^>]*aria-label="Pick [^"]+ to download"[^>]*disabled=""/)
      expect(row).toMatch(/<button[^>]*aria-label="Download [^"]+"[^>]*disabled=""/)
    }
    expect(pickAll(html)).toContain('disabled=""')
    expect(html).toMatch(button('disabled=""', 'Download all'))
    // Why, in one line above the button.
    expect(html).toContain('>Sample edits are placeholder looks, so there is no video to download.</p>')
    expect(html.indexOf('Sample edits are placeholder looks')).toBeLessThan(html.indexOf('Download all'))
    expect(html).not.toContain('not connected')
  })

  it('shows what a real edit cost, who sold it and with which model, and a frame of its own video', () => {
    realEdits()
    const html = popover(LIST)
    const rows = blocks(html)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('<span class="truncate">Change location 3</span>')
    expect(rows[0]).toMatch(/<span class="[^"]*">Paid 0\.09 USDC<\/span>/)
    expect(rows[1]).toMatch(/<span class="[^"]*">Paid 0\.15925 USDC<\/span>/)
    expect(rows[2]).toMatch(/<span class="[^"]*">Paid 0\.1625 USDC<\/span>/)
    for (const row of rows) {
      expect(row).toMatch(
        /<span class="truncate" title="Example Seller A, Example Video To Video">Example Seller A, Example Video To Video<\/span>/,
      )
      expect(row).not.toContain('Sample')
      // Its own video at the middle of the edit, silent, loading no more than a frame needs. Never a stand-in look.
      expect(row).toMatch(/<video src="blob:[a-z]+#t=[\d.]+" muted="" playsInline="" preload="metadata"[^>]*aria-hidden="true"/)
      expect(row).not.toContain('filter:')
      expect(row).not.toMatch(/<(input|button)[^>]*disabled=""/)
    }
    // Seconds 8 to 11 of the clip are seconds 0 to 3 of the video.
    expect(rows[0]).toContain('src="blob:three#t=1.50"')
    expect(html).toMatch(button('', 'Download all'))
    expect(html).not.toContain('there is no video to download')
    expect(html).not.toContain('No edit is ready')
  })

  it('shows some edits ticked as a mixed header box and counts them on the footer button', () => {
    realEdits()
    const ids = studio().layers.map((layer) => layer.id)

    const one = popover({ ...LIST, ticked: [ids[0]] })
    expect(pickAll(one)).toContain('data-state="mixed"')
    expect(one.match(/checked=""/g)).toHaveLength(1)
    expect(one).toMatch(button('', 'Download 1 edit'))

    const two = popover({ ...LIST, ticked: ids.slice(0, 2) })
    expect(pickAll(two)).toContain('data-state="mixed"')
    expect(pickAll(two)).not.toContain('checked=""')
    expect(two.match(/checked=""/g)).toHaveLength(2)
    expect(two).toMatch(button('', 'Download 2 edits'))

    const all = popover({ ...LIST, ticked: ids })
    expect(pickAll(all)).toContain('data-state="checked"')
    expect(all.match(/checked=""/g)).toHaveLength(4)
    expect(all).toMatch(button('', 'Download all'))
  })

  it('hands the footer button the ticked edits, or every one that can be saved, and a row\'s button its own edit', () => {
    interface Node {
      type?: unknown
      props?: { children?: unknown; onClick?: () => void; onDownload?: () => void; edit?: { layer: EditLayer } }
    }
    const walk = (node: unknown): Node[] => {
      if (Array.isArray(node)) return node.flatMap(walk)
      if (typeof node !== 'object' || node === null) return []
      const element = node as Node
      return element.props ? [element, ...walk(element.props.children)] : []
    }
    realEdits()
    // A sample among them, which no press may hand over.
    useStudio.setState({ layers: [...studio().layers, SAMPLE] })
    const press = (state: AppliedEditsState) => {
      const asked: string[][] = []
      // The view only reads the store (mocked above to a plain function), so it can be called without rendering.
      const nodes = walk(AppliedEditsView(props(state, (layers) => asked.push(layers.map((layer) => layer.id)))))
      const footer = nodes.filter((node) => node.type === 'button' && node.props?.onClick).at(-1)!
      footer.props!.onClick!()
      return { asked, rows: nodes.filter((node) => node.props?.edit && node.props.onDownload) }
    }

    expect(press(LIST).asked).toEqual([['edit_1', 'edit_2', 'edit_3']])
    expect(press({ ...LIST, ticked: ['edit_2'] }).asked).toEqual([['edit_2']])
    expect(press({ ...LIST, ticked: ['edit_1', 'edit_2', 'edit_3'] }).asked).toEqual([['edit_1', 'edit_2', 'edit_3']])

    const { asked, rows } = press(LIST)
    expect(rows).toHaveLength(4)
    const second = rows.find((row) => row.props!.edit!.layer.id === 'edit_2')!
    second.props!.onDownload!()
    expect(asked.at(-1)).toEqual(['edit_2'])
  })

  it('holds back the download of a real edit that is still being made, and names its phase', () => {
    studio().loadClip(CLIP)
    useStudio.setState({
      layers: [liveLayer('edit_1', { phase: 'processing', priceUsdc: '162500' }, { kind: 'relight', progress: 0.42 })],
    })

    const making = popover({ ...LIST, ticked: ['edit_1'] })
    expect(making).toContain('00:02 to 00:07')
    expect(making).toContain('>Making the video</span>')
    expect(making).not.toMatch(/\d+%/)
    // Not paid yet: the figure is what it will cost.
    expect(making).toMatch(/<span class="[^"]*">Price 0\.1625 USDC<\/span>/)
    expect(making).toMatch(/<input[^>]*aria-label="Pick Relight 1 to download"[^>]*disabled=""/)
    expect(making).toMatch(/<button[^>]*aria-label="Download Relight 1"[^>]*disabled=""/)
    // Nothing can be downloaded yet, so nothing counts as ticked and the footer waits too, saying why.
    expect(making).not.toContain('checked=""')
    expect(pickAll(making)).toContain('disabled=""')
    expect(making).toMatch(button('disabled=""', 'Download all'))
    expect(making).toContain('>No edit is ready to download yet. An edit can be downloaded once its video has arrived.</p>')
    // The clip has no film-strip frames, so the tile shows the tool's icon in place of a picture.
    expect(making).not.toContain('<img')
    expect(making).not.toContain('<video')
  })

  it('never puts a stand-in look on the picture of a real edit that has no video yet', () => {
    studio().loadClip({ ...CLIP, thumbnails: ['data:image/jpeg;base64,AAAA'] })
    useStudio.setState({ layers: [liveLayer('edit_1', { phase: 'queued' }, { kind: 'relight' })] })
    const html = popover(LIST)
    expect(html).toMatch(/<img src="data:image\/jpeg;base64,AAAA" alt="" draggable="false" class="[^"]*"\/>/)
    expect(html).not.toContain('filter:')
  })

  it('says why a real edit failed and whether it was charged', () => {
    studio().loadClip(CLIP)
    const failure = { reason: 'The seller ran out of time', charged: 'no' as const }
    useStudio.setState({ layers: [liveLayer('edit_1', { phase: 'failed', failure }, { kind: 'relight' })] })
    const failed = popover(LIST)
    expect(failed).toMatch(/<span class="font-medium text-danger">Failed<\/span>/)
    expect(failed).toContain('>The seller ran out of time. Nothing was charged.</p>')
    expect(failed).toMatch(/<button[^>]*aria-label="Download Relight 1"[^>]*disabled=""/)
    expect(failed).not.toContain('Paid')

    const unknown = { reason: 'No answer came back', charged: 'unknown' as const }
    useStudio.setState({ layers: [liveLayer('edit_1', { phase: 'no-answer', failure: unknown }, { kind: 'relight' })] })
    const unanswered = popover(LIST)
    expect(unanswered).toContain('>No answer</span>')
    expect(unanswered).toContain('>No answer came back. It is not known whether it was charged. Check your deposit.</p>')
  })

  it('dims a hidden edit and says so beside its seconds, and still lets it be downloaded', () => {
    realEdits()
    useStudio.setState({ layers: studio().layers.slice(0, 1) })
    const shown = popover(LIST)
    expect(shown).not.toContain('Hidden')
    expect(shown).not.toContain('opacity-50')

    studio().toggleLayer('edit_1')
    const hidden = popover(LIST)
    expect(hidden).toMatch(/<span class="text-white\/50 opacity-50">00:02 to 00:07<\/span><span[^>]*>Hidden<\/span>/)
    expect(hidden).toMatch(/<button[^>]*opacity-50[^>]*aria-label="Go to Relight 1"/)
    expect(hidden).not.toMatch(/<button[^>]*aria-label="Download Relight 1"[^>]*disabled=""/)
    expect(hidden).toMatch(button('', 'Download all'))
  })

  it('opens an edit\'s one version in place of the list, with a way back', () => {
    studio().loadDemo()
    const [newest] = numberedNewestFirst(studio().layers)
    const html = popover({ ...LIST, versionsOf: newest.layer.id })
    expect(blocks(html)).toHaveLength(0)
    expect(html).not.toContain('<ul')
    expect(html).toContain('aria-label="Back to applied edits"')
    expect(html).toContain(`<span class="truncate">${editName(newest)}</span>`)
    expect(html.match(/Version \d/g)).toEqual(['Version 1'])
    expect(html).toContain('>Current</span>')
    // The header and footer stay; the box that ticks the list goes with the list.
    expect(html).toContain('Applied edits')
    expect(html).toContain('aria-label="Close"')
    expect(pickAll(html)).toBe('')
    expect(html).toContain('Download all')
  })

  it('says a sample edit is a sample, and invents no time, model, seller, price or sound for it', () => {
    studio().loadDemo()
    const [newest] = numberedNewestFirst(studio().layers)
    const html = popover({ ...LIST, versionsOf: newest.layer.id })
    expect(html).toContain('Came with the sample project')
    expect(html).not.toContain('<time')
    expect(html).toMatch(/<span class="[^"]*rounded-full[^"]*">Sample<\/span>/)
    expect(html).toContain('A placeholder look laid over the video to show what this tool does. Nothing was made or paid for.')
    expect(html).not.toContain('<dl')
    expect(html).not.toMatch(/Model|Seller|Paid|Price|USDC|\$/)
    expect(html).not.toContain(newest.layer.sellerName)
    expect(html).not.toContain('Plays with the original sound')
    expect(html).not.toContain('the demo')
  })

  it('says when a real edit was made, what was paid, to whom, and that it plays with the original sound', () => {
    realEdits()
    const made = new Date(2026, 11, 24, 15, 4, 5).getTime()
    useStudio.setState({ layers: [{ ...studio().layers[0], createdAt: made }] })
    const html = popover({ ...LIST, versionsOf: 'edit_1' })
    expect(html).toMatch(/Made at <time dateTime="[^"]+">[^<]*04[^<]*05[^<]*<\/time>/)
    expect(html).not.toContain('Came with')
    expect(html).toMatch(/Model<\/dt><dd[^>]*>Example Video To Video</)
    expect(html).toMatch(/Seller<\/dt><dd[^>]*>Example Seller A</)
    expect(html).toMatch(/Quality<\/dt><dd[^>]*>480p</)
    expect(html).toMatch(/Paid<\/dt><dd[^>]*>0\.1625 USDC</)
    expect(html).not.toContain('Price')
    expect(html).not.toContain('Sample')
    // One quiet line, after the facts.
    expect(html).toMatch(/<\/dl><p class="[^"]*text-white\/50[^"]*">Plays with the original sound<\/p>/)
  })

  it('calls an unfinished real edit\'s figure a price, and gives a failed one its reason in place of the line about sound', () => {
    studio().loadClip(CLIP)
    useStudio.setState({ layers: [liveLayer('edit_1', { phase: 'downloading' })] })
    const coming = popover({ ...LIST, versionsOf: 'edit_1' })
    expect(coming).toMatch(/Price<\/dt><dd[^>]*>0\.1625 USDC</)
    expect(coming).not.toContain('Paid')
    expect(coming).toContain('Plays with the original sound')

    const failure = { reason: 'The seller refused the prompt.', charged: 'yes' as const }
    useStudio.setState({ layers: [liveLayer('edit_1', { phase: 'failed', failure })] })
    const failed = popover({ ...LIST, versionsOf: 'edit_1' })
    expect(failed).toContain('>The seller refused the prompt. It was charged.</p>')
    expect(failed).not.toContain('Plays with the original sound')
  })

  it('goes back to the list when the edit whose version was open is gone', () => {
    studio().loadDemo()
    const html = popover({ ...LIST, versionsOf: 'edit_that_was_removed' })
    expect(blocks(html)).toHaveLength(7)
    expect(html).not.toContain('Version 1')
  })
})

describe('the walkthrough', () => {
  it('takes over the stage and puts the editor\'s controls away', () => {
    studio().setStageView('how-it-works')
    const html = render()
    expect(html).toMatch(/<h1[^>]*>How it works<\/h1>/)
    expect(html).toMatch(tab('aria-current="page"', 'How it works'))
    expect(html).not.toMatch(tab('aria-current="page"', 'Edit'))
    for (const text of [
      'Open a video',
      'It opens in this browser tab. Only the seconds you edit are sent to a seller.',
      'Add edits to a selection',
      'Pick the seconds, choose a tool, see the exact price first. Connect a wallet to make real edits.',
      'Compare and download',
      'Check the result against the original, then download your edits.',
    ]) {
      expect(html).toContain(text)
    }
    // Nothing here says an edit is pretend, promises that nothing leaves the browser, or offers an export that is not built.
    expect(html).not.toMatch(/pretend|demo wallet|Nothing is uploaded|then export/i)
    expect(html).toMatch(/>Next<\/span><svg/)
    expect(html.match(/aria-current="step"/g)).toHaveLength(1)
    expect(html).not.toContain('Cut, relight and recast your video.')
    expect(html).not.toContain('Export')
    expect(html).not.toContain('aria-label="Undo"')
    expect(html).not.toContain('No edits yet')
    // Still within reach from the tabs.
    expect(html).toContain('Shortcuts')
  })

  it('always shows the example video, whatever is open in the editor', () => {
    studio().setStageView('how-it-works')
    const bare = render()

    studio().loadClip({ ...CLIP, thumbnails: ['data:image/jpeg;base64,AAAA'] })
    studio().setStageView('how-it-works')
    const withClip = render()

    for (const html of [bare, withClip]) {
      expect(html.match(/<video/g)).toHaveLength(1)
      expect(html).toContain(`src="${DEMO.url}"`)
      expect(html).toContain(`poster="${DEMO.posterUrl}"`)
      expect(html).not.toContain(CLIP.url)
      expect(html).not.toContain('data:image/jpeg')
      expect(html).not.toContain('aria-label="View"')
    }
  })
})

describe('the shortcuts page', () => {
  const page = () => {
    studio().setStageView('shortcuts')
    return render()
  }
  /** The row for a shortcut, from its opening tag to the end of its keys. */
  const row = (html: string, description: string) =>
    html.match(new RegExp(`<div tabindex="0"(?:(?!</dd>).)*<dt[^>]*>${description}</dt>(?:(?!</dd>).)*</dd>`))?.[0] ?? ''
  /** The names on a row's keycaps, with "or" where it stands between alternatives. */
  const keysIn = (rowHtml: string) =>
    [...rowHtml.matchAll(/<kbd[^>]*>(?:(?!<\/kbd>).)*<\/kbd>|>or<\/span>/g)].map((match) =>
      match[0] === '>or</span>' ? 'or' : match[0].replace(/<svg(?:(?!<\/svg>).)*<\/svg>/g, '').replace(/<[^>]+>/g, ''),
    )

  it('takes over the stage and puts the editor\'s controls away', () => {
    studio().loadDemo()
    const html = page()
    expect(html).toMatch(/<h1[^>]*>Keyboard shortcuts<\/h1>/)
    expect(html).toMatch(tab('aria-current="page"', 'Shortcuts'))
    expect(html).not.toMatch(tab('aria-current="page"', 'Edit'))
    expect(html).not.toMatch(tab('aria-current="page"', 'How it works'))
    expect(html).not.toContain('<video')
    expect(html).not.toContain('<dialog')
    expect(html).not.toContain('Export')
    expect(html).not.toContain('aria-label="Undo"')
    expect(html).not.toContain('7 edits')
    expect(html).toContain('Nothing happens to your video while this page is open.')
    expect(html).toMatch(/<button[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)<span[^>]*>Back to editing<\/span><\/button>/)
  })

  it('lists every shortcut under its group, in the groups\' order', () => {
    const html = page()
    const titles = [...html.matchAll(/<h2 id="shortcuts-([a-z]+)"[^>]*>([^<]+)<\/h2>/g)].map((match) => [match[1], match[2]])
    expect(titles).toEqual([
      ['playback', 'Playback'],
      ['editing', 'Editing'],
      ['painting', 'Painting in Edit with prompt'],
    ])
    expect(html.match(/<section aria-labelledby="shortcuts-/g)).toHaveLength(3)
    // Sixteen rows, each one reachable with Tab.
    expect(html.match(/<div tabindex="0"/g)).toHaveLength(16)

    const sections = html.split('<section aria-labelledby').slice(1)
    const described = (section: string) => [...section.matchAll(/<dt[^>]*>([^<]+)<\/dt>/g)].map((match) => match[1])
    expect(described(sections[0])).toEqual([
      'Play or pause',
      'Move back 0.1 seconds',
      'Move forward 0.1 seconds',
      'Move back 1 second',
      'Move forward 1 second',
      'Go to the start',
      'Go to the end',
    ])
    expect(described(sections[1])).toEqual([
      'Cut at the playhead',
      'Undo',
      'Redo',
      'Remove the selected edit',
      'Close what is open, or clear the selection',
    ])
    expect(described(sections[2])).toEqual(['Paint', 'Erase', 'Make the brush smaller', 'Make the brush larger'])
    // The note about undo belongs to the painting keys only.
    expect(html.match(/Undo takes back the last stroke first\./g)).toHaveLength(1)
    expect(sections[2]).toContain('Undo takes back the last stroke first.')
  })

  it('leaves the painting keys off once a wallet is connected, since a real edit takes no painted area', () => {
    useLive.setState({ mode: 'live' })
    const html = page()
    const titles = [...html.matchAll(/<h2 id="shortcuts-([a-z]+)"[^>]*>/g)].map((match) => match[1])
    expect(titles).toEqual(['playback', 'editing'])
    expect(html.match(/<div tabindex="0"/g)).toHaveLength(12)
    expect(html).not.toContain('Painting in Edit with prompt')
    expect(html).not.toContain('Make the brush smaller')
    expect(html).not.toContain('Undo takes back the last stroke first.')
  })

  it('prints each row\'s keys as keycaps, for a system whose modifier is Ctrl', () => {
    const html = page()
    expect(keysIn(row(html, 'Play or pause'))).toEqual(['Space'])
    expect(keysIn(row(html, 'Move back 1 second'))).toEqual(['Shift', 'Left arrow'])
    expect(keysIn(row(html, 'Undo'))).toEqual(['Ctrl', 'Z'])
    expect(keysIn(row(html, 'Redo'))).toEqual(['Ctrl', 'Shift', 'Z', 'or', 'Ctrl', 'Y'])
    expect(keysIn(row(html, 'Remove the selected edit'))).toEqual(['Delete', 'or', 'Backspace'])
    expect(keysIn(row(html, 'Make the brush smaller'))).toEqual(['['])
    expect(html).not.toContain('Cmd')
    // An arrow is drawn, with its name kept for screen readers.
    expect(row(html, 'Move back 0.1 seconds')).toMatch(/<kbd[^>]*>.*<svg.*<span class="sr-only">Left arrow<\/span>/)
  })

  it('draws a keyboard as decoration, resting on the first shortcut', () => {
    const html = page()
    const drawing = html.match(/<div aria-hidden="true"(?:(?!<h1).)*/)?.[0] ?? ''
    expect(drawing).not.toBe('')
    // Not part of the list: no keycap in it is text for a reader.
    expect(drawing).not.toContain('<kbd')
    for (const legend of ['Esc', 'Q', 'P', 'Home', 'End', 'Del', 'Shift', 'Ctrl', 'Space']) {
      expect(drawing, legend).toMatch(new RegExp(`<span class="relative inline-flex items-center">${legend}</span>`))
    }
    // One key lit: Space, for "Play or pause", which the caption under the keyboard names.
    expect(drawing.match(/text-seed/g)).toHaveLength(1)
    expect(drawing).toMatch(/text-seed[^>]*>(?:(?!text-ink-2).)*>Space<\/span>/)
    expect(drawing).toMatch(/<p[^>]*>Playback<\/p><p[^>]*>Play or pause<\/p>/)

    // In the list the same shortcut's row is lit, and only that one.
    const list = html.slice(html.indexOf('<h1'))
    expect(list.match(/bg-white\/\[0\.07\]/g)).toHaveLength(1)
    expect(row(html, 'Play or pause')).toContain('bg-white/[0.07]')
    expect(list.match(/<kbd[^>]*text-seed/g)).toHaveLength(1)
  })

  it('comes after a video being read in, like the walkthrough', () => {
    studio().loadDemo()
    studio().setStageView('shortcuts')
    studio().setOpening({ name: 'next.mp4', duration: 20, poster: null, progress: 0.5 })
    const html = render()
    expect(html).toContain('Preparing your video')
    expect(html).not.toMatch(/<h1[^>]*>Keyboard shortcuts<\/h1>/)
  })
})

describe('the walkthrough preview', () => {
  const preview = (step: number) => renderToStaticMarkup(createElement(WalkthroughPreview, { step }))
  const frame = (html: string, index: number) => html.split(`src="${DEMO.frames[index]}"`).length - 1

  it('is a silent, looping drawing hidden from assistive technology', () => {
    const html = preview(0)
    // Everything it draws is inside the one hidden element (React puts image preload hints ahead of it).
    expect(html.replace(/^(<link[^>]*>)*/, '')).toMatch(/^<div aria-hidden="true"/)
    expect(html).toMatch(/<\/div>$/)
    const video = html.match(/<video[^>]*>/)?.[0] ?? ''
    for (const attribute of ['loop=""', 'playsInline=""', 'autoPlay=""', 'preload="metadata"', 'tabindex="-1"']) {
      expect(video).toContain(attribute)
    }
    expect(video).not.toContain('controls')
  })

  it('shows the picture over a film strip of all twelve frames in step one', () => {
    const html = preview(0)
    expect(html.match(/<img/g)).toHaveLength(DEMO.frames.length)
    DEMO.frames.forEach((_, index) => expect(frame(html, index)).toBe(1))
    expect(html).not.toContain('ring-seed')
    expect(html).not.toContain('backdrop-filter')
  })

  it('lays two edits over the film in step two, one of them outlined', () => {
    const html = preview(1)
    expect(html).toContain('Relight')
    expect(html).toContain('Move camera')
    expect(html.match(/ring-seed/g)).toHaveLength(1)
    // Twelve film frames, plus four under Relight and three under Move camera, each wearing its edit's look.
    expect(html.match(/<img/g)).toHaveLength(DEMO.frames.length + 4 + 3)
    expect(html.match(/filter:sepia/g)).toHaveLength(4)
    expect(html.match(/filter:contrast/g)).toHaveLength(3)
    expect(html).not.toContain('backdrop-filter')
  })

  it('divides the picture between input and final in step three', () => {
    const html = preview(2)
    expect(html).toContain('backdrop-filter:sepia(0.45) brightness(1.12) saturate(1.2)')
    expect(html).toMatch(/>Input<\/span>/)
    expect(html).toMatch(/>Final<\/span>/)
    // The edits stay on the film, but none is singled out any more.
    expect(html).toContain('Relight')
    expect(html).not.toContain('ring-seed')
  })
})
