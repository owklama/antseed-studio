import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveOffer, LiveQuoteResult, LiveState } from '../../live'
import { liveLayer } from '../../live/testLayer.ts'
import { TOOLS, getTool } from '../../studio/catalog'
import type { StudioState } from '../../studio/store'
import type { Clip, EditKind, EditLayer, LivePhase } from '../../studio/types'
import type { PrimaryInput } from './composerLogic'
import type { LiveScene } from './testLive'

/*
  Renders the tool column to markup with each tool open, and with an edit
  selected, in each state of the network and the wallet, to check that every
  state shows the controls it should and says the right things. Server
  rendering reads a zustand store's initial state, so the hooks are swapped
  for ones that read the current state. The live store is a stand-in: real
  offers and real quotes, actions that are spies. Nothing is measured, opened
  or pressed here: what a press does is tested where the press is decided
  (composerLogic, liveEdit), and no test reaches a wallet or a seller.
*/
const stage = vi.hoisted(() => ({
  live: null as unknown,
  ui: { requestConnect: () => {}, openFunding: () => {}, closeFunding: () => {} } as Record<string, unknown>,
}))

vi.mock('../../studio/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../studio/store')>()
  const useStudio = Object.assign(
    <T>(selector: (state: StudioState) => T) => selector(actual.useStudio.getState()),
    actual.useStudio,
  )
  return { ...actual, useStudio }
})

vi.mock('../../live', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../live')>()
  const state = () => stage.live as LiveState
  const useLive = Object.assign(<T>(selector: (live: LiveState) => T) => selector(state()), {
    getState: state,
    setState: (partial: Partial<LiveState>) => {
      stage.live = { ...state(), ...partial }
    },
    subscribe: () => () => {},
  })
  return { ...actual, useLive }
})

// The windows the top bar owns. Rendering must never ask for either: only a press may.
vi.mock('../../app/ui', () => {
  const state = () => ({ fundingOpen: false, fundingNeed: null, connectRequests: 0, ...stage.ui })
  const useUi = Object.assign(<T>(selector: (ui: ReturnType<typeof state>) => T) => selector(state()), { getState: state })
  return { useUi }
})

const { useStudio } = await import('../../studio/store')
const { SidePanel } = await import('./SidePanel')
const { MenuCard } = await import('./FloatingMenu')
const { RelightBody } = await import('./RelightBody')
const { PresetTiles } = await import('./PresetTiles')
const { ReferenceZone } = await import('./ReferenceZone')
const { PromptCard } = await import('./PromptCard')
const { BrushControls } = await import('./BrushControls')
const { BuyFoot } = await import('./BuyFoot')
const { primaryButton } = await import('./composerLogic')
const { DEFAULT_LIGHT } = await import('./lightDirection')
const { liveJob, liveScene } = await import('./testLive')

const CLIP: Clip = {
  id: 'clip_room',
  name: 'tea-house.mp4',
  url: 'blob:tea-house',
  duration: 15,
  width: 1920,
  height: 1080,
  thumbnails: ['data:image/jpeg;base64,AAAA', 'data:image/jpeg;base64,BBBB', 'data:image/jpeg;base64,CCCC'],
}

/** On the prompt-following model, priced by the second. */
const PROMPTED: EditKind[] = ['prompt', 'location', 'relight', 'camera', 'angle']
/** The tools the test sellers can run. Every tool is connected; no test seller has a model for a swap. */
const WIRED: EditKind[] = [...PROMPTED, 'upscale', 'extend']
const NO_SELLER: EditKind[] = ['swap-person']
const NO_SELLER_TEXT = (label: string) => `No seller is offering a model for ${label} right now. Check again in a minute.`
const PRICE = '$0.17 (0.1625 USDC)'

const studio = () => useStudio.getState()
const live = () => stage.live as LiveState
const render = () => renderToStaticMarkup(createElement(SidePanel))
const count = (html: string, piece: string) => html.split(piece).length - 1
/** The page's words without its tags. */
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

/** Put the live store in a state, and the studio on whole seconds when that state is live, as the live store does. */
function scene(options: LiveScene = {}) {
  stage.live = liveScene(options)
  studio().setWholeSeconds(live().mode === 'live')
}

/** The composer for a tool, on five seconds starting at 0:02. */
function compose(kind: EditKind): string {
  studio().loadClip(CLIP)
  studio().setWholeSeconds(live().mode === 'live')
  studio().setPlayhead(2)
  studio().openTool(kind)
  return render()
}

/** The tools at rest, with a video open. */
function tools(): string {
  studio().loadClip(CLIP)
  return render()
}

const NO_WALLET: LiveScene = { blocker: 'no-wallet' }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_075_000)
  vi.stubGlobal('URL', { ...URL, revokeObjectURL: vi.fn() })
  stage.ui = { requestConnect: vi.fn(), openFunding: vi.fn(), closeFunding: vi.fn() }
  studio().closeClip()
  scene()
})

