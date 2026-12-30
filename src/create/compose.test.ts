import { describe, expect, it } from 'vitest'
import { SAMPLE_SELLERS } from '../network/fixtures/generationSellers'
import { imageOffers, videoGenOffers } from '../network/generationOffers'
import { quoteImages } from '../network/imageRequest'
import { quoteVideoGen } from '../network/videoGenRequest'
import type { AccountFacts, VideoPending } from './backend'
import { isAdultModel } from './adultModels'
import { EMPTY_IMAGE_DRAFT, EMPTY_VIDEO_DRAFT, exactPrice, familiesIn, familyForFirstFrame, generateButton, menuSections, planImage, planVideo, videoModes, type ButtonFacts, type Clip, type Frame, type SoundFile } from './compose'
import { groupFamilies, visibleFamilies } from './families'
import { type LiveBlocker } from '../live/mode'

const quoter = { quoteImages, quoteVideo: quoteVideoGen }
const images = groupFamilies('image', imageOffers(SAMPLE_SELLERS))
const videos = groupFamilies('video', videoGenOffers(SAMPLE_SELLERS))
const frame: Frame = { dataUrl: 'data:image/jpeg;base64,/9j/4AAQ', name: 'frame.jpg', width: 1280, height: 720, sourceId: null }

describe('families', () => {
  it('groups offers under the names the menus use, known families first', () => {
    expect(images.map((family) => `${family.name} (${family.offers.length})`)).toEqual(['FLUX 2 (2)', 'GPT Image 2 (1)', 'Z-Image Turbo (1)', 'example-sketch-1 (1)'])
    expect(familiesIn(videos, 'create').map((family) => `${family.name} (${family.offers.length})`)).toEqual(['Kling 3 (2)', 'Seedance 2.0 (2)', 'Veo 3.1 (1)'])
  })

  it('lists the text and the picture mode of a model no rule knows as one entry', () => {
    const [text, picture] = videoGenOffers(SAMPLE_SELLERS)
    const loose = groupFamilies('video', [
      { ...text, id: 'a', service: 'example-newmodel-text-to-video' },
      { ...picture, id: 'b', service: 'example-newmodel-image-to-video' },
    ])
    expect(loose.map((family) => `${family.name} (${family.offers.length})`)).toEqual(['example-newmodel (2)'])
  })

  it('gives a known family its monogram and an unknown model its first letters', () => {
    expect(images.find((family) => family.name === 'FLUX 2')?.monogram).toBe('F')
    expect(images.find((family) => family.name === 'example-sketch-1')?.monogram).toBe('EX')
  })
})

describe('the model list', () => {
  const [flux] = imageOffers(SAMPLE_SELLERS)
  const withAdult = groupFamilies('image', [
    ...imageOffers(SAMPLE_SELLERS),
    { ...flux, id: 'x/lustify', service: 'lustify-sdxl' },
    { ...flux, id: 'x/venice-lustify', service: 'venice-lustify-v7' },
    { ...flux, id: 'x/wai', service: 'wai-Illustrious' },
    { ...flux, id: 'x/anime', service: 'example-anime-9' },
  ])

  it('marks the families a rule names, and lists them first', () => {
    expect(images.map((family) => `${family.name}: ${family.named ? 'named' : 'raw id'}`)).toEqual(['FLUX 2: named', 'GPT Image 2: named', 'Z-Image Turbo: named', 'example-sketch-1: raw id'])
    expect(familiesIn(videos, 'create').every((family) => family.named)).toBe(true)
  })

  it('knows the adult-marked ids seen on the network, and plain markers, and nothing else', () => {
    for (const id of ['lustify-sdxl', 'lustify-v7', 'lustify-v8', 'venice-lustify-sdxl', 'venice-lustify-v7', 'venice-lustify-v8', 'wai-Illustrious', 'venice-wai-illustrious']) {
      expect(isAdultModel(id), id).toBe(true)
    }
    for (const id of ['some-nsfw-model', 'flux-uncensored', 'adult-xl', 'model/hentai/v2', 'XXX-diffusion']) expect(isAdultModel(id), id).toBe(true)
    for (const id of ['flux-2-pro', 'gpt-image-2', 'z-image-turbo', 'seedance-2-0-text-to-video', 'example/kling-video/v3/standard/text-to-video', 'adultery-of-colours', 'waifu-free']) {
      expect(isAdultModel(id), id).toBe(false)
    }
  })

  it('leaves adult-marked models out unless the switch is on', () => {
    expect(withAdult.filter((family) => family.adult).map((family) => family.name)).toEqual(['lustify-sdxl', 'venice-lustify-v7', 'wai-Illustrious'])
    expect(visibleFamilies(withAdult, false).map((family) => family.name)).toEqual(['FLUX 2', 'GPT Image 2', 'Z-Image Turbo', 'example-anime-9', 'example-sketch-1'])
    expect(visibleFamilies(withAdult, true)).toHaveLength(8)

    const hidden = planImage(quoter, withAdult, EMPTY_IMAGE_DRAFT)
    expect(hidden.families.some((family) => family.adult)).toBe(false)
    expect(hidden.adultHidden).toBe(3)
    // A hidden model cannot be the one in use, even when the draft names it.
    expect(planImage(quoter, withAdult, { ...EMPTY_IMAGE_DRAFT, family: 'lustify-sdxl' }).family?.name).toBe('FLUX 2')

    const shown = planImage(quoter, withAdult, { ...EMPTY_IMAGE_DRAFT, family: 'lustify-sdxl' }, true)
    expect(shown.family?.name).toBe('lustify-sdxl')
    expect(shown.adultHidden).toBe(0)
  })

  it('keeps raw-id models in "More models", and searches them by any words of the id', () => {
    const choices = planImage(quoter, withAdult, EMPTY_IMAGE_DRAFT, true).families
    const all = menuSections(choices)
    expect(all.named.map((family) => family.name)).toEqual(['FLUX 2', 'GPT Image 2', 'Z-Image Turbo'])
    expect(all.more.map((family) => family.name)).toEqual(['example-anime-9', 'example-sketch-1', 'lustify-sdxl', 'venice-lustify-v7', 'wai-Illustrious'])
    expect(all.moreTotal).toBe(5)

    expect(menuSections(choices, 'LUSTIFY').more.map((family) => family.name)).toEqual(['lustify-sdxl', 'venice-lustify-v7'])
    expect(menuSections(choices, 'example  9').more.map((family) => family.name)).toEqual(['example-anime-9'])
    const none = menuSections(choices, 'nothing-like-it')
    expect(none.more).toEqual([])
    // The search never touches the named families, and the count stays the group's own.
    expect(none.named).toHaveLength(3)
    expect(none.moreTotal).toBe(5)
  })
})

