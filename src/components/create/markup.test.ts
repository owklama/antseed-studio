import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CreateState, Entry, FamilyChoice } from '../../create'
import { FUNDED, JPEG, MP4, NO_WALLET, testStore, type KitOptions } from '../../create/testKit'
import type { Library } from '../../library'
import { SAMPLE_SELLER_ONE } from '../../network/fixtures/generationSellers'
import type { SavedJob } from '../../network/videoEdit'

/*
  Renders both pages to markup in each of their main states, to catch a piece
  that throws or loses its words. Nothing is measured, clicked or played here.

  The pages read four stores. Each is made to give its current state on the
  server too, so a state is set and the page is rendered as it stands:
  - `useCreate` does so by itself;
  - `useLibrary` is the real library store over a library in memory;
  - `useLive` and `useUi` are stand-ins: the wallet and the windows of the top
    bar are other regions' work.
*/
const live = vi.hoisted(() => ({ facts: { blocker: null as string | null, blockerText: null as string | null }, requestConnect: vi.fn(), openFunding: vi.fn() }))
vi.mock('../../live', () => ({
  useLive: Object.assign(<T,>(selector: (state: typeof live.facts) => T) => selector(live.facts), { getState: () => live.facts }),
}))
vi.mock('../../app/ui', () => ({ useUi: { getState: () => ({ requestConnect: live.requestConnect, openFunding: live.openFunding }) } }))
vi.mock('../../library', async (original) => {
  const actual = await original<typeof import('../../library')>()
  const current = <T,>(selector: (state: ReturnType<typeof actual.useLibrary.getState>) => T) => selector(actual.useLibrary.getState())
  return { ...actual, useLibrary: Object.assign(current, actual.useLibrary) }
})

const { useCreate, imageView, planImage } = await import('../../create')
const { useHandoff, useLibrary, MEMORY_ONLY_NOTICE } = await import('../../library')
const { browserDeps } = await import('../../create/browser')
const { ImagePage, VideoPage } = await import('./CreatePage')
const { FamilyList } = await import('./FamilyRow')
const { receiveHandoff } = await import('./itemActions')

const image = () => renderToStaticMarkup(createElement(ImagePage))
const video = () => renderToStaticMarkup(createElement(VideoPage))
const tags = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

let library: Library

/** The store's state after a real start, copied into the app's store. Not connected unless asked: that is how the app starts. */
async function show(options: KitOptions = {}, change: (state: CreateState) => Partial<CreateState> = () => ({})) {
  const kit = testStore({ connected: false, ...options })
  library = kit.library
  await kit.state().start()
  live.facts.blocker = kit.facts.blocker
  live.facts.blockerText = kit.facts.blockerText
  kit.store.setState(change(kit.state()))
  useCreate.setState(kit.state())
  return kit
}
const connected = (options: KitOptions = {}, change?: (state: CreateState) => Partial<CreateState>) => show({ connected: true, ...options }, change)

const entry = (change: Partial<Entry>): Entry => ({
  id: 'item_1',
  kind: 'image',
  status: 'making',
  prompt: 'a leafcutter ant on wet moss',
  family: 'FLUX 2',
  service: 'flux-2-pro',
  sellerName: 'Sample Seller One',
  sellerPeerId: SAMPLE_SELLER_ONE,
  priceUsdc: '30000',
  charged: 'no',
  width: 1280,
  height: 720,
  duration: null,
  createdAt: Date.now(),
  madeFrom: null,
  settings: {},
  note: null,
  hold: null,
  progress: null,
  file: null,
  ...change,
})

const picture = (name = 'Ant on moss') =>
  library.add({
    origin: 'generated',
    kind: 'image',
    blob: new Blob([JPEG as BlobPart], { type: 'image/jpeg' }),
    name,
    meta: { prompt: 'a leafcutter ant on wet moss', model: 'FLUX 2', seller: 'Sample Seller One', priceUsdc: '30000', madeWith: 'Image page' },
  })
const clip = (madeFrom: string | null = null) =>
  library.add({
    origin: 'generated',
    kind: 'video',
    blob: new Blob([MP4 as BlobPart], { type: 'video/mp4' }),
    name: 'Ant crossing',
    meta: { prompt: 'an ant crosses a leaf', model: 'Seedance 2.0', seller: 'Sample Seller One', priceUsdc: '150000', madeWith: 'Video page', madeFrom },
  })

