import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EditKind } from '../../studio/types'
import type { HomePageProps } from './HomePage'

// Server rendering reads a zustand store's initial state; these tests need its current one.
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

vi.mock('../../studio/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../studio/store')>()
  type StudioState = ReturnType<typeof actual.useStudio.getState>
  const useStudio = Object.assign(
    <T>(selector: (state: StudioState) => T) => selector(actual.useStudio.getState()),
    actual.useStudio,
  )
  return { ...actual, useStudio }
})

vi.mock('../../app/page', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/page')>()
  type PageState = ReturnType<typeof actual.usePage.getState>
  const usePage = Object.assign(<T>(selector: (state: PageState) => T) => selector(actual.usePage.getState()), actual.usePage)
  return { ...actual, usePage }
})

vi.mock('../../app/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/ui')>()
  type UiState = ReturnType<typeof actual.useUi.getState>
  const useUi = Object.assign(<T>(selector: (state: UiState) => T) => selector(actual.useUi.getState()), actual.useUi)
  return { ...actual, useUi }
})

const { useLive, LIVE_TOOLS } = await import('../../live')
const { useStudio } = await import('../../studio/store')
const { usePage } = await import('../../app/page')
const { useUi } = await import('../../app/ui')
const { TOOLS } = await import('../../studio/catalog')
const { NETWORK_FAMILIES } = await import('../chrome/networkFamilies')
const { HomePage } = await import('./HomePage')
const { BANNERS } = await import('./bannerList')
const { STEPS } = await import('./steps')
const { openPage, openTool, pageHref, runFundingAction } = await import('./actions')
const { pickFamilies } = await import('./facts')

const start = useLive.getState()
const WALLET = '0x1111111111111111111111111111111111111111'

const render = (props: HomePageProps = {}) => renderToStaticMarkup(createElement(HomePage, props))
/** The text a reader would see in a piece of markup. */
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
/** A section of the page, found by the id of its heading or by its label. */
const section = (html: string, mark: string) => {
  const at = html.indexOf(mark)
  if (at < 0) return ''
  const from = html.lastIndexOf('<section', at)
  return html.slice(from, html.indexOf('</section>', at))
}
/** Every link in a piece of markup: where it goes and what it says. */
const links = (html: string) =>
  [...html.matchAll(/<a href="([^"]*)"[^>]*>(.*?)<\/a>/gs)].map((match) => ({ href: match[1], text: text(match[2] ?? '') }))

function connect(free: bigint | null, known = true) {
  useLive.setState({
    wallet: { ...start.wallet, status: 'connected', address: WALLET, chainId: 8453, onBase: true },
    buyer: { ...start.buyer, address: WALLET, free, held: known ? 0n : null, known },
  })
}

beforeEach(() => {
  useLive.setState({ mode: start.mode, wallet: start.wallet, buyer: start.buyer, network: start.network, tools: start.tools })
  useUi.setState({ fundingOpen: false, fundingNeed: null, connectRequests: 0 })
  usePage.setState({ page: 'home', requestedModel: null })
  useStudio.setState({ stageView: 'edit' })
})

describe('the banners', () => {
  const banners = (html: string) => section(html, 'aria-label="Start here"')

  it('are three links, to the editing room, the video page and the image page, named by their captions', () => {
    expect(links(banners(render()))).toEqual([
      { href: '/studio', text: 'Editing room Editing room: change any part of a video' },
      { href: '/video', text: 'Create video Create video: text or a picture to a clip' },
      { href: '/image', text: 'Create image Create image: pictures from a prompt' },
    ])
    expect(BANNERS.map((banner) => banner.page)).toEqual(['edit', 'video', 'image'])
  })

  it('each hold a still and a silent looping clip of our own footage, in a box of fixed shape', () => {
    const html = banners(render())
    for (const name of ['edit', 'video', 'image']) {
      expect(html).toContain(`<img src="/demo/home/${name}.jpg" alt=""`)
      expect(html).toMatch(new RegExp(`<video src="/demo/home/${name}\\.mp4"[^>]*muted=""[^>]*loop=""[^>]*playsInline=""`))
    }
    expect(html.match(/aspect-video/g)).toHaveLength(3)
    // The clip is not fetched until it plays, and never takes keyboard focus.
    expect(html.match(/preload="none"/g)).toHaveLength(3)
    expect(html.match(/tabindex="-1"/g)).toHaveLength(3)
    // Nothing plays by itself in the markup: playing is started by the page once the picture is on screen.
    expect(html).not.toContain('autoplay')
  })

  it('show the title over the picture to the eye only', () => {
    const html = banners(render())
    expect(html).toMatch(/<span aria-hidden="true"[^>]*uppercase[^>]*>Editing room<\/span>/)
  })
})