describe('price labels', () => {
  it('states the exact price for the button', () => {
    expect(exactPrice(0n)).toBe('free')
    expect(exactPrice(20_000n)).toBe('0.02 USDC')
    expect(exactPrice(159_250n)).toBe('0.15925 USDC')
    expect(exactPrice(5_000_000n)).toBe('5.0 USDC')
  })
})

describe('planning a picture', () => {
  it('lists every family with the price it starts at', () => {
    const plan = planImage(quoter, images, EMPTY_IMAGE_DRAFT)
    expect(plan.families.map((family) => `${family.name}: ${family.priceText}, ${family.sellers}`)).toEqual([
      'FLUX 2: from 0.03 USDC, 2',
      'GPT Image 2: from 0.04 USDC, 1',
      'Z-Image Turbo: Free, 1',
      'example-sketch-1: from 0.005 USDC, 1',
    ])
  })

  it('starts a family at its cheapest size, which need not be the first one listed', () => {
    // A seller that charges more for its first size than for the others.
    const bySize = {
      ...quoter,
      quoteImages: (...[offer, input, count]: Parameters<typeof quoteImages>) => {
        const quote = quoteImages(offer, input, count)
        return quote.ok && input.size === '1024x1024' ? { ...quote, usdc: quote.usdc * 3n, each: quote.each * 3n } : quote
      },
    }
    const flux = planImage(bySize, images, EMPTY_IMAGE_DRAFT).families.find((family) => family.name === 'FLUX 2')
    expect(flux?.priceText).toBe('from 0.03 USDC')
  })

  it('starts on the first family, its cheapest seller, and that seller’s first size', () => {
    const plan = planImage(quoter, images, EMPTY_IMAGE_DRAFT)
    expect(plan.family?.name).toBe('FLUX 2')
    expect(plan.offer?.sellerName).toBe('Sample Seller One')
    expect(plan.input).toEqual({ prompt: '', size: '1024x1024', format: 'jpeg', references: [] })
    expect(plan.maxReferences).toBe(0)
    expect(plan.formats?.map((format) => format.label)).toEqual(['JPEG', 'WebP'])
    expect(plan.quote).toEqual({ ok: false, reason: 'Describe the picture first' })
    // The price is known before a word is written.
    expect(plan.priceUsdc).toBe(30_000n)
    expect(plan.risk).toBeNull()
  })

  it('finds a family by the name the top bar passes, whatever its case', () => {
    expect(planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, family: 'z-image turbo' }).family?.name).toBe('Z-Image Turbo')
    expect(planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, family: 'No Such Model' }).family?.name).toBe('FLUX 2')
  })

  it('prices the click and clamps the count', () => {
    const plan = planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, prompt: 'an ant', count: 3, size: '1280x720' })
    expect(plan.quote).toEqual({ ok: true, usdc: 90_000n, each: 30_000n })
    expect(plan.input.size).toBe('1280x720')
    expect(planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, count: 9 }).count).toBe(4)
  })

  it('offers no size or format where the seller takes none, and doubts that a paid picture will fit', () => {
    const plan = planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, family: 'GPT Image 2', prompt: 'an ant', size: '1024x1024' })
    expect(plan.sizes).toEqual([])
    expect(plan.input.size).toBe('')
    expect(plan.formats).toBeNull()
    expect(plan.quote).toEqual({ ok: true, usdc: 40_000n, each: 40_000n })
    expect(plan.risk).toBe('A picture from this seller may be too large to reach this browser, and you could pay for one that never arrives.')
  })

  it('doubts a paid picture above 1024 px on its long side, and not one at 1024', () => {
    const wide = planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, prompt: 'an ant', size: '1280x720' })
    expect(wide.risk).toBe('At 1280 × 720 the picture may be too large to reach this browser, and you could pay for one that never arrives.')
    expect(planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, prompt: 'an ant', size: '896x1152' }).risk).toContain('At 896 × 1152')
    expect(planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, prompt: 'an ant', size: '1024x1024' }).risk).toBeNull()
  })

  it('doubts nothing when the Antseed app is the buyer, whose answers are not held to one browser frame', () => {
    const throughApp = { ...quoter, browserPath: false }
    expect(planImage(throughApp, images, { ...EMPTY_IMAGE_DRAFT, family: 'GPT Image 2', prompt: 'an ant' }).risk).toBeNull()
    expect(planImage(throughApp, images, { ...EMPTY_IMAGE_DRAFT, prompt: 'an ant', size: '1280x720' }).risk).toBeNull()
    expect(planImage({ ...quoter, browserPath: true }, images, { ...EMPTY_IMAGE_DRAFT, prompt: 'an ant', size: '1280x720' }).risk).not.toBeNull()
  })

  it('names exactly what a confirmation is for', () => {
    const draft = { ...EMPTY_IMAGE_DRAFT, prompt: 'an ant', size: '1280x720' }
    const key = planImage(quoter, images, draft).confirmKey
    expect(key).not.toBeNull()
    expect(planImage(quoter, images, { ...draft, prompt: 'a beetle' }).confirmKey).toBe(key)
    for (const change of [{ count: 2 }, { size: '720x1280' }, { format: 'webp' as const }, { family: 'GPT Image 2' }]) {
      expect(planImage(quoter, images, { ...draft, ...change }).confirmKey).not.toBe(key)
    }
    expect(planImage(quoter, images, { ...draft, prompt: '' }).confirmKey).toBeNull()
  })

  it('has no doubt about a free model', () => {
    expect(planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, family: 'Z-Image Turbo', prompt: 'an ant' }).risk).toBeNull()
  })

  it('has nothing to offer without families', () => {
    expect(planImage(quoter, [], EMPTY_IMAGE_DRAFT)).toMatchObject({ families: [], family: null, offer: null, quote: null })
  })
})