beforeEach(async () => {
  live.requestConnect.mockClear()
  live.openFunding.mockClear()
  useHandoff.setState({ pending: null })
  await show()
})

describe('the image page', () => {
  it('starts with real models and prices, example prompts, and an offer to connect a wallet', () => {
    const html = image()
    expect(html).toContain('aria-label="Image settings"')
    expect(html).toContain('FLUX 2')
    // The price of the click is on show before a wallet is there.
    expect(tags(html)).toContain('Seller Sample Seller One (cheapest)')
    expect(tags(html)).toContain('Price 0.03 USDC')
    expect(html).toContain('Connect wallet</span>')
    expect(html).toContain('Connect a wallet to generate. Nothing is charged until you press Generate.')
    // The empty page names the model in large letters, over a fan of our own stills that are decoration, not results.
    expect(html).toMatch(/Start creating with<span class="block text-seed">[^<]+<\/span>/)
    expect(html).toContain('Describe a picture, a subject or a style, and a seller on the network makes it.')
    expect(html.split('<img').length - 1).toBe(4)
    expect(html).toMatch(/<div aria-hidden="true" class="relative flex[^"]*"><img/)
    expect(html).toContain('A leafcutter ant carrying a glowing green seed')
    // The note about storage comes with the first result.
    expect(html).toMatch(/<header class="[^"]*hidden[^"]*"/)
  })

  it('floats the composer over the wall: the prompt, the settings as chips, and how many pictures', async () => {
    await connected({}, (state) => ({ image: { ...state.image, prompt: 'an ant', family: 'FLUX 2' } }))
    const html = image()
    expect(html).toMatch(/<aside aria-label="Image settings" class="[^"]*absolute[^"]*bottom-4/)
    expect(html).toMatch(/<textarea[^>]*placeholder="Describe the picture you want"[^>]*>an ant<\/textarea>/)
    for (const chip of ['Shape', 'File', 'Seller']) expect(html).toMatch(new RegExp(`<button[^>]*aria-haspopup="menu"[^>]*>(?:(?!</button>).)*<span class="sr-only">${chip}</span>`))
    expect(html).toMatch(/<div role="group" aria-label="Pictures"[^>]*><button type="button" aria-label="Fewer pictures" disabled=""/)
    expect(tags(html)).toContain('1 /4')
    expect(html).toContain('aria-label="More pictures"')
    // No left column on this page.
    expect(html).not.toContain('Create image')
  })

  it('pretends nothing: no sample mode, no sample results, the brand spelled as it is', () => {
    const html = `${image()}${video()}`
    expect(html).not.toMatch(/sample mode|generate sample|>Sample</i)
    expect(html).not.toContain('AntSeed')
  })

  it('wears the maker’s mark for a family we hold one for', () => {
    expect(image()).toContain('data-brand="bfl"')
  })

  it('states the exact price on the button once it can generate', async () => {
    await connected({}, (state) => ({ image: { ...state.image, prompt: 'an ant' } }))
    expect(image()).toMatch(/<button type="button"[^>]*><span[^>]*>Generate<\/span><span class="tnum[^"]*"><svg.*?<\/svg>0\.03 USDC<\/span><\/button>/)
    // Said once: the button carries the price, so no chip repeats it.
    expect(tags(image())).not.toContain('Price 0.03 USDC')
    await connected({}, (state) => ({ image: { ...state.image, prompt: 'an ant', family: 'Z-Image Turbo' } }))
    const html = image()
    expect(html).toMatch(/<span[^>]*>Generate<\/span><span class="tnum[^"]*"><svg.*?<\/svg>free<\/span><\/button>/)
  })

  it('offers a choice of seller where more than one has the model, naming who the cheapest is', async () => {
    await connected({}, (state) => ({ image: { ...state.image, family: 'FLUX 2' } }))
    const plan = planImage(useCreate.getState().backend, useCreate.getState().catalog.image, useCreate.getState().image)
    const words = tags(image())
    expect(plan.sellers.length).toBe(3)
    expect(image()).toContain('>Seller</span>')
    expect(words).toContain(`Seller ${plan.offer!.sellerName} (cheapest)`)
    // Named once: the price does not repeat it.
    expect(words).not.toContain(`to ${plan.offer!.sellerName}`)

    await connected({}, (state) => ({ image: { ...state.image, family: 'FLUX 2', seller: plan.sellers[2].value } }))
    expect(tags(image())).toContain(`Seller ${plan.sellers[2].label} `)

    await connected({}, (state) => ({ image: { ...state.image, family: 'FLUX 2', seller: 'f'.repeat(40) } }))
    expect(tags(image())).toContain('The seller you chose is not offering this model now, so the cheapest is used.')

    // One seller: nothing to choose, and the price still says who is paid.
    await connected({}, (state) => ({ image: { ...state.image, family: 'GPT Image 2' } }))
    expect(image()).not.toContain('>Seller</span>')
    expect(tags(image())).not.toContain('(cheapest)')
  })

  it('gives the one reason when the wallet is on the wrong network', async () => {
    await connected({}, (state) => ({ image: { ...state.image, prompt: 'an ant' } }))
    live.facts.blocker = 'wrong-network'
    live.facts.blockerText = 'Switch the wallet to Base.'
    const html = image()
    expect(html).toContain('Switch the wallet to Base.')
    expect(html).toMatch(/<button type="button" disabled=""[^>]*><span[^>]*>Generate<\/span>/)
  })

  it('offers to add funds when the free deposit is short', async () => {
    await connected({ account: { ...FUNDED, freeDepositUsdc: 10_000n } }, (state) => ({ image: { ...state.image, prompt: 'an ant' } }))
    const html = image()
    // The button does not spend, so it carries no price; the price stays on show beside the settings.
    expect(html).toMatch(/<span[^>]*>Add funds<\/span><\/button>/)
    // Something the person must do before anything is made: said in the colour of a problem.
    expect(html).toMatch(/<p[^>]*class="[^"]*text-danger[^"]*"[^>]*>This costs 0\.03 USDC and your deposit has 0\.01 USDC free\.<\/p>/)
    expect(tags(html)).toContain('Price 0.03 USDC')
  })

  it('says a paid answer may not arrive, and reads Send anyway after the first click', async () => {
    const change = (state: CreateState): Partial<CreateState> => ({ image: { ...state.image, prompt: 'an ant', family: 'GPT Image 2' } })
    await connected({}, change)
    const first = image()
    expect(first).toContain('A picture from this seller may be too large to reach this browser, and you could pay for one that never arrives. You will be asked once more before it is sent.')
    expect(first).toMatch(/<span[^>]*>Generate<\/span>/)

    await connected({}, (state) => {
      const next = { ...state, ...change(state) } as CreateState
      return { ...change(state), confirming: planImage(next.backend, next.catalog.image, next.image).confirmKey }
    })
    const second = image()
    expect(second).toMatch(/<span[^>]*>Send anyway<\/span><span class="tnum[^"]*"><svg.*?<\/svg>0\.04 USDC<\/span><\/button>/)
    expect(second).toContain('Press again to send it anyway.')
  })

  it('says what it did with a file handed over, and what went wrong', async () => {
    await show({}, (state) => ({ said: { ...state.said, image: 'Prompt and model copied from Ant on moss' } }))
    expect(image()).toMatch(/<p role="status"[^>]*>Prompt and model copied from Ant on moss<\/p>/)
    await show({}, (state) => ({ notice: { ...state.notice, image: 'That file is no longer in your library.' } }))
    expect(image()).toMatch(/<p role="alert"[^>]*>That file is no longer in your library\.<\/p>/)
  })

  it('shows a picture being made with its phase', async () => {
    await connected({}, () => ({ entries: [entry({ progress: { phase: 'making', bytes: 0, text: null } })] }))
    const html = image()
    expect(html).toContain('Making the picture')
    expect(html).toContain('a leafcutter ant on wet moss')
    // One cell of the wall: every tile the same shape, three to a row.
    expect(html).toMatch(/<ul class="grid grid-cols-3[^"]*"><li class="[^"]*aspect-video[^"]*">/)
    expect(html).not.toContain('aspect-ratio:')
    expect(html).not.toContain('Start creating with')
  })

  it('shows the library’s generated pictures, and only those', async () => {
    const asset = await picture()
    await clip()
    await library.add({ origin: 'uploaded', kind: 'image', blob: new Blob([MP4 as BlobPart], { type: 'image/png' }), name: 'holiday.png' })
    const html = image()
    expect(html).toContain('1 picture')
    expect(html).toContain('Kept in this browser, with your other assets.')
    expect(html).not.toContain('Start creating with')
    expect(html).toContain('aria-label="Open picture: a leafcutter ant on wet moss"')
    expect(html).toContain('src="data:image/jpeg;base64,POSTER"')
    expect(html).toContain('aspect-video')
    for (const label of ['Download picture', 'Use this prompt and settings again', 'Animate: start a video from this picture', 'Delete from this browser']) expect(html).toContain(`aria-label="${label}"`)
    expect(html).not.toContain('holiday.png')
    expect(html).not.toContain('an ant crosses a leaf')
    // The same file the Assets page lists.
    expect(useLibrary.getState().assets.map((candidate) => candidate.id)).toContain(asset.id)
  })

  it('shows a failure with the seller’s reason and that it was not charged', async () => {
    await connected({}, () => ({ entries: [entry({ status: 'failed', note: 'The seller refused (HTTP 400): prompt rejected. Nothing was made.' })] }))
    const html = image()
    expect(html).toContain('Not made')
    expect(html).toContain('The seller refused (HTTP 400): prompt rejected. Nothing was made.')
    expect(html).toContain('Not charged')
    expect(html).toContain('Reuse prompt')
    expect(html).toContain('Dismiss')
  })

  it('shows a picture that could not be stored as not saved, with the file to download', async () => {
    const file = { blob: new Blob([JPEG as BlobPart], { type: 'image/jpeg' }), url: 'blob:test/1', name: 'an ant.jpg' }
    await connected({}, () => ({
      entries: [entry({ status: 'unsaved', charged: 'yes', file, note: "The file could not be stored (disk full). Nothing was stored. The picture is only in this tab's memory: download it now, or try saving again." })],
    }))
    const html = image()
    expect(html).toContain('Not saved')
    expect(html).toContain('Charged 0.03 USDC')
    expect(html).toContain('The file could not be stored (disk full).')
    expect(html).toContain('<a href="blob:test/1" download="an ant.jpg"')
    expect(html).toContain('Download picture')
    expect(html).toContain('Save again')
    expect(html).toContain('Discard')
  })

  it('lays out the large preview with what the library knows', async () => {
    const source = await library.add({ origin: 'uploaded', kind: 'image', blob: new Blob([MP4 as BlobPart], { type: 'image/png' }), name: 'start.png' })
    const asset = await clip(source.id)
    await connected({ library: { library, files: undefined as never } }, () => ({ previewId: asset.id }))
    const text = tags(video())
    for (const words of ['Seedance 2.0', 'Prompt an ant crosses a leaf', 'Seller Sample Seller One', 'Paid 0.15 USDC', 'Size 1280 × 720, 5 s', 'Made from start.png', 'Download', 'Open in editing room', 'Reuse', 'Delete']) {
      expect(text).toContain(words)
    }
  })

  it('says when the seller list could not be read', async () => {
    await show({ sellers: async () => Promise.reject(new Error('no relay answered at http://127.0.0.1:8917')) })
    const html = image()
    expect(html).toContain('The seller list could not be read (no relay answered at http://127.0.0.1:8917).')
    expect(html).toContain('None available')
  })

  it('says it is still looking while the relay has found no seller yet', async () => {
    await show({}, (state) => ({ catalog: { ...state.catalog, image: [], video: [] }, searching: true }))
    for (const html of [image(), video()]) {
      expect(html).toContain('Looking for sellers…')
      expect(html).not.toContain('None available')
    }
  })

  it('passes on the library’s word when files will not outlive the tab', () => {
    expect(image()).toContain(MEMORY_ONLY_NOTICE)
  })
})

describe('the model list', () => {
  const families = async (showAdult = false) => {
    const kit = await show()
    const [flux] = kit.state().catalog.image[0].offers
    const adult = (service: string) => ({ name: service, monogram: 'LU', named: false, adult: true, offers: [{ ...flux, id: service, service }] })
    const every = [...kit.state().catalog.image, adult('lustify-sdxl'), adult('lustify-v7'), adult('wai-Illustrious')]
    return planImage(kit.state().backend, every, kit.state().image, showAdult)
  }
  const list = (plan: { families: FamilyChoice[]; adultHidden: number }, props: Record<string, unknown> = {}) =>
    renderToStaticMarkup(
      createElement(FamilyList, { current: 'FLUX 2', families: plan.families, adultHidden: plan.adultHidden, showAdult: false, onShowAdult: () => {}, onChoose: () => {}, ...props }),
    )

  it('lists the named families with their makers’ marks, and keeps the rest closed', async () => {
    const html = list(await families())
    for (const brand of ['bfl', 'openai', 'alibaba']) expect(html).toContain(`data-brand="${brand}"`)
    expect(tags(html)).toContain('FLUX 2 2 sellers from 0.03 USDC')
    expect(html).toMatch(/aria-expanded="false"[^>]*>.*More models/)
    expect(html).not.toContain('example-sketch-1')
    expect(html).not.toContain('Show adult models')
    expect(html).not.toContain('lustify')
  })

  it('opens "More models" with a search field, the raw ids under a monogram, and the adult switch off', async () => {
    const html = list(await families(), { startOpen: true })
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('aria-label="Search more models"')
    expect(html).toContain('example-sketch-1')
    expect(html).toContain('>EX</span>')
    expect(html).toMatch(/<button type="button" role="switch" aria-checked="false"/)
    expect(html).toContain('Show adult models')
    expect(html).toContain('3 models are hidden.')
    expect(html).not.toContain('lustify')
  })

  it('opens by itself when the model in use is one of them', async () => {
    expect(list(await families(), { current: 'example-sketch-1' })).toContain('aria-label="Search more models"')
  })

  it('narrows to what is typed, and says when nothing matches', async () => {
    const plan = await families()
    expect(list(plan, { startOpen: true, startSearch: 'sketch' })).toContain('example-sketch-1')
    const none = list(plan, { startOpen: true, startSearch: 'zzz' })
    expect(none).not.toContain('example-sketch-1')
    expect(none).toContain('No model id has “zzz” in it.')
    // The named families are not searched away.
    expect(none).toContain('GPT Image 2')
  })

  it('lists the adult-marked models once the switch is on', async () => {
    const html = list(await families(true), { startOpen: true, showAdult: true })
    expect(html).toMatch(/<button type="button" role="switch" aria-checked="true"/)
    expect(html).toContain('lustify-sdxl')
    expect(html).toContain('wai-Illustrious')
    expect(html).toContain('Models marked as adult content are listed.')
  })
})

describe('the video page', () => {
  it('starts with real models and prices, and an offer to connect a wallet', () => {
    const html = video()
    expect(html).toContain('Create video')
    expect(html).toContain('Kling 3')
    expect(html).toContain('data-brand="kling"')
    expect(tags(html)).toContain('Price 0.25 USDC')
    expect(html).toContain('Connect wallet</span>')
    // The stage explains itself while it is empty: three steps, each with a small scene.
    expect(html).toContain('Make your video in three steps')
    for (const step of ['Add a first frame', 'Prompt and adjust', 'Generate and keep']) expect(html).toContain(`>${step}</h4>`)
    expect(html).toContain('A slow dolly in on a single ant')
    // The button says what is missing; no line between the price and the button repeats it.
    expect(html.match(/Connect a wallet to generate\./g)).toHaveLength(1)
    expect(html).toMatch(/group-hover\/cta:visible[^"]*invisible[^"]*"><div[^>]*>(<p[^>]*>[^<]*<\/p>)*<p>Connect a wallet to generate\./)
    expect(html).toContain('First frame')
  })

  it('offers every mode the network can serve, and in each the files its model takes', async () => {
    const html = video()
    expect(html).toContain('aria-label="What to make"')
    for (const mode of ['Create', 'Reference', 'Edit', 'Extend', 'Lip sync', 'Upscale']) expect(html).toMatch(new RegExp(`role="radio"[^>]*>${mode}</button>`))
    // Create is a prompt and frames, as it was.
    expect(html).not.toContain('Video to edit')
    expect(html).not.toContain('MP3 or WAV')

    await connected({}, (state) => ({ video: { ...state.video, mode: 'edit', family: 'HappyWan' } }))
    const edit = video()
    expect(edit).toContain('Edit a video')
    expect(edit).toContain('Video to edit')
    expect(edit).toContain('Required')
    expect(edit).toContain('Paid by the video&#x27;s length, in whole seconds')
    expect(edit).not.toContain('>Length<')

    await connected({}, (state) => ({ video: { ...state.video, mode: 'upscale', family: null } }))
    const upscale = video()
    expect(upscale).toContain('Video to upscale')
    expect(upscale).toContain('Enlarge')
    expect(upscale).not.toContain('<textarea')
    expect(edit).toContain('<textarea')
    expect(tags(upscale)).toContain('Price 0.044 USDC')

    await connected({}, (state) => ({ video: { ...state.video, mode: 'reference', family: 'pixverse-v7' } }))
    const reference = video()
    expect(reference).toContain('>References<')
    expect(reference).toContain('Required')
    expect(reference).toContain('Reference video')

    await connected({}, (state) => ({ video: { ...state.video, mode: 'lipsync', family: 'example-avatar-1' } }))
    const lipsync = video()
    expect(lipsync).toContain('MP3 or WAV')
    expect(lipsync).toContain('Portrait')
  })

  it('states the exact price on the button once it can generate', async () => {
    await connected({}, (state) => ({ video: { ...state.video, prompt: 'an ant', family: 'Seedance 2.0', resolution: '480p' } }))
    const html = video()
    expect(html).toContain('<span>Generate</span><span class="tnum order-3">0.15 USDC</span>')
    for (const label of ['Length', 'Resolution', 'Shape', 'Sound']) expect(html).toContain(label)
  })

  it('keeps hints off the page: they are a bubble over the button, shown on hover', async () => {
    await connected({}, (state) => ({ video: { ...state.video, prompt: '', family: 'Seedance 2.0', resolution: '480p' } }))
    const html = video()
    expect(html).toMatch(/group-hover\/cta:visible[^"]*invisible[^"]*"><div[^>]*>(<p[^>]*>[^<]*<\/p>)*<p>Describe the video first<\/p>/)
    expect(html).not.toContain('About this request')
  })

  it('says what a failure costs above 1.00 USDC', async () => {
    await connected({ account: { ...FUNDED, freeDepositUsdc: 9_000_000n } }, (state) => ({ video: { ...state.video, prompt: 'an ant', family: 'Veo 3.1' } }))
    const html = video()
    expect(html).toContain('Above 1.00 USDC the seller keeps an opening fee even if the video fails.')
    expect(html).toContain('<span class="tnum order-3">3.2 USDC</span>')
  })

  it('shows the frame that was handed over and says which model it moved to', async () => {
    const frame = { dataUrl: 'data:image/jpeg;base64,AAAA', name: 'Ant on moss', width: 640, height: 480, sourceId: 'asset_1' }
    await connected({}, (state) => ({
      video: { ...state.video, family: 'Kling 3', firstFrame: frame },
      said: { ...state.said, video: 'Veo 3.1 takes no first frame, so the model is now Kling 3. First frame set from Ant on moss.' },
    }))
    const html = video()
    expect(html).toContain('alt="First frame: Ant on moss"')
    expect(html).toContain('Veo 3.1 takes no first frame, so the model is now Kling 3. First frame set from Ant on moss.')
    expect(html).toContain('aria-label="Remove first frame"')
  })

  it('shows a video being made: queued, then downloading with its bytes', async () => {
    await connected({}, () => ({ entries: [entry({ kind: 'video', progress: { phase: 'queued', bytes: 0, text: null } })] }))
    expect(video()).toContain('Queued')
    await connected({}, () => ({ entries: [entry({ kind: 'video', progress: { phase: 'downloading', bytes: 2_200_000, text: null } })] }))
    expect(video()).toContain('Downloading 2.2 MB')
  })

  it('shows a kept job as paused, waiting for the wallet, with the ways out', async () => {
    const job = { jobId: 'job_1', tag: 'item_1' } as SavedJob
    await show({}, (state) => ({
      pending: { job, unansweredSince: null },
      entries: [entry({ kind: 'video', status: 'held', hold: 'kept', note: 'This video is waiting at the seller. Connect your wallet to pick it up; the job is kept.' })],
      video: { ...state.video, prompt: 'an ant' },
    }))
    const html = video()
    expect(html).toContain('Paused')
    expect(html).toContain('This video is waiting at the seller. Connect your wallet to pick it up; the job is kept.')
    expect(html).toContain('Resume')
    expect(html).toContain('Give it up')
    expect(html).toContain('Connect wallet</span>')
  })

  it('refuses a second video while one is remembered, with the price still shown', async () => {
    const job = { jobId: 'job_1', tag: 'item_1' } as SavedJob
    await connected({}, (state) => ({ pending: { job, unansweredSince: null }, video: { ...state.video, prompt: 'an ant', family: 'Seedance 2.0', resolution: '480p' } }))
    const html = video()
    expect(html).toContain('A video is being made. One at a time, so nothing is bought twice.')
    expect(html).toMatch(/<button type="button" disabled=""[^>]*><span>Generate<\/span><span class="tnum order-3">0\.15 USDC<\/span>/)
  })

  it('asks before downloading a video the seller priced above the button', async () => {
    await connected({}, () => ({
      entries: [entry({ kind: 'video', status: 'held', hold: 'price', priceUsdc: '150001', note: 'The seller accepted at 0.150001 USDC, above the 0.15 USDC on the button. Nothing is downloaded or charged unless you accept.' })],
    }))
    const html = video()
    expect(html).toContain('Waiting for your yes')
    expect(html).toContain('Accept and download')
    expect(html).toContain('above the 0.15 USDC on the button')
  })

  it('offers to clear an unanswered request, in words that name the risk', async () => {
    await connected({}, (state) => ({ pending: { job: null, unansweredSince: 5 }, video: { ...state.video, prompt: 'an ant' } }))
    const html = video()
    expect(html).toContain('An earlier request got no answer and may have started a video.')
    expect(html).toContain('I accept that risk: clear it')
  })

  it('shows a finished video from the library with its length and the way into the editing room', async () => {
    await clip()
    await picture()
    const html = video()
    expect(html).toContain('1 video')
    expect(html).toContain('aria-label="Open video: an ant crosses a leaf"')
    expect(html).toContain('5 s')
    expect(html).toContain('aria-label="Open in the editing room"')
    // One action for each thing a seller's model can do with a video.
    for (const hint of ['Edit: describe a change to this video', 'Extend: continue this video', 'Upscale: enlarge this video']) expect(html).toContain(`aria-label="${hint}"`)
    expect(html).not.toContain('Animate: start a video from this picture')
    expect(html).not.toContain('a leafcutter ant on wet moss')
  })

  it('has nothing to offer when no seller sells videos to a browser', async () => {
    await show({}, (state) => ({ catalog: { ...state.catalog, video: [] } }))
    const html = video()
    expect(html).toContain('No seller offers videos to a browser right now.')
    expect(html).toContain('None available')
  })
})

describe('files handed over from the Assets page', () => {
  it('takes a first frame on the Video page, once', async () => {
    const kit = await connected()
    const asset = await picture()
    useHandoff.getState().give({ to: 'video-first-frame', assetId: asset.id })
    // The Image page leaves it alone: it is not meant for it.
    expect(await receiveHandoff('image')).toBe(false)
    expect(useHandoff.getState().pending).not.toBeNull()

    expect(await receiveHandoff('video')).toBe(true)
    expect(useHandoff.getState().pending).toBeNull()
    expect(kit.state().video.firstFrame).toMatchObject({ sourceId: asset.id, name: 'Ant on moss' })
    expect(kit.state().said.video).toBe('First frame set from Ant on moss.')
    expect(await receiveHandoff('video')).toBe(false)
  })

  it('takes a video on the Video page in the mode it was sent for', async () => {
    const kit = await connected()
    const asset = await clip()
    useHandoff.getState().give({ to: 'video-source', assetId: asset.id, mode: 'extend' })
    expect(await receiveHandoff('image')).toBe(false)
    expect(await receiveHandoff('video')).toBe(true)
    expect(useHandoff.getState().pending).toBeNull()
    expect(kit.state().video).toMatchObject({ mode: 'extend', sourceVideo: { sourceId: asset.id } })
    useCreate.setState(kit.state())
    expect(video()).toContain('Video to extend')
  })

  it('hands a picture to the Image page, which copies its prompt and model while no model takes a picture', async () => {
    const kit = await connected()
    const asset = await picture()
    useHandoff.getState().give({ to: 'image-source', assetId: asset.id })
    expect(await receiveHandoff('image')).toBe(true)
    expect(kit.state().image).toMatchObject({ prompt: 'a leafcutter ant on wet moss', family: 'FLUX 2' })
    expect(kit.state().said.image).toBe('No image model on the network takes a picture to work from right now. Prompt and model copied from Ant on moss.')
    useCreate.setState(kit.state())
    expect(image()).toContain('Prompt and model copied from Ant on moss')
  })
})

describe('the app’s side of the store', () => {
  it('opens the top bar’s windows through useUi, and reads the blocker from useLive', () => {
    const deps = browserDeps()
    expect(deps.backend.connected).toBe(false)
    deps.ask.connect()
    expect(live.requestConnect).toHaveBeenCalledTimes(1)
    deps.ask.fund(20_000n)
    expect(live.openFunding).toHaveBeenCalledWith(20_000n)
    live.facts.blocker = 'other-tab'
    live.facts.blockerText = 'The studio is open in another tab. Close that tab, then reload this one.'
    expect(deps.live()).toEqual({ blocker: 'other-tab', blockerText: 'The studio is open in another tab. Close that tab, then reload this one.' })
  })

  it('draws the same button the store acts on', async () => {
    const kit = await show({}, (state) => ({ image: { ...state.image, prompt: 'an ant' } }))
    expect(imageView(kit.state(), NO_WALLET).button.label).toBe('Connect wallet')
    expect(image()).toMatch(/<span[^>]*>Connect wallet<\/span><\/button>/)
  })
})

describe('the media picker', () => {
  it('lists one origin at a time, newest first, and only pictures where only pictures fit', async () => {
    const { pickerFiles } = await import('./pickerFiles')
    const file = (id: string, origin: string, kind: string, createdAt: number) => ({ id, origin, kind, createdAt, bytes: 1 }) as never
    const all = [file('a', 'uploaded', 'image', 1), file('b', 'uploaded', 'video', 3), file('c', 'generated', 'image', 2), file('d', 'uploaded', 'image', 5)]
    expect(pickerFiles(all, 'uploaded', 'all').map((each) => each.id)).toEqual(['d', 'b', 'a'])
    expect(pickerFiles(all, 'uploaded', 'image').map((each) => each.id)).toEqual(['d', 'a'])
    expect(pickerFiles(all, 'generated', 'all').map((each) => each.id)).toEqual(['c'])
  })

  it('offers an upload and the three origins, and names itself without showing the name', async () => {
    const { MediaPicker } = await import('./MediaPicker')
    const markup = renderToStaticMarkup(createElement(MediaPicker, { label: 'Choose a first frame', only: 'image', onPick: () => {}, onClose: () => {} }))
    for (const word of ['Uploads', 'Generations', 'Edits', 'Upload media', 'aria-label="Choose a first frame"']) expect(markup).toContain(word)
    expect(markup).not.toContain('>Choose a first frame<')
    expect(markup).not.toContain('aria-label="Kind of file"')
  })
})

describe('the video banner', () => {
  it('plays one clip per model, the same each time, and not the same for all', async () => {
    const { bannerClip } = await import('./bannerClip')
    const names = ['Seedance 2.5', 'Kling 3', 'Veo 3.1', 'Wan 2.6', 'Sora 2', 'Hailuo 2.3', 'LTX 2', 'PixVerse 5']
    for (const name of names) expect(bannerClip(name)).toBe(bannerClip(name))
    expect(new Set(names.map(bannerClip)).size).toBeGreaterThan(3)
    expect(bannerClip(null)).toBe('/demo/home/video.mp4')
  })
})