afterEach(() => {
  // Looking is free: no render may reach the wallet, the funding window, or a seller.
  expect(stage.ui.requestConnect).not.toHaveBeenCalled()
  expect(stage.ui.openFunding).not.toHaveBeenCalled()
  for (const action of ['startEdit', 'switchToBase', 'resume', 'stopWaiting', 'forgetJob', 'acceptPrice', 'declinePrice', 'clearUnanswered', 'deposit', 'approve', 'withdraw', 'setOperator'] as const) {
    expect(live()[action], action).not.toHaveBeenCalled()
  }
  studio().closeClip()
  studio().setWholeSeconds(false)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a composer the network can run, live', () => {
  it('has the tool on its clip, the seller’s model, the seconds as two fields, and the exact price', () => {
    for (const kind of WIRED) {
      const tool = getTool(kind)
      const html = compose(kind)
      expect(html, kind).toContain(`demo/tools/${kind}.mp4`)
      expect(html).toContain(`>${tool.label}</h2>`)
      expect(html).toContain(tool.description)
      expect(html).toContain('aria-label="Change tool"')
      expect(html).toContain('>Model from Example Seller A</span>')
      // The upscaler is priced by the video, not by the second.
      expect(html).toContain(kind === 'upscale' ? '>Example Video Upscale</span>' : kind === 'extend' ? '>Example Extend Video</span>' : '>Example Video To Video</span>')
      expect(html).toContain('aria-label="Discard edit"')
      // The extend model's five seconds at its lowest resolution: 5 × 0.0225.
      const price = kind === 'upscale' ? '$0.05 (0.044 USDC)' : kind === 'extend' ? '$0.12 (0.1125 USDC)' : PRICE
      expect(html).toMatch(new RegExp(`>Price</dt><dd[^>]*>${price.replace(/[$().]/g, '\\$&')}<`))
      expect(html).not.toContain('<select')
    }
  })

  it('never shows the catalog’s made-up sellers, prices or balance', () => {
    for (const tool of TOOLS) {
      const words = text(compose(tool.kind))
      for (const pretend of ['Demo Seller One', 'Demo Seller Two', 'Wan 2.7', 'Kling', 'Topaz', 'per second', 'per clip', 'demo funds', 'reputation']) {
        expect(words, `${tool.kind}: ${pretend}`).not.toContain(pretend)
      }
    }
  })

  it('offers the seller’s resolutions as Quality, on the cheapest, each with its rate', () => {
    const html = compose('prompt')
    expect(html).toMatch(/aria-haspopup="menu"[^>]*>(<[^>]+>)*Quality<\/span><span[^>]*>480p</)
  })

  it('lets the model be changed only when more than one seller offers the tool', () => {
    const pressable = (html: string) => /<button[^>]*aria-haspopup="menu"[^>]*>(<[^>]+>)*Model from /.test(html)
    expect(pressable(compose('prompt'))).toBe(false)
    const one = live().offers.prompt![0]
    const other: LiveOffer = { ...one, id: 'other:venice-video:example-video-to-video', sellerName: 'Example Seller C' }
    stage.live = { ...live(), offers: { ...live().offers, prompt: [one, other] } }
    const html = compose('prompt')
    expect(pressable(html)).toBe(true)
    // The cheapest is the one in use until another is chosen.
    expect(html).toContain('>Model from Example Seller A</span>')
  })

  it('is disabled, with the price on the button, until the edit is described', () => {
    for (const [kind, advice] of [
      ['prompt', 'Describe the change.'],
      ['location', 'Describe the change.'],
      ['relight', 'Pick a preset.'],
    ] as const) {
      const html = compose(kind)
      expect(html, kind).toMatch(/<button[^>]*disabled=""[^>]*><span>Generate<\/span><span[^>]*>\$0\.17 \(0\.1625 USDC\)</)
      // In the bubble over the button, never a line of text under it.
      expect(html).toContain(`>${advice}</p>`)
      expect(html).not.toContain('Connect wallet')
    }
  })

  it('keeps the reason in a bubble over the button, and ties it to the button', () => {
    const html = compose('prompt')
    const id = /<button[^>]*aria-describedby="([^"]+)"[^>]*><span>Generate</.exec(html)?.[1]
    expect(id).toBeTruthy()
    // The reason is a bubble that sits over the button and shows on hover: nothing is written under the button.
    const bubble = html.indexOf(`id="${id}"`)
    expect(bubble).toBeGreaterThan(-1)
    expect(html.slice(html.lastIndexOf('<div', html.lastIndexOf('<div', bubble) - 1), bubble)).toContain('bottom-full')
    expect(html.slice(html.lastIndexOf('<div', html.lastIndexOf('<div', bubble) - 1), bubble)).toContain('invisible')
  })

  it('says another edit is running, with the price still in view', () => {
    scene({ job: liveJob('edit_other') })
    const html = compose('prompt')
    expect(html).toContain('Another edit is still running. One at a time.')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*><span>Generate<\/span><span[^>]*>\$0\.17/)
    expect(html).toContain(`>${PRICE}</dd>`)
  })

  it('shows the price while the deposit is short, even before the edit is described', () => {
    scene({ free: 0n })
    const html = compose('prompt')
    expect(html).toContain(`>${PRICE}</dd>`)
    // What the edit is missing comes first; funds are asked for an edit that could run.
    expect(html).toContain('Describe the change.')
  })
})

describe('a composer the network can run, not live', () => {
  it('asks for a wallet, with no made-up price, when nothing is connected', () => {
    scene(NO_WALLET)
    for (const kind of WIRED) {
      const html = compose(kind)
      expect(html, kind).toMatch(/<button(?![^>]*disabled="")[^>]*><span>Connect wallet<\/span><\/button>/)
      // The seller list needs no wallet, so the wallet is not blamed for its absence.
      expect(html).not.toContain('once a wallet is connected')
      expect(html).toContain('Looking for sellers…')
      expect(html).not.toContain('Price')
      expect(html).not.toContain('USDC')
      expect(html).not.toContain('$')
      expect(html).not.toContain('>Model')
    }
  })

  it('says where the seller list stands when there is no model to show, whatever the wallet is doing', () => {
    scene({ ...NO_WALLET, network: { status: 'error', error: 'fetch failed' } })
    expect(compose('prompt')).toContain('The seller list could not be read')
    scene({ ...NO_WALLET, network: { status: 'ready', sellers: 0, checkedAt: 1_000 } })
    expect(compose('prompt')).toContain('No seller is offering this right now')
  })

  it('shows what it would cost from the seller’s rate once sellers are listed, before it is live', () => {
    scene({ blocker: 'no-wallet', sellersKnown: true })
    const html = compose('prompt')
    expect(html).toMatch(/>Would cost<\/dt><dd[^>]*>\$0\.17 \(0\.1625 USDC\)</)
    expect(html).toContain('>Model from Example Seller A</span>')
    expect(html).toMatch(/<button(?![^>]*disabled="")[^>]*><span>Connect wallet<\/span><\/button>/)
  })

  it('offers the switch to Base when the wallet is on another network', () => {
    scene({ blocker: 'wrong-network', sellersKnown: true })
    const html = compose('relight')
    expect(html).toMatch(/<button(?![^>]*disabled="")[^>]*><span>Switch to Base<\/span><\/button>/)
    expect(html).toContain('Your wallet is on another network. Real edits are paid on Base.')
    expect(html).toMatch(/>Would cost<\/dt><dd[^>]*>\$0\.17 \(0\.1625 USDC\)</)
    expect(html).not.toContain('Connect wallet')
  })

  it('waits, disabled, with the reason, while the network is loading or out of reach', () => {
    const cases: [LiveScene['blocker'], string][] = [
      ['starting', 'Looking for sellers…'],
      ['relay-unreachable', 'fetch failed'],
      ['other-tab', 'The studio is open in another tab. Close that tab, then reload this one.'],
      ['client-error', 'The connection to the network could not be opened.'],
    ]
    for (const [blocker, reason] of cases) {
      scene({ blocker })
      const html = compose('prompt')
      expect(html, String(blocker)).toMatch(/<button[^>]*disabled=""[^>]*><span>Generate<\/span><\/button>/)
      expect(html).toContain(`>${reason}</p>`)
      expect(html).not.toContain('Connect wallet')
      expect(html).toContain('No seller is listed yet')
    }
  })
})

describe('a composer no seller can run now', () => {
  it('says so under a disabled button, and never offers a price', () => {
    for (const kind of NO_SELLER) {
      const html = compose(kind)
      expect(html, kind).toMatch(/<button[^>]*disabled=""[^>]*><span>Generate<\/span><\/button>/)
      expect(html).toContain(NO_SELLER_TEXT(getTool(kind).label))
      expect(html).not.toContain('not connected to the network yet')
      expect(html).not.toContain('USDC')
    }
  })

  it('still shows a tool’s caution when it has one', () => {
    expect(compose('camera')).toContain('Works best on steady shots')
    expect(compose('angle')).toContain('Works best on steady shots')
    expect(compose('relight')).not.toContain('Works best on steady shots')
  })
})