describe('the payment card', () => {
  const card = (html: string) => section(html, 'id="home-payment-title"')
  const button = (html: string) => text(card(html).match(/<button[^>]*>(.*?)<\/button>/s)?.[1] ?? '')

  it('says how the studio is paid for', () => {
    const words = text(card(render()))
    expect(words).toContain('Pay per second. No subscription.')
    expect(words).toContain('Straight to the seller, in USDC on Base.')
  })

  it('asks for a wallet when none is connected', () => {
    expect(button(render())).toBe('Connect wallet')
  })

  it('asks for funds when the deposit is known to be empty', () => {
    connect(0n)
    expect(button(render())).toBe('Add funds')
  })

  it('leads to the editor once the deposit holds something, and while it is still being read', () => {
    connect(840_750n)
    expect(button(render())).toBe('Start editing')
    connect(null, false)
    expect(button(render())).toBe('Start editing')
  })

  it('says nothing about the network until it has answered', () => {
    expect(text(card(render()))).not.toMatch(/online now|not reachable/i)
    useLive.setState({ network: { status: 'checking', sellers: 0, error: null, checkedAt: null } })
    expect(text(card(render()))).not.toMatch(/online now|not reachable/i)
  })

  it('gives no seller count once the relay has answered', () => {
    useLive.setState({ network: { status: 'ready', sellers: 81, error: null, checkedAt: 1 } })
    const html = card(render())
    expect(text(html)).not.toMatch(/81|online now/i)
    expect(html).not.toContain('home-pulse')
  })

  it('says quietly that the network is not reachable, with no count and no dot', () => {
    useLive.setState({ network: { status: 'error', sellers: 81, error: 'fetch failed', checkedAt: 1 } })
    const html = card(render())
    expect(text(html)).toContain('Network not reachable')
    expect(text(html)).not.toContain('online now')
    expect(html).not.toContain('home-pulse')
    // The relay's own words are for the top bar; the card stays plain.
    expect(html).not.toContain('fetch failed')
  })

  it('shows the ant for the eye only, and nothing seasonal', () => {
    const html = card(render())
    expect(html).toMatch(/<div class="home-hero[^"]*" aria-hidden="true">/)
    expect(html).toMatch(/<img src="[^"]*brand\/ant-incognito\.webp" alt=""/)
  })
})

describe('the model cards', () => {
  const grid = (html: string) => section(html, 'aria-label="Models on the network"')

  it('are the three most offered video families over the three most offered image families', () => {
    const picked = pickFamilies(NETWORK_FAMILIES)
    expect(picked).toHaveLength(6)
    const found = links(grid(render()))
    expect(found.map((link) => link.href)).toEqual(['/video', '/video', '/video', '/image', '/image', '/image'])
    picked.forEach((family, index) => expect(found[index]?.text).toContain(family.name))
  })

  it('wear a size where the catalog gives one, and never New or Top', () => {
    const html = grid(render())
    const badges = [...html.matchAll(/<span class="[^"]*h-\[18px\][^"]*">([^<]+)<\/span>/g)].map((match) => match[1])
    expect(badges.length).toBeGreaterThan(0)
    for (const badge of badges) expect(badge).toMatch(/^(4K|2K|\d+p)$/)
    expect(text(html)).not.toMatch(/\b(New|Top|Best|Hot)\b/)
    // No prices and no sellers either.
    expect(text(html)).not.toMatch(/\$|USDC|seller/i)
  })

  it('wear Free only when told of a free offer', () => {
    expect(text(grid(render()))).not.toContain('Free')
    const free = pickFamilies(NETWORK_FAMILIES)[3]!
    const html = grid(render({ freeFamilies: new Set([free.name]) }))
    expect(html).toMatch(/<span class="[^"]*text-seed[^"]*">Free<\/span>/)
    expect(html.match(/>Free</g)).toHaveLength(1)
  })

  it("show the maker's mark where we hold one and a monogram where we do not", () => {
    expect(grid(render())).toMatch(/<span aria-hidden="true" data-brand="[a-z]+"/)
    const unknown = { ...NETWORK_FAMILIES[0]!, name: 'Nobody 1', monogram: 'No' }
    const html = grid(render({ families: [unknown] }))
    expect(html).not.toContain('data-brand')
    expect(html).toMatch(/<span aria-hidden="true"[^>]*>No<\/span>/)
    expect(links(html)).toHaveLength(1)
  })
})