describe('planning a video', () => {
  const seedance = { ...EMPTY_VIDEO_DRAFT, family: 'Seedance 2.0', prompt: 'an ant' }

  it('lists every family with the price of its shortest, smallest clip', () => {
    expect(planVideo(quoter, videos, EMPTY_VIDEO_DRAFT).families.map((family) => `${family.name}: ${family.priceText}`)).toEqual([
      'Kling 3: from 0.25 USDC',
      'Seedance 2.0: from 0.15 USDC',
      'Veo 3.1: from 3.2 USDC',
    ])
  })

  it('finds the first model that can start from a picture', () => {
    expect(familyForFirstFrame(videos)?.name).toBe('Kling 3')
    expect(familyForFirstFrame(videos.filter((family) => family.name === 'Veo 3.1'))).toBeNull()
  })

  it('uses the text model from a prompt alone and fits the settings to its lists', () => {
    const plan = planVideo(quoter, videos, seedance)
    expect(plan.offer?.service).toBe('seedance-2-0-text-to-video')
    expect(plan.input).toMatchObject({ seconds: 5, resolution: '720p', aspectRatio: '16:9', firstFrame: null, sound: true })
    expect(plan.quote).toEqual({ ok: true, usdc: 300_000n })
    expect(plan.durations).toEqual([
      { value: '5', label: '5 s', description: '0.3 USDC' },
      { value: '10', label: '10 s', description: '0.6 USDC' },
    ])
    expect(plan.resolutions.map((choice) => `${choice.label} ${choice.description}`)).toEqual(['480p 0.15 USDC', '720p 0.3 USDC'])
    // No "Auto" without a first frame: a listed shape is always sent then, so the row would choose nothing.
    expect(plan.aspectRatios.map((choice) => choice.label)).toEqual(['16:9', '9:16', '1:1'])
    expect(plan).toMatchObject({ takesFirstFrame: true, takesLastFrame: true, needsFirstFrame: false, soundChoice: true, misfit: null, caution: null })
  })

  it('switches to the model that takes frames once one is given, and sends no shape', () => {
    const plan = planVideo(quoter, videos, { ...seedance, firstFrame: frame, aspectRatio: '16:9' })
    expect(plan.offer?.service).toBe('seedance-2-0-image-to-video')
    expect(plan.input).toMatchObject({ aspectRatio: '', firstFrame: frame.dataUrl })
    expect(plan.aspectRatios).toEqual([])
    expect(plan.needsFirstFrame).toBe(true)
    expect(plan.quote).toEqual({ ok: true, usdc: 350_000n })
  })

  it('warns when the seller does not list its lengths, and shows no cell for what it does not list', () => {
    const plan = planVideo(quoter, videos, { ...EMPTY_VIDEO_DRAFT, family: 'Kling 3', prompt: 'an ant' })
    expect(plan.offer?.service).toBe('example/kling-video/v3/standard/text-to-video')
    expect(plan.resolutions).toEqual([])
    expect(plan.aspectRatios).toEqual([])
    expect(plan.caution).toContain('does not list the lengths')
    expect(plan.quote).toEqual({ ok: true, usdc: 250_000n })
  })

  it('explains a family that cannot take what was given', () => {
    const plan = planVideo(quoter, videos, { ...EMPTY_VIDEO_DRAFT, family: 'Veo 3.1', prompt: 'an ant', firstFrame: frame })
    expect(plan.offer).toBeNull()
    expect(plan.misfit).toBe('Veo 3.1 takes no first frame here. Remove it or choose another model.')
  })

  it('passes on the quote’s refusal', () => {
    const unwritten = planVideo(quoter, videos, { ...seedance, prompt: '' })
    expect(unwritten.quote).toEqual({ ok: false, reason: 'Describe the video first' })
    expect(unwritten.priceUsdc).toBe(300_000n)
  })

  it('says what a failure costs above 1.00 USDC', () => {
    const veo = planVideo(quoter, videos, { ...EMPTY_VIDEO_DRAFT, family: 'Veo 3.1', prompt: 'an ant' })
    expect(veo.quote).toEqual({ ok: true, usdc: 3_200_000n })
    expect(veo.caution).toBe('Above 1.00 USDC the seller keeps an opening fee even if the video fails.')
    expect(planVideo(quoter, videos, seedance).caution).toBeNull()
  })
})