describe('the seconds', () => {
  it('are whole seconds while live: no tenths in the fields, and the hint says how they step', () => {
    const html = compose('prompt')
    expect(html).toMatch(/Start<\/span><input[^>]*value="0:02"/)
    expect(html).toMatch(/End<\/span><input[^>]*value="0:07"/)
    expect(html).toContain('Up and down arrows move by a second, with Shift by five.')
    expect(html).toContain('A real edit starts and ends on a whole second.')
  })

  it('keep their tenths while not live', () => {
    scene(NO_WALLET)
    const html = compose('prompt')
    expect(html).toMatch(/Start<\/span><input[^>]*value="0:02\.0"/)
    expect(html).toMatch(/End<\/span><input[^>]*value="0:07\.0"/)
    expect(html).toContain('Up and down arrows nudge by a tenth of a second')
  })

  it('are asked for when none are picked', () => {
    studio().loadClip(CLIP)
    studio().openTool('prompt')
    studio().setRange(null)
    const html = render()
    expect(html).toContain('Drag on the film strip to pick the seconds to edit.')
    expect(html).toContain('>Select the seconds to edit.</p>')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*><span>Generate<\/span><\/button>/)
  })
})

describe('the foot of the composer', () => {
  const foot = (input: Partial<PrimaryInput>, error: string | null = null) => {
    const full: PrimaryInput = {
      buyLabel: 'Generate',
      wired: true,
      toolReason: null,
      blocker: live().blocker,
      quote: quote(),
      missingDirection: null,
      starting: false,
      ...input,
    }
    return renderToStaticMarkup(
      createElement(BuyFoot, { button: primaryButton(full), error, busy: full.starting, onPress: () => {} }),
    )
  }
  /** The stand-in store's quote for five seconds of the open video. */
  function quote(): LiveQuoteResult {
    if (!studio().clip) studio().loadClip(CLIP)
    return live().quote('prompt', { start: 2, end: 7 }, '480p', null)
  }

  it('generate: the label, then the exact price as the quote writes it, and it can be pressed', () => {
    const html = foot({})
    expect(html).toMatch(/<button(?![^>]*disabled="")[^>]*><span>Generate<\/span><span[^>]*>\$0\.17 \(0\.1625 USDC\)<\/span><svg/)
    expect(html).not.toMatch(/<p[ >]/)
  })

  it('connect wallet: no price, nothing under it', () => {
    scene(NO_WALLET)
    const html = foot({})
    expect(html).toMatch(/<button(?![^>]*disabled="")[^>]*><span>Connect wallet<\/span><\/button>/)
    expect(html).not.toMatch(/<p[ >]/)
  })

  it('switch to Base: can be pressed, and says why', () => {
    scene({ blocker: 'wrong-network', sellersKnown: true })
    const html = foot({})
    expect(html).toMatch(/<button(?![^>]*disabled="")[^>]*><span>Switch to Base<\/span><\/button>/)
    expect(html).toContain('Your wallet is on another network. Real edits are paid on Base.')
  })

  it('add funds: can be pressed, and says what the deposit is short by', () => {
    scene({ free: 100_000n })
    const html = foot({})
    expect(html).toMatch(/<button(?![^>]*disabled="")[^>]*><span>Add funds<\/span><\/button>/)
    expect(html).toContain('This edit costs 0.1625 USDC and the deposit has 0.1 USDC free. Add at least 0.0625 USDC.')
  })

  it('refused: disabled, with the one line under it', () => {
    scene({ job: liveJob('edit_other') })
    const html = foot({})
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*><span>Generate<\/span><span[^>]*>\$0\.17 \(0\.1625 USDC\)</)
    expect(html.match(/<p[ >]/g)).toHaveLength(1)
    expect(html).toContain('>Another edit is still running. One at a time.</p>')
  })

  it('starting: disabled and marked busy, so a second press cannot start a second edit', () => {
    const html = foot({ starting: true })
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-busy="true"[^>]*><span>Starting…<\/span>/)
  })

  it('shows what the store said when the edit could not start, as an alert, in place of its own line', () => {
    const html = foot({ missingDirection: 'Describe the change.' }, 'The price is now 0.2 USDC, not the 0.1625 USDC shown. Nothing was started.')
    expect(html).toMatch(/<p[^>]*role="alert"[^>]*>The price is now 0\.2 USDC, not the 0\.1625 USDC shown\. Nothing was started\.<\/p>/)
    expect(html).not.toContain('Describe the change.')
  })
})

describe('each tool’s body', () => {
  it('edit with prompt: only the words, since the sellers’ models take no picture and no painted area', () => {
    const html = compose('prompt')
    expect(html).toContain('<textarea')
    expect(html).toContain(getTool('prompt').promptHint)
    expect(html).not.toContain('type="file"')
    expect(html).not.toContain('type="range"')
    expect(html).not.toContain('>Brush<')
    expect(html).not.toContain('Paint on the video')
  })

  it('change location: a prompt box that is always there, and no picture', () => {
    const html = compose('location')
    expect(html).toContain('<textarea')
    expect(html).toContain(getTool('location').promptHint)
    expect(html).not.toContain('role="switch"')
    expect(html).not.toContain('type="file"')
  })

  it('relight: three ways to set the light, opening on the presets as pictures to pick, and no picture to give', () => {
    const html = compose('relight')
    for (const mode of ['Presets', 'Custom', 'Prompt']) {
      expect(html).toMatch(new RegExp(`role="radio"[^>]*>${mode}<`))
    }
    expect(html).toMatch(/role="radio"[^>]*aria-checked="true"[^>]*>Presets</)
    const presets = getTool('relight').presets
    expect(count(html, 'name="relight-preset"')).toBe(presets.length)
    for (const preset of presets) expect(html).toContain(`>${preset.label}<`)
    // The pictures are the person's own frame with a light put on it.
    expect(html).toContain('filter:sepia(0.35)')
    // The other two panels are not in the page until they are chosen.
    expect(html).not.toContain('Quick select')
    expect(html).not.toContain('<textarea')
    expect(html).not.toContain('type="file"')
  })

  it('upscale: no placeholder settings, nothing to describe, and a button that names the edit with its price', () => {
    const html = compose('upscale')
    expect(html).not.toContain('Frame rate')
    expect(html).not.toContain('Footage')
    // The seller's factors are the one choice.
    expect(html).toContain('>2x<')
    expect(text(html)).toMatch(/Upscale\s*\$0\.05 \(0\.044 USDC\)/)
    expect(html).not.toContain('<textarea')
    expect(html).not.toContain('type="file"')
  })

  it('extend: says where the new footage goes, and keeps the sentence the model is sent to itself', () => {
    const html = compose('extend')
    expect(html).not.toContain('What the model will be told')
    expect(html).not.toContain('Continue this video from its last frame with new footage that follows on naturally.')
    expect(html).toContain('The new footage is saved to Assets.')
    expect(html).not.toContain('type="file"')
  })

  it('swap person: a zone for the one photo a seller is sent, then a prompt behind a switch', () => {
    const html = compose('swap-person')
    expect(html).toMatch(/<input[^>]*type="file"/)
    expect(html).not.toMatch(/<input[^>]*type="file"[^>]*multiple=""/)
    expect(html).toContain('Add photo of the new person')
    expect(html).toContain('One image, sent to the seller with the video<')
    expect(html).toMatch(/role="switch"[^>]*aria-checked="false"/)
    // The box only exists once the switch is on.
    expect(html).not.toContain('<textarea')
    expect(html.indexOf('type="file"')).toBeLessThan(html.indexOf('role="switch"'))
  })

  it('move camera and change angle: a square picture per preset, then a prompt behind a switch', () => {
    for (const kind of ['camera', 'angle'] as const) {
      const html = compose(kind)
      const presets = getTool(kind).presets
      expect(count(html, `name="${kind}-preset"`), kind).toBe(presets.length)
      for (const preset of presets) expect(html).toContain(`>${preset.label}<`)
      expect(html).toMatch(/role="switch"[^>]*aria-checked="false"/)
      expect(html.indexOf(`name="${kind}-preset"`)).toBeLessThan(html.indexOf('role="switch"'))
    }
    // Only the camera's tiles move, so only they bring keyframes.
    expect(compose('camera')).toContain('@keyframes tool-move-push-in')
    expect(compose('angle')).not.toContain('@keyframes')
  })

  it('extend: only a prompt behind a switch', () => {
    const html = compose('extend')
    expect(html).toMatch(/role="switch"[^>]*aria-checked="false"/)
    expect(html).not.toContain('type="file"')
    expect(html).not.toContain('type="radio"')
  })
})