describe('the edit tools', () => {
  const row = (html: string) => section(html, 'id="home-tools-title"')
  /** Each tool's card, by its label. */
  const cards = (html: string) => {
    const items = [...row(html).matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map((match) => match[1] ?? '')
    return TOOLS.map((tool) => ({ tool, html: items.find((item) => item.includes(`>${tool.label}<`)) ?? '' }))
  }
  const wired = (kind: EditKind) => kind in LIVE_TOOLS

  it('are all eight, each a link to the editing room with its clip, name and one line', () => {
    const found = cards(render())
    expect(found).toHaveLength(8)
    for (const { tool, html } of found) {
      expect(html).toContain('<a href="/studio"')
      expect(html).toContain(`<img src="/demo/tools/${tool.kind}.jpg" alt="" loading="lazy"`)
      expect(html).toContain(`<video src="/demo/tools/${tool.kind}.mp4"`)
      expect(text(html)).toContain(tool.description)
    }
  })

  it('say Live of every tool before a wallet connects, now that each is connected to the network', () => {
    for (const { tool, html } of cards(render())) {
      expect(text(html).startsWith(wired(tool.kind) ? 'Live' : 'Soon')).toBe(true)
    }
    expect(TOOLS.some((tool) => wired(tool.kind))).toBe(true)
    expect(TOOLS.every((tool) => wired(tool.kind))).toBe(true)
  })

  it('say so when the studio is live and no seller offers a connected tool', () => {
    const tools = { ...start.tools, prompt: { available: true, reason: null }, relight: { available: false, reason: 'No seller' } }
    useLive.setState({ mode: 'live', tools })
    const found = cards(render())
    const badge = (kind: EditKind) => text(found.find((card) => card.tool.kind === kind)?.html ?? '')
    expect(badge('prompt').startsWith('Live')).toBe(true)
    expect(badge('relight').startsWith('No seller now')).toBe(true)
  })
})

describe('the rest of the page', () => {
  it('explains how it works in three numbered steps', () => {
    const html = section(render(), 'id="home-how-title"')
    const steps = [...html.matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map((match) => text(match[1] ?? ''))
    expect(steps).toHaveLength(3)
    STEPS.forEach((step, index) => expect(steps[index]).toContain(`${index + 1} ${step.title}`))
    STEPS.forEach((step, index) => expect(steps[index]).toContain(step.text))
    expect(text(html)).toContain("The seller's result comes straight to your browser and lands in Assets.")
  })

  it('ends by saying what the studio is and where files are kept', () => {
    const html = render()
    const foot = text(html.slice(html.indexOf('<footer')))
    expect(foot).toContain('Antseed Studio is an open interface to the Antseed network.')
    expect(foot).toContain('Files stay in this browser.')
    expect(html).toContain('href="https://antseed.com/" target="_blank" rel="noreferrer"')
  })

  it('is one scrolling main region with its sections in order, and spells the name one way', () => {
    const html = render()
    // The shell does not scroll, so the page must. (React puts preload hints for the banner stills ahead of it.)
    expect(html).toMatch(/<main id="home" class="[^"]*overflow-y-auto[^"]*">/)
    expect(html.match(/<main/g)).toHaveLength(1)
    const order = ['Start here', 'home-payment-title', 'Models on the network', 'home-tools-title', 'home-how-title', '<footer']
    const places = order.map((mark) => html.indexOf(mark))
    expect(places.every((place) => place >= 0)).toBe(true)
    expect([...places].sort((a, b) => a - b)).toEqual(places)
    expect(html).not.toContain('AntSeed')
  })
})

describe('where the links lead', () => {
  it('gives every page an address a new tab can open', () => {
    expect(pageHref('edit')).toBe('/studio')
    expect(pageHref('video')).toBe('/video')
    expect(pageHref('assets')).toBe('/assets')
  })

  it('opens a page, with a model when a model card was chosen', () => {
    openPage('video', 'Seedance 2.5')
    expect(usePage.getState().page).toBe('video')
    expect(usePage.getState().takeRequestedModel()).toBe('Seedance 2.5')
    openPage('assets')
    expect(usePage.getState().page).toBe('assets')
    expect(usePage.getState().requestedModel).toBeNull()
  })

  it('brings the editor itself to the front when the editing room is opened', () => {
    useStudio.setState({ stageView: 'shortcuts' as ReturnType<typeof useStudio.getState>['stageView'] })
    openPage('edit')
    expect(usePage.getState().page).toBe('edit')
    expect(useStudio.getState().stageView).toBe('edit')
  })

  it('opens a tool in the editing room, and leaves it closed when there is no video to work on', () => {
    useStudio.setState({ clip: null })
    openTool('relight')
    expect(usePage.getState().page).toBe('edit')
    expect(useStudio.getState().clip).toBeNull()
  })

  it('asks the top bar for the wallet window, the funding window, or goes to the editor', () => {
    runFundingAction('connect')
    expect(useUi.getState().connectRequests).toBe(1)
    expect(usePage.getState().page).toBe('home')
    runFundingAction('fund')
    expect(useUi.getState().fundingOpen).toBe(true)
    expect(useUi.getState().fundingNeed).toBeNull()
    expect(usePage.getState().page).toBe('home')
    runFundingAction('edit')
    expect(usePage.getState().page).toBe('edit')
  })
})