describe('the button', () => {
  const account: AccountFacts = { networkReachable: true, freeDepositUsdc: 1_000_000n }
  const pending: VideoPending = { job: null, unansweredSince: null }
  const facts = (change: Partial<ButtonFacts> = {}): ButtonFacts => ({
    kind: 'image',
    catalog: 'ready',
    catalogError: null,
    hasFamilies: true,
    connected: true,
    live: { blocker: null, blockerText: null },
    misfit: null,
    quote: { ok: true, usdc: 20_000n, each: 20_000n },
    priceUsdc: 20_000n,
    account,
    busy: false,
    pending,
    risk: null,
    confirmed: false,
    ...change,
  })

  it('states its exact price and can be pressed when everything is in place', () => {
    expect(generateButton(facts())).toEqual({ label: 'Generate', price: '0.02 USDC', action: 'generate', shortBy: null, disabled: false, message: null, tone: 'quiet' })
  })

  it('says free for a $0 offer, and needs no deposit for it', () => {
    const free = facts({ quote: { ok: true, usdc: 0n, each: 0n }, priceUsdc: 0n, account: { networkReachable: true, freeDepositUsdc: null } })
    expect(generateButton(free)).toMatchObject({ label: 'Generate', price: 'free', action: 'generate', disabled: false })
  })

  it('reads Connect wallet with no wallet, whatever else is missing', () => {
    const live = { blocker: 'no-wallet' as const, blockerText: 'Connect a wallet to make real edits.' }
    const account = { networkReachable: true, freeDepositUsdc: null }
    for (const change of [{}, { quote: { ok: false as const, reason: 'Describe the picture first' } }, { misfit: 'Add a first frame.' }, { connected: true }]) {
      expect(generateButton(facts({ connected: false, live, account, ...change }))).toEqual({
        label: 'Connect wallet',
        price: null,
        action: 'connect',
        shortBy: null,
        disabled: false,
        message: 'Connect a wallet to generate. Nothing is charged until you press Generate.',
        tone: 'quiet',
      })
    }
  })

  it('gives the reason in one line when the wallet or the buyer is in the way', () => {
    const blocked = (blocker: LiveBlocker, blockerText: string | null) => generateButton(facts({ connected: false, live: { blocker, blockerText } }))
    expect(blocked('wrong-network', 'Switch the wallet to Base.')).toMatchObject({ label: 'Generate', price: '0.02 USDC', action: null, disabled: true, message: 'Switch the wallet to Base.' })
    expect(blocked('other-tab', 'The studio is open in another tab. Close that tab, then reload this one.').message).toBe('The studio is open in another tab. Close that tab, then reload this one.')
    expect(blocked('starting', 'Connecting to the network…').message).toBe('Connecting to the network…')
    expect(blocked('client-error', null).message).toBe('The network is not ready yet.')
    // The live store has no complaint, but no buyer has been handed over yet.
    expect(generateButton(facts({ connected: false }))).toMatchObject({ disabled: true, action: null, message: 'Connecting to the network…' })
    // A blocker counts even while a buyer is still attached.
    expect(blocked('wrong-network', 'Switch the wallet to Base.').disabled).toBe(true)
    expect(generateButton(facts({ live: { blocker: 'wrong-network', blockerText: 'Switch the wallet to Base.' } })).disabled).toBe(true)
  })

  it('reads Add funds when the free deposit is short, with what it is short by', () => {
    expect(generateButton(facts({ account: { networkReachable: true, freeDepositUsdc: 5_000n } }))).toEqual({
      label: 'Add funds',
      price: null,
      action: 'fund',
      shortBy: 15_000n,
      disabled: false,
      message: 'This costs 0.02 USDC and your deposit has 0.005 USDC free.',
      tone: 'problem',
    })
    expect(generateButton(facts({ account: { networkReachable: true, freeDepositUsdc: 0n } }))).toMatchObject({ action: 'fund', shortBy: 20_000n })
    expect(generateButton(facts({ account: { networkReachable: true, freeDepositUsdc: 20_000n } })).action).toBe('generate')
    expect(generateButton(facts({ account: { networkReachable: true, freeDepositUsdc: null } }))).toMatchObject({ disabled: true, message: 'Reading your deposit…' })
  })

  it('asks for a second click on a doubtful paid picture', () => {
    const risk = 'At 1280 × 720 the picture may be too large to reach this browser, and you could pay for one that never arrives.'
    expect(generateButton(facts({ risk }))).toEqual({
      label: 'Generate',
      price: '0.02 USDC',
      action: 'confirm',
      shortBy: null,
      disabled: false,
      message: `${risk} You will be asked once more before it is sent.`,
      tone: 'quiet',
    })
    expect(generateButton(facts({ risk, confirmed: true }))).toEqual({
      label: 'Send anyway',
      price: '0.02 USDC',
      action: 'generate',
      shortBy: null,
      disabled: false,
      message: `${risk} Press again to send it anyway.`,
      tone: 'problem',
    })
    // Funds come first: nothing is confirmed that cannot be paid for.
    expect(generateButton(facts({ risk, confirmed: true, account: { networkReachable: true, freeDepositUsdc: 0n } })).action).toBe('fund')
  })

  it('is off, with the reason, in every other state that cannot generate', () => {
    const off = (change: Partial<ButtonFacts>) => {
      const button = generateButton(facts(change))
      expect(button).toMatchObject({ disabled: true, action: null })
      return button.message
    }
    expect(off({ catalog: 'loading' })).toBe('Reading what the network offers…')
    expect(off({ catalog: 'error', catalogError: 'The seller list could not be read (offline).' })).toBe('The seller list could not be read (offline).')
    expect(off({ hasFamilies: false })).toBe('No seller offers pictures to a browser right now.')
    expect(off({ kind: 'video', hasFamilies: false })).toBe('No seller offers videos to a browser right now.')
    expect(off({ misfit: 'Kling 3 starts from a picture here. Add a first frame.' })).toBe('Kling 3 starts from a picture here. Add a first frame.')
    expect(off({ quote: null })).toBe('No seller can be priced for this model right now.')
    expect(off({ quote: { ok: false, reason: 'Describe the picture first' } })).toBe('Describe the picture first')
    expect(off({ quote: { ok: false, reason: 'This is above the 5.00 USDC limit for one generation' }, priceUsdc: null })).toBe('This is above the 5.00 USDC limit for one generation')
    expect(off({ busy: true })).toBe('Making your pictures…')
  })

  it('never starts a second video while one is remembered or unanswered', () => {
    const job = { jobId: 'job_1' } as NonNullable<VideoPending['job']>
    const video = { kind: 'video' as const, quote: { ok: true as const, usdc: 150_000n }, priceUsdc: 150_000n }
    const running = generateButton(facts({ ...video, pending: { job, unansweredSince: null } }))
    expect(running).toMatchObject({ disabled: true, price: '0.15 USDC', message: 'A video is being made. One at a time, so nothing is bought twice.' })
    const unanswered = generateButton(facts({ ...video, pending: { job: null, unansweredSince: 5 } }))
    expect(unanswered).toMatchObject({ disabled: true, tone: 'problem' })
    expect(unanswered.message).toContain('got no answer')
    // A remembered video does not hold up pictures.
    expect(generateButton(facts({ pending: { job, unansweredSince: 5 } })).disabled).toBe(false)
  })
})