describe('the brush controls, kept for when a model can use a painted area', () => {
  const brush = () => renderToStaticMarkup(createElement(BrushControls))

  it('has a brush and eraser, reset, and the brush size', () => {
    studio().loadClip(CLIP)
    const html = brush()
    expect(html).toMatch(/role="radio"[^>]*aria-checked="true"[^>]*>Brush</)
    expect(html).toMatch(/role="radio"[^>]*aria-checked="false"[^>]*>Eraser</)
    // Nothing is painted yet, so there is nothing to reset.
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Reset</)
    expect(html).toMatch(/<input[^>]*type="range"[^>]*min="0\.02"[^>]*max="0\.3"/)
    expect(html).toContain('>8%<')
  })

  it('wakes reset up once something is painted', () => {
    studio().loadClip(CLIP)
    studio().openTool('prompt')
    studio().addMaskStroke({ erase: false, size: 0.08, points: [0.2, 0.2, 0.4, 0.4] })
    expect(brush()).toMatch(/<button(?![^>]*disabled="")[^>]*>Reset</)
  })
})

describe('the tool tiles', () => {
  /** The opening tag of a tool's tile, and the words read out for it. */
  function tile(html: string, kind: EditKind) {
    const label = getTool(kind).label
    const match = new RegExp(`(<button[^>]*>)((?:(?!</button>).)*)>${label}</span></button><span id="[^"]*" class="sr-only">([^<]*)<`).exec(html)
    if (!match) throw new Error(`no tile for ${kind}`)
    return { tag: match[1], inside: match[2], about: match[3] }
  }

  it('live: the tools the network can run open, with the sellers’ lowest price; the rest are marked, with the reason', () => {
    const html = tools()
    for (const kind of WIRED) {
      const t = tile(html, kind)
      expect(t.tag, kind).not.toContain('aria-disabled')
      expect(t.inside).not.toContain('Not available')
      expect(t.about).toContain(kind === 'upscale' ? '2 to 45 seconds. From 0.044 USDC / edit.' : kind === 'extend' ? '2 to 45 seconds. From 0.0225 USDC / s.' : '2 to 45 seconds. From 0.0325 USDC / s.')
    }
    for (const kind of NO_SELLER) {
      const t = tile(html, kind)
      expect(t.tag, kind).toContain('aria-disabled="true"')
      expect(t.inside).toContain('>Not available<')
      expect(t.about).toContain(NO_SELLER_TEXT(getTool(kind).label))
      expect(t.about).not.toContain('USDC')
    }
    // Every tool keeps its tile.
    expect(count(html, 'class="sr-only">')).toBeGreaterThanOrEqual(TOOLS.length)
  })

  it('without a wallet: the tools the network can run still open, since their composer is where the wallet is connected', () => {
    scene(NO_WALLET)
    const html = tools()
    for (const kind of WIRED) {
      const t = tile(html, kind)
      expect(t.tag, kind).not.toContain('aria-disabled')
      // No seller is listed yet, so no price is claimed.
      expect(t.about).toBe(getTool(kind).description)
    }
    for (const kind of NO_SELLER) expect(tile(html, kind).tag, kind).not.toContain('aria-disabled')
    // The wallet is the composer's business: nothing is said above the tools.
    expect(html).not.toContain('Connect a wallet to make real edits.')
  })

  it('live with no seller offering a tool: that tile is marked, with the reason', () => {
    scene({ sellersKnown: false })
    const html = tools()
    for (const kind of WIRED) {
      const t = tile(html, kind)
      expect(t.tag, kind).toContain('aria-disabled="true"')
      expect(t.about).toContain(`No seller is offering a model for ${getTool(kind).label} right now. Check again in a minute.`)
    }
  })

  it('has a place for the reason a pressed tile gives, empty until one is pressed', () => {
    expect(tools()).toMatch(/<p role="status"[^>]*><\/p>/)
  })

  it('says once, above the tiles, that the network is loading', () => {
    scene({ blocker: 'starting' })
    const html = tools()
    expect(count(html, 'Looking for sellers…')).toBe(1)
    expect(html).toMatch(/<div role="status"[^>]*><p[^>]*>Looking for sellers…<\/p><\/div>/)
    expect(html).not.toContain('Check again')
    // The tools the network can run are not each marked for it.
    for (const kind of WIRED) expect(tile(html, kind).tag, kind).not.toContain('aria-disabled')
  })

  it('says once, above the tiles, that the network is out of reach, with a way to ask again', () => {
    scene({ blocker: 'relay-unreachable' })
    const html = tools()
    expect(count(html, 'The network could not be reached')).toBe(1)
    expect(html).toMatch(/<div role="alert"[^>]*>/)
    expect(html).toContain('The error was: fetch failed.')
    expect(html).toMatch(/<button(?![^>]*disabled="")[^>]*>Check again<\/button>/)
    for (const kind of WIRED) expect(tile(html, kind).tag, kind).not.toContain('aria-disabled')
  })

  it('cannot ask again while it is already asking', () => {
    scene({ blocker: 'relay-unreachable', network: { status: 'checking' } })
    expect(tools()).toMatch(/<button[^>]*disabled=""[^>]*>Check again<\/button>/)
  })

  it('says nothing above the tiles when the network is fine', () => {
    const html = tools()
    expect(html).not.toContain('>Check again<')
    expect(html).not.toContain('role="alert"')
  })

  it('with no video: every tile is off for that reason', () => {
    const html = render()
    expect(count(html, 'aria-disabled="true"')).toBe(TOOLS.length)
    expect(html).toContain('Open a video first.')
  })
})

