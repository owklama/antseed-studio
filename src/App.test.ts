import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudioState } from './studio/store'
import type { Clip } from './studio/types'

/*
  Renders the whole room to markup in each of its main states, to catch a
  region that throws or loses its words when the project changes. Server
  rendering reads a zustand store's initial state, so the hook is swapped for
  one that reads the current state. Nothing is measured or played here: this
  checks that every state renders and says the right things, not how it looks.
*/
vi.mock('./studio/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./studio/store')>()
  const useStudio = Object.assign(
    <T>(selector: (state: StudioState) => T) => selector(actual.useStudio.getState()),
    actual.useStudio,
  )
  return { ...actual, useStudio }
})

// The page store is read the same way, so a test can show another page.
vi.mock('./app/page', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./app/page')>()
  type PageState = ReturnType<typeof actual.usePage.getState>
  const usePage = Object.assign(<T>(selector: (state: PageState) => T) => selector(actual.usePage.getState()), actual.usePage)
  return { ...actual, usePage }
})

// The editing room's keyboard shortcuts: only whether the room asks for them matters here.
vi.mock('./components/chrome/useShortcuts', () => ({ useShortcuts: vi.fn() }))

const { useStudio } = await import('./studio/store')
const { usePage } = await import('./app/page')
const { useShortcuts } = await import('./components/chrome/useShortcuts')
const { default: App } = await import('./App')
const { preloadPages } = await import('./app/pages')
// The pages' code is fetched on demand in a browser; here it is all fetched first, so one pass renders the page itself.
await preloadPages()

const CLIP: Clip = {
  id: 'clip_room',
  name: 'tea-house.mp4',
  url: 'blob:tea-house',
  duration: 15,
  width: 1920,
  height: 1080,
  thumbnails: [],
}

const studio = () => useStudio.getState()
const render = () => renderToStaticMarkup(createElement(App))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('URL', { ...URL, revokeObjectURL: vi.fn() })
  studio().closeClip()
  useStudio.setState({ wallet: { connected: false, address: null, balanceUsd: 0 } })
  usePage.setState({ page: 'edit', requestedModel: null })
  vi.mocked(useShortcuts).mockClear()
})

afterEach(() => {
  studio().closeClip()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the room', () => {
  it('invites a video when empty', () => {
    const html = render()
    expect(html).toContain('aria-label="Antseed Studio"')
    expect(html).toContain('Cut, relight and recast your video.')
    expect(html).toContain('Open a video to edit')
    expect(html).toContain('Open a video to start cutting.')
    expect(html).toContain('Connect wallet')
    // Nothing pretends to be a wallet any more.
    expect(html).not.toContain('Demo mode')
    expect(html).not.toContain('demo funds')
  })

  it('shows the video, every tool and the transport once a video is open', () => {
    studio().loadClip(CLIP)
    const html = render()
    expect(html).toContain('tea-house.mp4')
    for (const label of [
      'Edit with prompt',
      'Swap person',
      'Change location',
      'Relight',
      'Move camera',
      'Change angle',
      'Upscale',
      'Extend',
    ]) {
      expect(html).toContain(label)
    }
    expect(html).toContain('Cut here')
    expect(html).toContain('Export')
    expect(html).not.toContain('Cut, relight and recast your video.')
  })

  it('asks for a wallet before anything can be bought', () => {
    studio().loadClip(CLIP)
    studio().setPlayhead(2)
    studio().openTool('relight')
    const html = render()
    expect(html).toContain('Golden hour')
    // No made-up seller, model or price: those come from the network.
    expect(html).not.toContain('Demo Seller One')
    expect(html).not.toContain('$0.50')
    expect(html).toMatch(/<button[^>]*>(<[^>]+>)*Connect wallet(<[^>]+>)*<\/button>/)
  })

  it('opens the last two tools like the others, with no made-up model or price', () => {
    studio().loadClip(CLIP)
    studio().openTool('extend')
    const html = render()
    expect(html).not.toContain('ot connected to the network yet')
    expect(html).toMatch(/<button[^>]*>(<[^>]+>)*Connect wallet(<[^>]+>)*<\/button>/)
    expect(html).not.toContain('HappyWan Extend')
    expect(html).not.toContain('$12.00')
  })

  it('shows a sample edit on the timeline and in the details panel, with no price', () => {
    studio().loadClip(CLIP)
    studio().connectWallet()
    const result = studio().addEdit({
      kind: 'relight',
      range: { start: 2, end: 7 },
      prompt: '',
      preset: 'Golden hour',
      references: [],
      settings: [],
      mask: [],
      modelId: 'fal-ai/wan/v2.7/edit-video',
      resolution: '720p',
    })
    expect(result.ok).toBe(true)

    const rendering = render()
    expect(rendering).toContain('Relight, 00:02 to 00:07')
    expect(rendering).toContain('Golden hour')
    expect(rendering).toContain('1 edit')

    vi.advanceTimersByTime(60_000)
    studio().setPlayhead(4)
    const ready = render()
    expect(ready).toContain('Sample edit')
    expect(ready).toContain('Placeholder look')
    // A sample was paid for by nobody, so no price and no balance is shown for it.
    expect(ready).not.toMatch(/Paid<\/dt>/)
    expect(ready).not.toContain('$11.50')
  })

  it('renders the compare view with its divider', () => {
    studio().loadClip(CLIP)
    studio().setCompare('compare')
    const html = render()
    expect(html).toContain('Input')
    expect(html).toContain('Final')
    expect(html).toContain('role="slider"')
  })
})

describe('the pages', () => {
  it('shows the editing room, with its shortcuts, when no other page is named', () => {
    const html = render()
    expect(html).toContain('Open a video to edit')
    expect(html).not.toContain('Create image')
    expect(useShortcuts).toHaveBeenCalled()
  })

  it('shows the image page under the same top bar, without the room or its shortcuts', () => {
    usePage.setState({ page: 'image' })
    const html = render()
    expect(html).toContain('Antseed Studio')
    expect(html).toContain('aria-label="Image settings"')
    expect(html).toContain('Start creating with')
    expect(html).not.toContain('Open a video to edit')
    expect(html).not.toContain('aria-label="Video settings"')
    expect(useShortcuts).not.toHaveBeenCalled()
  })

  it('shows the video page under the same top bar, without the room or its shortcuts', () => {
    usePage.setState({ page: 'video' })
    const html = render()
    expect(html).toContain('Antseed Studio')
    expect(html).toContain('aria-label="Video settings"')
    expect(html).not.toContain('Open a video to edit')
    expect(html).not.toContain('aria-label="Image settings"')
    expect(useShortcuts).not.toHaveBeenCalled()
  })

  it('keeps the room and the create pages off the assets page', () => {
    usePage.setState({ page: 'assets' })
    const html = render()
    expect(html).toContain('Antseed Studio')
    expect(html).not.toContain('Open a video to edit')
    expect(html).not.toContain('Create image')
    expect(useShortcuts).not.toHaveBeenCalled()
  })
})