describe('choosing who is paid', () => {
  const flux = images.find((family) => family.name === 'FLUX 2')!
  const peers = [...new Set(flux.offers.map((offer) => offer.peerId))]
  const draft = { ...EMPTY_IMAGE_DRAFT, family: 'FLUX 2' }

  it('follows the cheapest until a seller is chosen, and lists each seller with its price', () => {
    expect(peers).toHaveLength(2)
    const plan = planImage(quoter, images, draft)
    expect(plan.seller).toBe('')
    expect(plan.sellerNote).toBeNull()
    expect(plan.sellers.map((row) => row.value)).toEqual(['', ...peers])
    expect(plan.sellers[0]).toEqual({ value: '', label: `${plan.offer!.sellerName} (cheapest)`, description: exactPrice(plan.priceUsdc!) === 'free' ? 'Free' : exactPrice(plan.priceUsdc!) })
    for (const row of plan.sellers.slice(1)) {
      const theirs = flux.offers.find((offer) => offer.peerId === row.value)!
      expect(row.label).toBe(theirs.sellerName)
      expect(row.description).toMatch(/USDC|^Free|^No price/)
    }
  })

  it('pays the chosen seller, at that seller’s price, never below the cheapest', () => {
    const cheapest = planImage(quoter, images, draft)
    const other = peers.find((peer) => peer !== cheapest.offer!.peerId)!
    const plan = planImage(quoter, images, { ...draft, seller: other })
    expect(plan.offer!.peerId).toBe(other)
    expect(plan.seller).toBe(other)
    expect(plan.sellerNote).toBeNull()
    expect(plan.priceUsdc! >= cheapest.priceUsdc!).toBe(true)
    // What the button would spend is the chosen seller's quote.
    const withPrompt = planImage(quoter, images, { ...draft, seller: other, prompt: 'an ant' })
    expect(withPrompt.quote).toMatchObject({ ok: true, usdc: plan.priceUsdc })
    expect(withPrompt.confirmKey?.startsWith(withPrompt.offer!.id)).toBe(true)
  })

  it('goes back to the cheapest, and says so, when the chosen seller no longer offers the model', () => {
    const cheapest = planImage(quoter, images, draft)
    const plan = planImage(quoter, images, { ...draft, seller: 'f'.repeat(40) })
    expect(plan.offer!.id).toBe(cheapest.offer!.id)
    expect(plan.seller).toBe('')
    expect(plan.sellerNote).toBe('The seller you chose is not offering this model now, so the cheapest is used.')
  })

  it('offers no choice when one seller has the model', () => {
    const plan = planImage(quoter, images, { ...EMPTY_IMAGE_DRAFT, family: 'GPT Image 2' })
    expect(plan.sellers).toEqual([])
    expect(plan.sellerNote).toBeNull()
  })

  describe('when sellers of one model make different lengths', () => {
    const offers = videoGenOffers(SAMPLE_SELLERS)
    const short = offers.find((offer) => offer.service === 'seedance-2-0-text-to-video')!
    const longPeer = 'a'.repeat(40)
    // The same model at the same price a second, from a seller that makes every length from 2 to 30 seconds.
    const long = { ...short, id: `${short.id}-long`, peerId: longPeer, sellerName: 'Long Seller', durations: Array.from({ length: 29 }, (_, index) => index + 2) }
    const both = groupFamilies('video', [...offers.filter((offer) => offer.service !== 'seedance-2-0-image-to-video'), long])
    const draft = { ...EMPTY_VIDEO_DRAFT, family: 'Seedance 2.0', prompt: 'an ant' }

    it('offers every length some seller makes while the cheapest is followed', () => {
      const plan = planVideo(quoter, both, draft)
      expect(plan.durations.map((choice) => choice.value)).toEqual(long.durations.map(String))
      expect(plan.durations.every((choice) => /USDC$/.test(choice.description ?? ''))).toBe(true)
    })

    it('keeps the chosen length, paying the cheapest seller that makes it', () => {
      // Fitted to its own 5 seconds the short seller would be cheaper, but that is not the clip asked for.
      const plan = planVideo(quoter, both, { ...draft, seconds: 15 })
      expect(plan.offer?.peerId).toBe(longPeer)
      expect(plan.input?.seconds).toBe(15)
      expect(plan.seller).toBe('')
      expect(plan.durations.map((choice) => choice.value)).toContain('15')
      // Back to a length both make: the list of lengths has not changed.
      expect(planVideo(quoter, both, { ...draft, seconds: 5 }).durations).toHaveLength(long.durations.length)
    })

    it('offers only a chosen seller’s own lengths', () => {
      const plan = planVideo(quoter, both, { ...draft, seconds: 15, seller: short.peerId })
      expect(plan.offer?.peerId).toBe(short.peerId)
      expect(plan.durations.map((choice) => choice.value)).toEqual(['5', '10'])
      expect(plan.input?.seconds).toBe(5)
    })
  })

  it('works the same for videos, among the sellers that take what was given', () => {
    for (const family of familiesIn(videos, 'create')) {
      const base = { ...EMPTY_VIDEO_DRAFT, family: family.name }
      const plan = planVideo(quoter, videos, base)
      const fitting = [...new Set(family.offers.filter((offer) => !offer.firstFrame?.required).map((offer) => offer.peerId))]
      expect(plan.sellers.map((row) => row.value), family.name).toEqual(fitting.length < 2 ? [] : ['', ...fitting])
      for (const peer of fitting) {
        const chosen = planVideo(quoter, videos, { ...base, seller: peer })
        expect(chosen.offer!.peerId, family.name).toBe(peer)
        expect(chosen.seller).toBe(peer)
        if (plan.priceUsdc !== null && chosen.priceUsdc !== null) expect(chosen.priceUsdc >= plan.priceUsdc).toBe(true)
      }
      expect(planVideo(quoter, videos, { ...base, seller: 'f'.repeat(40) }).offer?.id).toBe(plan.offer?.id)
    }
  })
})