describe('the relight panels', () => {
  const noReferences = { images: [], error: null, add: () => {}, remove: () => {}, max: 1 }
  const panel = (mode: 'presets' | 'custom' | 'prompt', light = DEFAULT_LIGHT, presetId: string | null = null, withZone = true) =>
    renderToStaticMarkup(
      createElement(RelightBody, {
        mode,
        onMode: () => {},
        presets: getTool('relight').presets,
        presetId,
        onPreset: () => {},
        light,
        onLight: () => {},
        prompt: '',
        onPrompt: () => {},
        promptHint: getTool('relight').promptHint,
        references: withZone ? noReferences : undefined,
        frame: CLIP.thumbnails[0],
      }),
    )

  it('presets: marks the chosen light and no other', () => {
    const html = panel('presets', DEFAULT_LIGHT, 'night')
    expect(count(html, 'checked=""')).toBe(1)
    expect(html).toMatch(/<input[^>]*checked=""[^>]*\/>(<[^>]+>)*<span[^>]*>Night</s)
  })

  it('custom: six quick positions and a light that can be moved, with its position in words', () => {
    const html = panel('custom')
    expect(html).toContain('Quick select')
    for (const label of ['Top', 'Front', 'Right', 'Left', 'Back', 'Bottom']) {
      expect(html).toMatch(new RegExp(`aria-pressed="false"[^>]*>${label}<`))
    }
    expect(html).toMatch(/role="slider"[^>]*aria-label="Light position"[^>]*aria-valuetext="Top right, in front"/)
    expect(html).not.toContain('<textarea')
  })

  it('custom: lights the chip the light is on', () => {
    const html = panel('custom', { azimuth: 180, elevation: 0 })
    expect(html).toMatch(/aria-pressed="true"[^>]*>Back</)
    expect(count(html, 'aria-pressed="true"')).toBe(1)
    expect(html).toContain('aria-valuetext="Back"')
  })

  it('prompt: one optional picture to take the light from, and a box to describe it', () => {
    const html = panel('prompt')
    expect(html).toContain('Add light reference')
    expect(html).toContain('One picture to take the light from, optional')
    // One picture only, so the file field does not take several.
    expect(html).toMatch(/<input[^>]*type="file"/)
    expect(html).not.toContain('multiple')
    expect(html).toMatch(/Describe the light<\/span><\/label><textarea/)
    expect(html).not.toContain('Quick select')
  })

  it('prompt: only the box when the model takes words and no picture', () => {
    const html = panel('prompt', DEFAULT_LIGHT, null, false)
    expect(html).not.toContain('type="file"')
    expect(html).not.toContain('Add light reference')
    expect(html).toMatch(/Describe the light<\/span><\/label><textarea/)
  })
})

describe('the preset tiles', () => {
  const tiles = (kind: 'camera' | 'angle', presetId: string | null) =>
    renderToStaticMarkup(
      createElement(PresetTiles, {
        kind,
        legend: 'Camera move',
        presets: getTool(kind).presets,
        presetId,
        onChange: () => {},
        frame: CLIP.thumbnails[0],
      }),
    )

  it('marks the chosen preset and no other', () => {
    expect(count(tiles('camera', null), 'checked=""')).toBe(0)
    const html = tiles('camera', 'orbit')
    expect(count(html, 'checked=""')).toBe(1)
    expect(html).toMatch(/<input[^>]*checked=""[^>]*\/>(<[^>]+>)*<span[^>]*>Orbit</s)
  })

  it('gives each camera tile its own move to play, and each angle tile a still pose', () => {
    const camera = tiles('camera', null)
    for (const preset of getTool('camera').presets) expect(camera).toContain(`--move:tool-move-${preset.id}`)
    const angle = tiles('angle', null)
    expect(angle).not.toContain('--move')
    expect(angle).toContain('rotateX(18deg)')
  })
})

describe('the reference zone', () => {
  const zone = (names: string[], max = 4) =>
    renderToStaticMarkup(
      createElement(ReferenceZone, {
        kind: 'swap-person',
        title: 'Add photo of the new person',
        line: 'Up to 4 images',
        references: {
          images: names.map((name) => ({ name, url: `data:image/jpeg;base64,${name}` })),
          error: null,
          add: () => {},
          remove: () => {},
          max,
        },
      }),
    )

  it('is one large zone while empty', () => {
    const html = zone([])
    expect(html).toContain('Up to 4 images')
    expect(html).not.toContain('<ul')
  })

  it('becomes thumbnails that can each be removed, with a tile to add more while there is room', () => {
    const html = zone(['a.jpg', 'b.jpg'])
    expect(count(html, '<img')).toBe(2)
    expect(html).toContain('aria-label="Remove a.jpg"')
    expect(html).toContain('aria-label="Remove b.jpg"')
    expect(html).toContain('Add an image')
    expect(html).not.toContain('Up to 4 images')
  })

  it('stops offering more at the limit', () => {
    const html = zone(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'])
    expect(count(html, '<img')).toBe(4)
    expect(html).not.toContain('Add an image')
    expect(html).toMatch(/<input[^>]*type="file"[^>]*disabled=""/)
  })

  it('offers to swap the picture when it takes only one', () => {
    const html = zone(['a.jpg'], 1)
    expect(html).toContain('Choose another image')
    expect(html).not.toMatch(/<input[^>]*type="file"[^>]*disabled=""/)
  })
})

describe('the prompt card', () => {
  const card = (on: boolean) =>
    renderToStaticMarkup(
      createElement(PromptCard, {
        label: 'Prompt',
        value: 'Slowly',
        onChange: () => {},
        placeholder: 'Slow and steady',
        toggle: { on, onChange: () => {} },
      }),
    )

  it('opens its box only while the switch is on', () => {
    expect(card(false)).toMatch(/role="switch"[^>]*aria-checked="false"/)
    expect(card(false)).not.toContain('<textarea')
    expect(card(true)).toMatch(/role="switch"[^>]*aria-checked="true"/)
    expect(card(true)).toMatch(/<textarea[^>]*>Slowly<\/textarea>/)
  })
})

describe('the option menu', () => {
  const options = [
    { value: '720p', label: '720p', description: '0.065 USDC / s' },
    { value: '1080p', label: '1080p', description: '0.13 USDC / s' },
  ]
  const menu = (value: string) =>
    renderToStaticMarkup(
      createElement(MenuCard, { id: 'menu', title: 'Quality', note: 'Source 1080p', options, value, onChoose: () => {} }),
    )

  it('is a menu of radio items, named for its setting, with its note', () => {
    const html = menu('720p')
    expect(html).toMatch(/<div[^>]*id="menu"[^>]*role="menu"[^>]*aria-label="Quality"/)
    expect(count(html, 'role="menuitemradio"')).toBe(2)
    expect(html).toContain('Source 1080p')
    expect(html).toContain('0.13 USDC / s')
  })

  it('marks the chosen option and no other', () => {
    const html = menu('1080p')
    expect(count(html, 'aria-checked="true"')).toBe(1)
    expect(html).toMatch(/aria-checked="true"[^>]*>(<[^>]+>)*1080p</)
    expect(html).toMatch(/aria-checked="false"[^>]*>(<[^>]+>)*720p</)
  })

  it('keeps its rows out of the Tab order, for the arrow keys to move between', () => {
    expect(count(menu('720p'), 'tabindex="-1"')).toBe(2)
  })
})

describe('the details of a real edit', () => {
  /** A real edit on the timeline, selected, with the store's job when one is given. */
  function show(live: Parameters<typeof liveLayer>[1] = {}, layer: Partial<EditLayer> = {}, job: Parameters<typeof liveJob>[1] | null = null, sceneOptions: LiveScene = {}): string {
    scene({ ...sceneOptions, job: job === null ? null : liveJob('edit_1', { phase: live.phase ?? 'delivered', ...job }) })
    studio().loadClip(CLIP)
    studio().restoreLiveEdits([liveLayer('edit_1', live, layer)])
    studio().selectLayer('edit_1')
    return render()
  }

  const button = (html: string, label: string) => new RegExp(`<button[^>]*>${label}</button>`).test(html)

  it('delivered: the seller, the model, the exact price paid, the file, and a download with a name that says what it is', () => {
    const html = show({ resultUrl: 'blob:result/1', bytes: 4_404_019 })
    expect(html).toContain('demo/tools/prompt.mp4')
    expect(html).toContain('aria-label="Back to tools"')
    expect(html).toMatch(/<span role="status" class="[^"]*">Ready<\/span>/)
    expect(html).toContain('>Example Video To Video</span>')
    expect(html).toMatch(/Seller<\/dt><dd[^>]*>Example Seller A</)
    expect(html).toMatch(/Quality<\/dt><dd[^>]*>480p</)
    expect(html).toMatch(/Paid<\/dt><dd[^>]*>0\.1625 USDC</)
    expect(html).toMatch(/File<\/dt><dd[^>]*>MP4, 4\.4 MB</)
    expect(html).toMatch(/<a href="blob:result\/1" download="tea-house-edit-with-prompt-2s-7s\.mp4"[^>]*>(<svg[^>]*>.*?<\/svg>)?Download MP4<\/a>/)
    expect(html).toMatch(/What the model was told<\/p><p[^>]*>pencil sketch</)
    expect(html).toMatch(/Start<\/dt><dd[^>]*>0:02\.0</)
    expect(html).toContain('Go to start')
    // Nothing here opens a menu or takes typing: the edit is already bought.
    expect(html).not.toContain('aria-haspopup="menu"')
    expect(html).not.toContain('Sample')
    expect(html).not.toContain('>Area<')
  })

  it('delivered: removing it asks first, and says the paid file stays in Assets', () => {
    const html = show({ resultUrl: 'blob:result/1' })
    expect(html).toMatch(/aria-label="Hide edit"[^>]*aria-pressed="false"/)
    expect(html).toContain('aria-label="Remove edit"')
    expect(html).toContain('Remove this edit?')
    expect(html).toContain('The edit is taken off the timeline. The video you paid for stays in Assets. Undo brings the edit back.')
    expect(button(html, 'Keep edit')).toBe(true)
    expect(button(html, 'Remove edit')).toBe(true)
  })

  it('delivered, hidden: says so, and that hidden edits are left out', () => {
    const html = show({ resultUrl: 'blob:result/1' }, { enabled: false })
    expect(html).toMatch(/<span role="status" class="[^"]*">Hidden<\/span>/)
    expect(html).toMatch(/aria-label="Hide edit"[^>]*aria-pressed="true"/)
    expect(html).toContain('Hidden edits are left out of the result.')
  })

  it('delivered, but the file is not at hand: points to Assets and offers no dead link', () => {
    const html = show({ resultUrl: null })
    expect(html).not.toContain('Download MP4')
    expect(html).not.toContain('<a ')
    expect(html).toContain('The file is kept in Assets. Download it from there.')
    expect(button(html, 'Open Assets')).toBe(true)
  })

  it('delivered, but its file was deleted from Assets: says so, and promises no file anywhere', () => {
    const html = show({ resultUrl: null, resultId: null, missing: true, bytes: 4_404_019 })
    expect(html).toContain('>The file was deleted from Assets</span>')
    expect(html).toContain('This edit was made and paid for, but its file was deleted from Assets, so there is nothing to play or download.')
    expect(html).not.toContain('Download MP4')
    expect(html).not.toContain('Open Assets')
    expect(html).not.toContain('>File<')
    expect(html).toMatch(/Paid<\/dt><dd[^>]*>0\.1625 USDC</)
    expect(html).toContain('Its file was already deleted from Assets.')
    expect(html).not.toContain('stays in Assets')
  })

  it('names a real edit’s preset, kept as an id, by its name', () => {
    const html = show({ resultUrl: 'blob:result/1' }, { kind: 'relight', preset: 'golden-hour', prompt: 'Relight the scene with low, warm golden-hour sun.' })
    expect(html).toMatch(/Preset<\/dt><dd[^>]*>Golden hour</)
    expect(html).toContain('download="tea-house-relight-2s-7s.mp4"')
  })

  it('running: the phase in words, how long it has run, what has happened, and never a percentage of the whole', () => {
    const lines: [LivePhase, string, string][] = [
      ['uploading', 'Sending', 'Sending the cut to the seller.'],
      ['queued', 'Queued', 'The seller has the job. It is waiting its turn.'],
      ['processing', 'Making the video', 'The model is making the video. This can take a few minutes.'],
      ['downloading', 'Downloading 2.2 MB', 'Downloading the finished video: 2.2 MB so far.'],
    ]
    for (const [phase, chip, line] of lines) {
      const html = show({ phase, bytes: phase === 'downloading' ? 2_200_000 : 0 }, {}, { bytes: 2_200_000, log: [{ at: 1_002_000, text: 'Connecting to Example Seller A…' }, { at: 1_031_000, text: 'Seller says: processing' }] })
      expect(html, phase).toMatch(new RegExp(`<span role="status" class="[^"]*">${chip}</span>`))
      expect(html).toContain(line)
      expect(html).toContain('Running for 1 min 15 s. ')
      expect(html).toContain('You pay 0.1625 USDC only when the finished video arrives.')
      expect(html).toMatch(/<div role="log"[^>]*>/)
      expect(html).toMatch(/>2 s<\/span><span[^>]*>Connecting to Example Seller A…</)
      expect(html).toMatch(/>31 s<\/span><span[^>]*>Seller says: processing</)
      expect(html).toMatch(/Price<\/dt><dd[^>]*>0\.1625 USDC</)
      expect(html).not.toContain('>Paid<')
      expect(html).not.toContain('%')
      expect(html).not.toContain('Download MP4')
      expect(html).not.toContain('Try again')
    }
  })

  it('preparing: the true progress of the cut, and nothing to stop yet', () => {
    const html = show({ phase: 'preparing' }, {}, { prepared: 0.42 })
    expect(html).toMatch(/<span role="status" class="[^"]*">Preparing<\/span>/)
    expect(html).toContain('Cutting the selected seconds out of your video, in this browser: 42%.')
    expect(html).toMatch(/role="progressbar"[^>]*aria-valuenow="42"/)
    expect(button(html, 'Stop waiting')).toBe(false)
  })

  it('queued, processing, downloading: waiting can be stopped, and stopping is explained', () => {
    for (const phase of ['queued', 'processing', 'downloading'] as const) {
      const html = show({ phase }, {}, {})
      expect(button(html, 'Stop waiting'), phase).toBe(true)
      expect(html).toContain('Stopping keeps the job. You can resume it later, and nothing is lost or charged by stopping.')
    }
    expect(button(show({ phase: 'uploading' }, {}, {}), 'Stop waiting')).toBe(false)
  })

  it('running, removed: warns that taking it off the timeline does not stop it', () => {
    expect(show({ phase: 'processing' }, {}, {})).toContain('Taking it off the timeline does not stop it: if the video arrives, it is charged and kept in Assets.')
  })

  it('kept: resume or forget, and forgetting asks first and says what is lost', () => {
    const reason = 'The seller stopped answering. The job is kept; resume later.'
    const html = show({ phase: 'kept', failure: { reason, charged: 'no' } }, {}, {})
    expect(html).toMatch(/<span role="status" class="[^"]*">Paused<\/span>/)
    expect(html).toContain('Nobody is waiting for this job right now. It is kept, and can be picked up again.')
    expect(html).toContain(reason)
    expect(button(html, 'Resume')).toBe(true)
    expect(html).toContain('Resuming waits for the video again. You pay 0.1625 USDC only when it arrives.')
    // Once on the card, once in the question.
    expect(count(html, '>Forget this job</button>')).toBe(2)
    expect(html).toContain('Forget this job?')
    expect(html).toContain('A video is charged only when it is downloaded, so forgetting the job means it is never downloaded and never charged, and the video is lost.')
    expect(button(html, 'Keep job')).toBe(true)
    expect(html).not.toContain('Running for')
  })

  it('kept, before the store has the job back: says so and offers nothing it cannot do', () => {
    const html = show({ phase: 'kept', failure: { reason: 'The page was closed while this edit was being made. It is picked up again when you are connected.', charged: 'no' } }, {}, null, NO_WALLET)
    expect(html).toContain('It is picked up again when you are connected.')
    expect(html).toContain('This can be dealt with once the wallet is connected and the network is reached.')
    expect(button(html, 'Resume')).toBe(false)
    expect(html).not.toContain('Forget this job')
  })

  it('price check: both prices, and the higher one on the button that accepts it', () => {
    const html = show({ phase: 'price-check', priceUsdc: '200000' }, {}, { acceptedUsdc: 200_000n })
    expect(html).toMatch(/<span role="status" class="[^"]*">Price changed<\/span>/)
    expect(html).toContain('The seller took the job at a higher price than the one you agreed to. Nothing is downloaded or charged unless you accept.')
    expect(html).toMatch(/You agreed to<\/dt><dd[^>]*>\$0\.17 \(0\.1625 USDC\)</)
    expect(html).toMatch(/The seller asks<\/dt><dd[^>]*>\$0\.20 \(0\.2 USDC\)</)
    expect(html).toMatch(/<button[^>]*>Accept \$0\.20 \(0\.2 USDC\)<\/button>/)
    expect(button(html, 'Decline')).toBe(true)
    expect(html).toContain('Declining ends the job. Nothing is downloaded or charged.')
    expect(html).toMatch(/Price<\/dt><dd[^>]*>0\.2 USDC</)
  })

  it('price check: shows why accepting did not go through', () => {
    const error = 'The seller’s price is 1.2 USDC, above the limit of 1 USDC for one edit. Decline it.'
    const html = show({ phase: 'price-check', priceUsdc: '1200000' }, {}, { acceptedUsdc: 1_200_000n, error })
    expect(html).toMatch(new RegExp(`<p role="alert"[^>]*>${error}</p>`))
  })

  it('price check: a wallet action that failed is not shown as the answer to Accept', () => {
    const html = show({ phase: 'price-check', priceUsdc: '200000' }, {}, { acceptedUsdc: 200_000n }, { error: 'Cancelled in the wallet. Nothing was sent.' })
    expect(html).not.toContain('Cancelled in the wallet')
  })

  it('no answer: says a job may exist, and clearing it asks first', () => {
    const reason = 'The request for this edit got no answer before the page closed. A job may have started at the seller.'
    const html = show({ phase: 'no-answer', failure: { reason, charged: 'unknown' } }, {}, {})
    expect(html).toMatch(/<span role="status" class="[^"]*">No answer<\/span>/)
    expect(html).toContain('so a job may have started at the seller. New edits wait until this is cleared.')
    expect(html).toContain(reason)
    expect(count(html, '>Clear and allow new edits</button>')).toBe(2)
    expect(html).toContain('Clear this request?')
    expect(html).toContain('Clearing it means that job is never downloaded, so it is not charged, and its video is lost.')
    expect(button(html, 'Keep it')).toBe(true)
  })

  it('no answer, found after a reload with its strip unknown: the strip can still clear it', () => {
    scene({ job: liveJob(null, { phase: 'no-answer' }) })
    studio().loadClip(CLIP)
    studio().restoreLiveEdits([liveLayer('edit_1', { phase: 'no-answer', failure: { reason: 'No answer came back.', charged: 'unknown' } })])
    studio().selectLayer('edit_1')
    expect(count(render(), '>Clear and allow new edits</button>')).toBe(2)
  })

  it('failed: the seller’s reason, whether it was charged, and no retry', () => {
    const cases = [
      ['no', 'Nothing was charged.', 'Price'],
      ['yes', 'This was charged.', 'Paid'],
      ['unknown', 'It is not known whether this was charged.', 'Price'],
    ] as const
    for (const [charged, line, term] of cases) {
      const html = show({ phase: 'failed', failure: { reason: 'The seller said: the model rejected the video.', charged } })
      expect(html, charged).toMatch(/<span role="status" class="[^"]*text-danger[^"]*">Failed<\/span>/)
      expect(html).toContain('The seller said: the model rejected the video.')
      expect(html).toContain(`>${line}</p>`)
      expect(html).toMatch(new RegExp(`${term}</dt><dd[^>]*>0\\.1625 USDC<`))
      expect(html).toContain('To try again, make a new edit. Its price is on the button before anything is sent.')
      expect(html).not.toContain('Try again')
      expect(html).not.toContain('Retry')
      expect(html).not.toContain('Download MP4')
      expect(html).not.toContain('role="log"')
    }
  })

  it('offers each phase only its own actions', () => {
    const labels = ['Stop waiting', 'Resume', 'Forget this job', 'Decline', 'Clear and allow new edits', 'Download MP4', 'Accept ']
    const expected: Record<LivePhase, string[]> = {
      preparing: [],
      uploading: [],
      queued: ['Stop waiting'],
      processing: ['Stop waiting'],
      downloading: ['Stop waiting'],
      delivered: ['Download MP4'],
      failed: [],
      kept: ['Resume', 'Forget this job'],
      'price-check': ['Decline', 'Accept '],
      'no-answer': ['Clear and allow new edits'],
    }
    for (const phase of Object.keys(expected) as LivePhase[]) {
      const html = show({ phase, resultUrl: phase === 'delivered' ? 'blob:result/1' : null }, {}, phase === 'delivered' || phase === 'failed' ? null : {})
      const found = labels.filter((label) => new RegExp(`<(button|a)[^>]*>(<svg[^>]*>.*?</svg>)?${label}`).test(html))
      expect(found, phase).toEqual(labels.filter((label) => expected[phase].includes(label)))
    }
  })

  it('shows another edit’s job nothing: the actions belong to the strip the job fills', () => {
    scene({ job: liveJob('edit_other', { phase: 'processing', log: [{ at: 1_002_000, text: 'Not this edit' }] }) })
    studio().loadClip(CLIP)
    studio().restoreLiveEdits([liveLayer('edit_1', { phase: 'kept', failure: null })])
    studio().selectLayer('edit_1')
    const html = render()
    expect(html).not.toContain('Not this edit')
    expect(html).not.toContain('>Resume<')
    expect(html).not.toContain('Stop waiting')
  })
})

describe('the details of a sample edit', () => {
  function sample(overrides: Partial<EditLayer> = {}): string {
    const { live: _live, ...layer } = liveLayer('edit_demo_1', {}, { modelName: 'Wan 2.7 Edit', sellerName: 'Demo Seller One', priceUsd: 0.5, resolution: '720p', ...overrides })
    studio().loadClip(CLIP)
    useStudio.setState({ layers: [layer], selectedLayerId: layer.id })
    return render()
  }

  it('is labelled a sample, with no price, no seller, no model and no download', () => {
    const html = sample()
    expect(html).toMatch(/<span class="[^"]*">Sample edit<\/span>/)
    expect(html).toContain('A sample edit: a placeholder look that no model made and nobody paid for')
    const words = text(html)
    for (const absent of ['Seller', 'Demo Seller One', 'Wan 2.7 Edit', 'Paid', 'Price', '$', 'USDC', 'Download', 'Try again', 'Model']) {
      expect(words, absent).not.toContain(absent)
    }
    expect(html).not.toContain('aria-label="Status"')
  })

  it('still shows what the sample is: the seconds, the quality, the prompt, and whether an area was painted', () => {
    const html = sample({ mask: [{ erase: false, size: 0.08, points: [0.2, 0.2, 0.4, 0.4] }] })
    expect(html).toMatch(/Start<\/dt><dd[^>]*>0:02\.0</)
    expect(html).toMatch(/End<\/dt><dd[^>]*>0:07\.0</)
    expect(html).toMatch(/Quality<\/dt><dd[^>]*>720p</)
    expect(html).toMatch(/Area<\/dt><dd[^>]*>Painted area</)
    expect(html).toMatch(/Prompt<\/p><p[^>]*>pencil sketch</)
    expect(html).toContain('Go to start')
  })

  it('names a preset, its settings and its pictures, and removing it promises nothing about Assets', () => {
    const html = sample({
      kind: 'upscale',
      prompt: '',
      preset: null,
      resolution: '4x',
      settings: [{ label: 'Frame rate', value: '60 FPS' }],
      references: [{ name: 'snow.jpg', url: 'data:image/jpeg;base64,SNOW' }],
    })
    expect(html).toMatch(/Scale<\/dt><dd[^>]*>4x</)
    expect(html).toMatch(/Frame rate<\/dt><dd[^>]*>60 FPS</)
    expect(count(html, 'alt="snow.jpg"')).toBe(1)
    expect(html).not.toContain('aria-label="Remove snow.jpg"')
    expect(html).toContain('The sample edit is taken off the timeline. Undo brings it back.')
    expect(html).not.toContain('Assets')
    const camera = sample({ kind: 'camera', prompt: '', preset: 'Push in' })
    expect(camera).toMatch(/Preset<\/dt><dd[^>]*>Push in</)
    expect(camera).not.toContain('>Area<')
    expect(camera).not.toContain('No prompt')
  })
})

describe('a job whose edit is not on this timeline', () => {
  const button = (html: string, label: string) => new RegExp(`<button[^>]*>${label}</button>`).test(html)

  it('a request that got no answer can be cleared from the tools, with no video open', () => {
    const reason = 'An earlier request got no answer and may have started a job at the seller.'
    scene({ job: liveJob('edit_gone', { phase: 'no-answer', quotedUsdc: 0n, failure: { reason, charged: 'unknown' } }) })
    const html = render()
    expect(html).toContain('aria-label="Edit waiting for you"')
    expect(html).toContain('New edits wait until this is cleared.')
    expect(html).toContain(reason)
    expect(button(html, 'Clear and allow new edits')).toBe(true)
  })

  it('a higher price can be answered while another video is open', () => {
    scene({ job: liveJob('edit_other_video', { phase: 'price-check', acceptedUsdc: 200_000n }) })
    studio().loadClip(CLIP)
    const html = render()
    expect(html).toMatch(/You agreed to<\/dt><dd[^>]*>\$0\.17 \(0\.1625 USDC\)</)
    expect(html).toMatch(/<button[^>]*>Accept \$0\.20 \(0\.2 USDC\)<\/button>/)
    expect(button(html, 'Decline')).toBe(true)
  })

  it('a kept job can be resumed or forgotten, and one found with no record of its edit too', () => {
    for (const layerId of ['edit_gone', null]) {
      scene({ job: liveJob(layerId, { phase: 'kept' }) })
      const html = render()
      expect(button(html, 'Resume')).toBe(true)
      expect(button(html, 'Forget this job')).toBe(true)
      expect(html).toContain('You pay 0.1625 USDC only when it arrives.')
    }
  })

  it('is not shown for a job whose strip is on the timeline, nor for one that is simply running or over', () => {
    scene({ job: liveJob('edit_1', { phase: 'kept' }) })
    studio().loadClip(CLIP)
    studio().restoreLiveEdits([liveLayer('edit_1', { phase: 'kept' })])
    expect(render()).not.toContain('Edit waiting for you')
    for (const phase of ['processing', 'delivered', 'failed'] as const) {
      scene({ job: liveJob('edit_gone', { phase }) })
      expect(render(), phase).not.toContain('Edit waiting for you')
    }
  })
})

describe('the list of edits', () => {
  it('names a real edit by its phase and a sample as a sample', () => {
    const { live: _live, ...sampleLayer } = liveLayer('edit_demo_1', {}, { start: 9, end: 12, fullStart: 9, fullEnd: 12 })
    studio().loadClip(CLIP)
    studio().restoreLiveEdits([liveLayer('edit_1', { phase: 'processing' })])
    useStudio.setState({ layers: [...studio().layers, sampleLayer, { ...sampleLayer, id: 'edit_demo_2', start: 12, end: 14, enabled: false }] })
    const html = render()
    expect(html).toContain('Edits on this video')
    expect(html).toMatch(/>Making the video<\/span><\/button>/)
    expect(html).toMatch(/>Sample<\/span><\/button>/)
    expect(html).toMatch(/>Sample, hidden<\/span><\/button>/)
    expect(html).not.toContain('>Ready<')
  })
})