describe('the modes of the Video page', () => {
  const clip: Clip = { dataUrl: 'data:video/mp4;base64,AAAA', name: 'walk.mp4', seconds: 6, width: 1280, height: 720, poster: null, sourceId: null }
  const voice: SoundFile = { dataUrl: 'data:audio/wav;base64,AAAA', name: 'line.wav', seconds: 4 }
  const draft = (change: Partial<typeof EMPTY_VIDEO_DRAFT>) => planVideo(quoter, videos, { ...EMPTY_VIDEO_DRAFT, ...change })

  it('lists the modes some model can serve, and starts on Create exactly as before', () => {
    expect(videoModes(videos)).toEqual(['create', 'reference', 'edit', 'extend', 'lipsync', 'upscale'])
    const plan = draft({})
    expect(plan.mode).toBe('create')
    expect(plan.modes.map((mode) => mode.label)).toEqual(['Create', 'Reference', 'Edit', 'Extend', 'Lip sync', 'Upscale'])
    expect(plan.families.map((family) => family.name)).toEqual(['Kling 3', 'Seedance 2.0', 'Veo 3.1'])
    expect(plan).toMatchObject({ takesPrompt: true, sourceVideo: null, referenceVideo: null, references: null, soundTrack: null, lengthNote: null, scales: false })
  })

  it('shows one mode only when sellers offer nothing else', () => {
    const plain = groupFamilies('video', videoGenOffers(SAMPLE_SELLERS).filter((offer) => offer.mode === 'create'))
    expect(planVideo(quoter, plain, { ...EMPTY_VIDEO_DRAFT, mode: 'upscale' })).toMatchObject({ mode: 'create', modes: [{ value: 'create', label: 'Create' }] })
  })

  it('lists under each mode only the models that serve it, each from its own lowest price', () => {
    const menu = (mode: NonNullable<typeof EMPTY_VIDEO_DRAFT.mode>) => draft({ mode }).families.map((family) => `${family.name}: ${family.priceText}`)
    expect(menu('edit')).toEqual(['HappyWan: from 0.325 USDC', 'Seedance 2.0: from 0.5 USDC'])
    expect(menu('extend')).toEqual(['HappyWan: from 0.09 USDC'])
    expect(menu('upscale')).toEqual(['topaz-video-upscale: from 0.044 USDC'])
    expect(menu('lipsync')).toEqual(['example-avatar-1: from 0.45 USDC', 'example/sync/lipsync-2: from 0.25 USDC'])
    expect(menu('reference')).toEqual(['Kling 3: from 0.3 USDC', 'example-guide: from 0.35 USDC', 'pixverse-v7: from 0.4 USDC'])
  })

  it('asks an edit for its video, and prices it by the video once it is there', () => {
    const empty = draft({ mode: 'edit', family: 'HappyWan', prompt: 'make it night' })
    expect(empty).toMatchObject({ sourceVideo: { required: true }, takesPrompt: true, durations: [], priceUsdc: null, lengthNote: "Paid by the video's length, in whole seconds" })
    expect(empty.quote).toEqual({ ok: false, reason: 'Add the video to edit' })
    const filled = draft({ mode: 'edit', family: 'HappyWan', prompt: 'make it night', sourceVideo: clip })
    expect(filled.quote).toEqual({ ok: true, usdc: 390_000n })
    expect(filled).toMatchObject({ priceUsdc: 390_000n, lengthNote: "Paid by the video's length: 6 s" })
    expect(filled.input).toMatchObject({ sourceVideo: { dataUrl: clip.dataUrl, seconds: 6 } })
    // The price is known before the words are.
    expect(draft({ mode: 'edit', family: 'HappyWan', sourceVideo: clip }).priceUsdc).toBe(390_000n)
  })

  it('knows an upscale’s price before the video is given, and shows no prompt', () => {
    const plan = draft({ mode: 'upscale' })
    expect(plan).toMatchObject({ takesPrompt: false, scales: true, priceUsdc: 44_000n, lengthNote: 'One price, whatever the length', durations: [] })
    expect(plan.resolutions.map((choice) => choice.value)).toEqual(['2x', '4x'])
    expect(plan.input?.resolution).toBe('2x')
    expect(draft({ mode: 'upscale', sourceVideo: clip }).quote).toEqual({ ok: true, usdc: 44_000n })
  })

  it('sets up a talking picture before its picture is there, and asks for it', () => {
    const plan = draft({ mode: 'lipsync', family: 'example-avatar-1' })
    expect(plan).toMatchObject({ misfit: null, takesFirstFrame: true, needsFirstFrame: true, soundTrack: { required: true }, sourceVideo: null, promptOptional: true, takesPrompt: false })
    expect(plan.quote).toEqual({ ok: false, reason: 'Add a picture of who speaks, as the first frame' })
    const ready = draft({ mode: 'lipsync', family: 'example-avatar-1', firstFrame: frame, soundTrack: voice })
    expect(ready.quote).toEqual({ ok: true, usdc: 360_000n })
    expect(ready.lengthNote).toBe("Paid by the sound's length: 4 s")
  })

  it('gives reference pictures a place, and a reference video only on a seller that prices one', () => {
    expect(draft({ mode: 'reference', family: 'pixverse-v7' })).toMatchObject({ references: { required: true, max: 4 }, referenceVideo: { required: false }, sourceVideo: null })
    expect(draft({ mode: 'reference', family: 'example-guide' })).toMatchObject({ references: { required: false, max: 4 }, referenceVideo: null })
    const guided = draft({ mode: 'reference', family: 'pixverse-v7', prompt: 'an ant', references: [frame], referenceVideo: clip })
    expect(guided.quote).toEqual({ ok: true, usdc: 600_000n })
    expect(guided.durations.map((choice) => choice.value)).toEqual(['5', '8'])
  })

  it('sends nothing that was added in another mode', () => {
    const left = { sourceVideo: clip, soundTrack: voice, references: [frame], referenceVideo: clip }
    const create = draft({ ...left, family: 'Seedance 2.0', prompt: 'an ant', resolution: '480p' })
    expect(create.quote).toEqual({ ok: true, usdc: 150_000n })
    expect(create.input).toMatchObject({ sourceVideo: null, soundTrack: null, references: [], referenceVideo: null })
    // A portrait left from a lip sync is set aside by a model that takes no frame, with no complaint.
    const edit = draft({ ...left, mode: 'edit', family: 'HappyWan', prompt: 'make it night', firstFrame: frame })
    expect(edit).toMatchObject({ misfit: null, takesFirstFrame: false })
    expect(edit.input).toMatchObject({ firstFrame: null, soundTrack: null, references: [] })
    expect(edit.quote).toEqual({ ok: true, usdc: 390_000n })
  })

  it('warns that an extension is paid by the video given', () => {
    expect(draft({ mode: 'extend', sourceVideo: clip, prompt: 'the ant walks on' }).caution).toContain('An extension is paid by the length of the video you give')
    expect(draft({ mode: 'edit', family: 'HappyWan', sourceVideo: clip }).caution).toBeNull()
  })

  it('puts a first frame on a Create model, whatever else the network offers', () => {
    expect(familyForFirstFrame(videos)?.name).toBe('Kling 3')
  })
})
