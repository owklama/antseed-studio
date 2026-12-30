import { sellerSummaryFromMetadata } from '@antseed/web-sdk'
import { describe, expect, it } from 'vitest'
import { queryAssets, useLibrary } from '../library'
import { SAMPLE_SELLER_ONE, SAMPLE_SNAPSHOT } from '../network/fixtures/generationSellers'
import { ABOVE_CAP } from '../network/generationOffers'
import { loadJob, unansweredCreate } from '../network/videoEdit'
import { GENERATION_JOB_KEYS } from '../network/videoGen'
import { imageView, videoView } from './compose'
import { memoryNotes, type CreateNotes } from './notes'
import { WAITING_FOR_WALLET } from './publicBackend'
import { SHOW_ADULT_KEY, resultName } from './store'
import { JPEG, MP4, POSTER, delivered, json, memoryStore, pictureAnswer, settle, testStore, type KitOptions } from './testKit'

const body = (request: { body?: unknown }) => JSON.parse(request.body as string) as Record<string, unknown>
const generated = (kind: 'image' | 'video') => queryAssets(useLibrary.getState().assets, { origin: 'generated', kind })
const accepted = (price = '150000') => json(200, { queue_id: 'job_1' }, { 'x-antseed-video-price-usdc': price })

async function ready(options: KitOptions = {}) {
  const kit = testStore(options)
  await kit.state().start()
  return kit
}

describe('starting', () => {
  it('shows the real offers and prices with no wallet, and can buy nothing', async () => {
    const kit = await ready({ connected: false, answers: [pictureAnswer()] })
    const state = kit.state()
    expect(state.backend.connected).toBe(false)
    expect(state.catalog.state).toBe('ready')
    expect(state.catalog.image.map((family) => family.name)).toEqual(['FLUX 2', 'GPT Image 2', 'Z-Image Turbo', 'example-sketch-1'])
    expect(state.account).toEqual({ networkReachable: true, freeDepositUsdc: null })

    state.setImage({ prompt: 'an ant' })
    const { plan, button } = imageView(kit.state(), kit.facts)
    expect(plan.priceUsdc).toBe(30_000n)
    expect(button).toMatchObject({ label: 'Connect wallet', action: 'connect' })
    await kit.state().generateImages()
    await kit.state().generateVideo()
    expect(kit.session.sent).toEqual([])
    expect(kit.state().entries).toEqual([])
    expect(generated('image')).toEqual([])
  })

  it('starts again from the cheapest seller when the model changes, wherever it was changed from', () => {
    const kit = testStore()
    kit.state().setImage({ family: 'FLUX 2', seller: 'peer-2' })
    kit.state().setImage({ prompt: 'an ant' })
    expect(kit.state().image.seller).toBe('peer-2')
    kit.state().setImage({ family: 'FLUX 2' })
    expect(kit.state().image.seller).toBe('peer-2')
    kit.state().setImage({ family: 'GPT Image 2' })
    expect(kit.state().image.seller).toBeNull()
    kit.state().setVideo({ family: 'Kling 3', seller: 'peer-2' })
    kit.state().setVideo({ family: 'Veo 3.1' })
    expect(kit.state().video.seller).toBeNull()
    // Set together, as a saved draft is put back, both hold.
    kit.state().setVideo({ family: 'Kling 3', seller: 'peer-2' })
    expect(kit.state().video.seller).toBe('peer-2')
  })

  it('says so when the seller list cannot be read', async () => {
    const kit = await ready({ connected: false, sellers: async () => Promise.reject(new Error('no relay answered at http://127.0.0.1:8917')) })
    expect(kit.state().catalog).toMatchObject({ state: 'error', error: 'The seller list could not be read (no relay answered at http://127.0.0.1:8917).', image: [], video: [] })
    expect(kit.state().account.networkReachable).toBe(false)
  })

  it('keeps adult models hidden until the switch is turned on, and remembers the switch', async () => {
    const kit = await ready()
    expect(kit.state().showAdult).toBe(false)
    kit.state().setShowAdult(true)
    expect(kit.prefs.getItem(SHOW_ADULT_KEY)).toBe('1')
    kit.state().setShowAdult(false)
    expect(kit.prefs.getItem(SHOW_ADULT_KEY)).toBeNull()

    const prefs = memoryStore()
    prefs.setItem(SHOW_ADULT_KEY, '1')
    expect(testStore({ prefs }).state().showAdult).toBe(true)
  })
})

describe('pressing the button', () => {
  it('opens the wallet’s connect window when there is no wallet, and sends nothing', async () => {
    const kit = await ready({ connected: false, answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant' })
    await kit.state().press('image')
    kit.state().setVideo({ prompt: 'an ant' })
    await kit.state().press('video')
    expect(kit.asked).toEqual({ connect: 2, fund: [] })
    expect(kit.session.sent).toEqual([])
  })

  it('opens funding with exactly what the deposit is short by', async () => {
    const kit = await ready({ account: { networkReachable: true, freeDepositUsdc: 10_000n }, answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2', count: 2 })
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ label: 'Add funds', action: 'fund', shortBy: 50_000n })
    await kit.state().press('image')
    expect(kit.asked).toEqual({ connect: 0, fund: [50_000n] })
    expect(kit.session.sent).toEqual([])
  })

  it('generates at the price on the button when everything is in place', async () => {
    const kit = await ready({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', price: '0.03 USDC', action: 'generate', disabled: false })
    await kit.state().press('image')
    expect(kit.session.sent).toHaveLength(1)
    expect(generated('image')).toMatchObject([{ priceUsdc: '30000' }])
  })

  it('asks twice before a paid picture whose seller cannot be asked for a compact file', async () => {
    const kit = await ready({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'GPT Image 2' })
    const first = imageView(kit.state(), kit.facts).button
    expect(first).toMatchObject({ label: 'Generate', price: '0.04 USDC', action: 'confirm' })
    expect(first.message).toContain('may be too large to reach this browser, and you could pay for one that never arrives')
    await kit.state().press('image')
    expect(kit.session.sent).toEqual([])

    const second = imageView(kit.state(), kit.facts).button
    expect(second).toMatchObject({ label: 'Send anyway', price: '0.04 USDC', action: 'generate', tone: 'problem' })
    expect(second.message).toMatch(/Press again to send it anyway\.$/)
    await kit.state().press('image')
    expect(kit.session.sent).toHaveLength(1)
    // The confirmation was for that one click.
    expect(kit.state().confirming).toBeNull()
  })

  it('asks twice for a paid picture above 1024 px, and again once the settings change', async () => {
    const kit = await ready({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2', size: '1280x720' })
    expect(imageView(kit.state(), kit.facts).button.message).toContain('At 1280 × 720 the picture may be too large to reach this browser')
    await kit.state().press('image')
    expect(kit.state().confirming).not.toBeNull()
    kit.state().setImage({ count: 2 })
    expect(kit.state().confirming).toBeNull()
    await kit.state().press('image')
    expect(kit.session.sent).toEqual([])
    // Calling the generator directly gets no further than the button does.
    kit.state().setImage({ count: 1 })
    await kit.state().generateImages()
    expect(kit.session.sent).toEqual([])
  })

  it('needs no confirmation for a free picture, and none at 1024 px from a seller that takes a format', async () => {
    const kit = await ready({ answers: [pictureAnswer(), pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'Z-Image Turbo' })
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', price: 'free', action: 'generate' })
    await kit.state().press('image')
    kit.state().setImage({ family: 'FLUX 2', size: '1024x1024' })
    await kit.state().press('image')
    expect(kit.session.sent).toHaveLength(2)
    expect(generated('image').map((asset) => asset.priceUsdc).sort()).toEqual(['0', '30000'])
  })

  it('refuses anything above 5.00 USDC with a plain line', async () => {
    const kit = await ready({ answers: [pictureAnswer(), accepted()] })
    const dear = { version: 1, components: [{ unit: 'output_images', priceUsd: 5.5 }] }
    const { catalog } = kit.state()
    kit.store.setState({
      catalog: { ...catalog, image: catalog.image.map((family) => ({ ...family, offers: family.offers.map((offer) => ({ ...offer, unitModel: dear }) as typeof offer) })) },
    })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ disabled: true, action: null, message: ABOVE_CAP })
    await kit.state().press('image')
    await kit.state().generateImages()
    expect(kit.session.sent).toEqual([])
  })
})

describe('pictures', () => {
  it('sends one request per picture and puts each in the library before the next', async () => {
    const kit = await ready({ answers: [pictureAnswer(), pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant on a leaf', family: 'FLUX 2', count: 2, format: 'webp' })
    await kit.state().press('image')
    expect(kit.reached).toEqual([SAMPLE_SELLER_ONE, SAMPLE_SELLER_ONE])
    expect(kit.session.sent.map((request) => request.path)).toEqual(['/v1/images/generations', '/v1/images/generations'])
    expect(body(kit.session.sent[0])).toEqual({ model: 'flux-2-pro', prompt: 'an ant on a leaf', size: '1024x1024', response_format: 'b64_json', output_format: 'webp', output_compression: 85 })

    // Nothing is left on the page that is not a file in the library.
    expect(kit.state().entries).toEqual([])
    const assets = generated('image')
    expect(assets).toHaveLength(2)
    expect(assets[0]).toMatchObject({
      origin: 'generated',
      kind: 'image',
      name: 'an ant on a leaf',
      mime: 'image/jpeg',
      prompt: 'an ant on a leaf',
      model: 'FLUX 2',
      seller: 'Sample Seller One',
      priceUsdc: '30000',
      madeWith: 'Image page',
      madeFrom: null,
      width: 1024,
      height: 1024,
      duration: null,
      poster: POSTER,
    })
    expect((await kit.library.bytes(assets[0].id))?.size).toBe(JPEG.length)
    // The composer's settings are kept by asset id, for "use these settings again".
    expect(await kit.notes.settings(assets[0].id)).toEqual({ size: '1024x1024', count: 2, format: 'webp' })
  })

  it('stops at a 402: the rest are never sent', async () => {
    const kit = await ready({ answers: [json(402, { error: 'insufficient deposit' }), pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2', count: 3 })
    await kit.state().press('image')
    expect(kit.session.sent).toHaveLength(1)
    expect(generated('image')).toEqual([])
    const notes = kit.state().entries.map((entry) => `${entry.status}/${entry.charged}: ${entry.note}`)
    expect(notes.filter((note) => note.startsWith('failed/no: The deposit is too low'))).toHaveLength(1)
    expect(notes.filter((note) => note === 'failed/no: Not sent: the deposit was too low for the picture before it.')).toHaveLength(2)
  })

  it('keeps the seller’s reason for a refusal, not charged', async () => {
    const kit = await ready({ answers: [json(400, { error: { message: 'prompt rejected by the safety filter' } })] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    await kit.state().press('image')
    expect(kit.state().entries[0]).toMatchObject({ status: 'failed', charged: 'no' })
    expect(kit.state().entries[0].note).toContain('prompt rejected by the safety filter')
    // A failed entry gives its prompt back, and can be taken off the page.
    kit.state().setImage({ prompt: '' })
    expect(kit.state().retry(kit.state().entries[0].id)).toBe('image')
    expect(kit.state().image.prompt).toBe('an ant')
    kit.state().dismiss(kit.state().entries[0].id)
    expect(kit.state().entries).toEqual([])
  })

  it('explains a connection that dropped under a large answer, and says it may be charged', async () => {
    const kit = await ready({ answers: [new Error('Connection to 1111 closed during request abc')] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    await kit.state().press('image')
    expect(kit.state().entries[0]).toMatchObject({ status: 'failed', charged: 'maybe' })
    expect(kit.state().entries[0].note).toContain('256 KiB')
  })

  it('shows a picture the library could not store as not saved, still downloadable, and saves it on a second try', async () => {
    const kit = await ready({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    kit.files.failNextWrite(new Error('disk full'))
    await kit.state().press('image')
    expect(generated('image')).toEqual([])
    const [entry] = kit.state().entries
    expect(entry).toMatchObject({ status: 'unsaved', charged: 'yes', priceUsdc: '30000' })
    expect(entry.note).toBe("The file could not be stored (disk full). Nothing was stored. The picture is only in this tab's memory: download it now, or try saving again.")
    expect(entry.file).toMatchObject({ url: 'blob:test/1', name: 'an ant.jpg' })
    expect(entry.file?.blob.size).toBe(JPEG.length)

    kit.files.failNextWrite(new Error('disk full'))
    await kit.state().saveAgain(entry.id)
    expect(kit.state().entries[0].status).toBe('unsaved')

    await kit.state().saveAgain(entry.id)
    expect(kit.state().entries).toEqual([])
    expect(generated('image')).toMatchObject([{ priceUsdc: '30000', prompt: 'an ant' }])
    expect(kit.revoked).toEqual(['blob:test/1'])
  })

  it('lets an unsaved picture be discarded, and lets go of its memory', async () => {
    const kit = await ready({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    kit.files.failNextWrite()
    await kit.state().press('image')
    kit.state().dismiss(kit.state().entries[0].id)
    expect(kit.state().entries).toEqual([])
    expect(kit.revoked).toEqual(['blob:test/1'])
  })
})

describe('videos', () => {
  async function composing(options: KitOptions = {}) {
    const kit = await ready(options)
    kit.state().setVideo({ prompt: 'an ant crosses a leaf', family: 'Seedance 2.0', resolution: '480p' })
    return kit
  }

  it('creates once, waits, and puts the video in the library before the job is forgotten', async () => {
    const kit = await composing({ answers: [accepted(), json(200, { status: 'PROCESSING' }), delivered()] })
    const order: string[] = []
    const write = kit.files.write
    kit.files.write = async (asset, blob) => {
      order.push(loadJob(kit.jobs, GENERATION_JOB_KEYS) ? 'stored while the job is remembered' : 'stored after the job was forgotten')
      return write(asset, blob)
    }
    expect(videoView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', price: '0.15 USDC', action: 'generate' })
    await kit.state().press('video')
    await settle()
    expect(kit.session.sent.map((request) => request.path)).toEqual(['/api/v1/video/queue', '/api/v1/video/retrieve', '/api/v1/video/retrieve'])
    expect(body(kit.session.sent[0])).toEqual({ model: 'seedance-2-0-text-to-video', prompt: 'an ant crosses a leaf', duration: '5s', resolution: '480p', aspect_ratio: '16:9' })
    expect(order).toEqual(['stored while the job is remembered'])

    expect(kit.state().entries).toEqual([])
    const [asset] = generated('video')
    expect(asset).toMatchObject({
      origin: 'generated',
      kind: 'video',
      mime: 'video/mp4',
      bytes: MP4.length,
      prompt: 'an ant crosses a leaf',
      model: 'Seedance 2.0',
      seller: 'Sample Seller One',
      priceUsdc: '150000',
      madeWith: 'Video page',
      madeFrom: null,
      width: 1280,
      height: 720,
      duration: 5,
    })
    expect(await kit.notes.settings(asset.id)).toEqual({ mode: 'create', seconds: 5, resolution: '480p', aspectRatio: '16:9', sound: true })
    expect(loadJob(kit.jobs, GENERATION_JOB_KEYS)).toBeNull()
    expect(await kit.notes.job()).toBeNull()
    expect(kit.state().pending.job).toBeNull()
  })

  it('never sends a second create while a video is being made', async () => {
    let release = () => {}
    const kit = await composing({ answers: [accepted(), json(200, { status: 'PROCESSING' })], sleep: () => new Promise<void>((resolve) => (release = resolve)) })
    await kit.state().press('video')
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ status: 'making', progress: { phase: 'making', text: 'Seller says: processing' } })
    expect(videoView(kit.state(), kit.facts).button).toMatchObject({ disabled: true, message: 'A video is being made. One at a time, so nothing is bought twice.' })
    await kit.state().press('video')
    await kit.state().generateVideo()
    await settle()
    expect(kit.session.sent.filter((request) => request.path === '/api/v1/video/queue')).toHaveLength(1)
    expect(kit.state().entries).toHaveLength(1)
    // What the composer knew is remembered beside the job, for a reload.
    expect(await kit.notes.job()).toMatchObject({ id: 'item_1', family: 'Seedance 2.0', sellerName: 'Sample Seller One', priceUsdc: '150000', hold: null })
    // An entry that is being made cannot be dismissed from under itself.
    kit.state().dismiss('item_1')
    expect(kit.state().entries).toHaveLength(1)
    release()
  })

  it('holds a job the seller priced above the button, downloads nothing, and waits for a yes', async () => {
    const kit = await composing({ answers: [accepted('150001'), delivered()] })
    await kit.state().press('video')
    await settle()
    const [entry] = kit.state().entries
    expect(entry).toMatchObject({ status: 'held', hold: 'price', priceUsdc: '150001', charged: 'no' })
    expect(entry.note).toBe('The seller accepted at 0.150001 USDC, above the 0.15 USDC on the button. Nothing is downloaded or charged unless you accept.')
    expect(kit.session.sent).toHaveLength(1)
    expect(await kit.notes.job()).toMatchObject({ hold: 'price', priceUsdc: '150001' })

    await kit.state().resumeVideo(entry.id)
    expect(kit.session.sent.map((request) => request.path)).toEqual(['/api/v1/video/queue', '/api/v1/video/retrieve'])
    expect(generated('video')).toMatchObject([{ priceUsdc: '150001' }])
    expect(kit.state().entries).toEqual([])
    expect(loadJob(kit.jobs, GENERATION_JOB_KEYS)).toBeNull()
  })

  it('holds a job the seller stated no price for, and downloads it only after a yes', async () => {
    const kit = await composing({ answers: [json(200, { queue_id: 'job_1' }), delivered()] })
    await kit.state().press('video')
    await settle()
    const [entry] = kit.state().entries
    expect(entry).toMatchObject({ status: 'held', hold: 'price', charged: 'no' })
    expect(entry.note).toBe('The seller took the job without stating its price, so the 0.15 USDC on the button is not confirmed. Nothing is downloaded or charged unless you accept.')
    expect(kit.session.sent).toHaveLength(1)

    await kit.state().resumeVideo(entry.id)
    expect(kit.session.sent.map((request) => request.path)).toEqual(['/api/v1/video/queue', '/api/v1/video/retrieve'])
    expect(generated('video')).toHaveLength(1)
  })

  it('gives a held job up without downloading it', async () => {
    const kit = await composing({ answers: [accepted('150001'), delivered()] })
    await kit.state().press('video')
    await settle()
    kit.state().forgetVideo('item_1')
    await settle()
    expect(kit.session.sent).toHaveLength(1)
    expect(kit.state().entries[0]).toMatchObject({ status: 'failed', charged: 'no', note: 'You gave this job up. Its video was never downloaded, so it was not charged.' })
    expect(loadJob(kit.jobs, GENERATION_JOB_KEYS)).toBeNull()
    expect(await kit.notes.job()).toBeNull()
    expect(generated('video')).toEqual([])
  })

  it('stops at a 402 with nothing started', async () => {
    const kit = await composing({ answers: [json(402, { error: 'insufficient deposit' })] })
    await kit.state().press('video')
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ status: 'failed', charged: 'no' })
    expect(kit.state().entries[0].note).toMatch(/^The deposit is too low: .*Nothing started and nothing was charged\.$/)
    expect(loadJob(kit.jobs, GENERATION_JOB_KEYS)).toBeNull()
    expect(kit.session.sent).toHaveLength(1)
  })

  it('blocks the next create after one that got no answer, until the risk is accepted', async () => {
    const kit = await composing({ answers: [new Error('Connection lost'), accepted(), delivered()] })
    await kit.state().press('video')
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ status: 'failed', charged: 'maybe' })
    expect(unansweredCreate(kit.jobs, GENERATION_JOB_KEYS)).not.toBeNull()
    expect(videoView(kit.state(), kit.facts).button).toMatchObject({ disabled: true, tone: 'problem' })
    await kit.state().press('video')
    expect(kit.session.sent).toHaveLength(1)

    kit.state().clearUnanswered()
    await kit.state().press('video')
    await settle()
    expect(kit.session.sent.map((request) => request.path)).toEqual(['/api/v1/video/queue', '/api/v1/video/queue', '/api/v1/video/retrieve'])
    expect(generated('video')).toHaveLength(1)
  })

  it('keeps the mark of a create that is still out', async () => {
    const kit = await composing({ answers: [new Error('Connection lost')] })
    const pressed = kit.state().press('video')
    while (kit.session.sent.length === 0) await Promise.resolve()
    expect(kit.state().busy.video).toBe(true)
    kit.state().clearUnanswered()
    await pressed
    await settle()
    expect(unansweredCreate(kit.jobs, GENERATION_JOB_KEYS)).not.toBeNull()
  })

  it('reports a failed job in the seller’s words, not charged', async () => {
    const kit = await composing({ answers: [accepted(), json(200, { status: 'FAILED', error: 'the model crashed' })] })
    await kit.state().press('video')
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ status: 'failed', charged: 'no' })
    expect(kit.state().entries[0].note).toContain('the model crashed')
    expect(await kit.notes.job()).toBeNull()
    expect(generated('video')).toEqual([])
  })

  it('shows a video the library could not store as not saved, keeps its job, and saves it on a second try', async () => {
    const kit = await composing({ answers: [accepted(), delivered()] })
    kit.files.failNextWrite(new Error('disk full'))
    await kit.state().press('video')
    await settle()
    const [entry] = kit.state().entries
    expect(entry).toMatchObject({ status: 'unsaved', charged: 'yes', priceUsdc: '150000' })
    expect(entry.note).toContain('could not be saved in this browser')
    expect(entry.note).toContain("The video is only in this tab's memory: download it now, or try saving again.")
    expect(entry.file).toMatchObject({ url: 'blob:test/1', name: 'an ant crosses a leaf.mp4' })
    expect(entry.file?.blob.type).toBe('video/mp4')
    // The job is kept, so a reload can fetch the video again, and no second video can be bought meanwhile.
    expect(loadJob(kit.jobs, GENERATION_JOB_KEYS)).not.toBeNull()
    expect(videoView(kit.state(), kit.facts).button.disabled).toBe(true)

    await kit.state().saveAgain(entry.id)
    expect(kit.state().entries).toEqual([])
    expect(generated('video')).toMatchObject([{ priceUsdc: '150000', bytes: MP4.length }])
    expect(loadJob(kit.jobs, GENERATION_JOB_KEYS)).toBeNull()
    expect(await kit.notes.job()).toBeNull()
    expect(kit.session.sent).toHaveLength(2)
  })

  it('starts from a library picture and records it as what the video was made from', async () => {
    const kit = await composing({ answers: [pictureAnswer(), accepted('175000'), delivered()] })
    kit.state().setImage({ prompt: 'an ant on a leaf', family: 'FLUX 2' })
    await kit.state().press('image')
    const [picture] = generated('image')
    expect(await kit.state().useAsFirstFrame(picture.id)).toBe(true)
    expect(kit.state().video.firstFrame).toEqual({ dataUrl: 'data:image/jpeg;base64,AAAA', name: 'an ant on a leaf', width: 1024, height: 1024, sourceId: picture.id })
    expect(kit.state().said.video).toBe('First frame set from an ant on a leaf.')
    await kit.state().press('video')
    await settle()
    const create = body(kit.session.sent[1])
    expect(create).toMatchObject({ model: 'seedance-2-0-image-to-video', image_url: 'data:image/jpeg;base64,AAAA', duration: '5s' })
    expect(create).not.toHaveProperty('aspect_ratio')
    expect(generated('video')).toMatchObject([{ madeFrom: picture.id, priceUsdc: '175000' }])
  })

  it('adds an uploaded first frame to the library as an upload, and the video points back at it', async () => {
    const kit = await composing({ answers: [accepted('175000'), delivered()] })
    await kit.state().setFrame('firstFrame', new Blob([JPEG as BlobPart], { type: 'image/png' }), 'start.png')
    const [upload] = queryAssets(useLibrary.getState().assets, { origin: 'uploaded' })
    expect(upload).toMatchObject({ origin: 'uploaded', kind: 'image', name: 'start.png', prompt: null, priceUsdc: null })
    expect(kit.state().video.firstFrame).toMatchObject({ name: 'start.png', sourceId: upload.id, width: 1024, height: 1024 })
    await kit.state().press('video')
    await settle()
    expect(generated('video')).toMatchObject([{ madeFrom: upload.id }])
  })
})

describe('videos made from a video, references or a sound', () => {
  const mp4 = (name = 'walk.mp4') => [new Blob([MP4 as BlobPart], { type: 'video/mp4' }), name] as const
  const wav = new Blob([new Uint8Array([82, 73, 70, 70])], { type: 'audio/wav' })
  const picture = (bytes: Uint8Array = JPEG) => new Blob([bytes as BlobPart], { type: 'image/jpeg' })
  const uploads = () => queryAssets(useLibrary.getState().assets, { origin: 'uploaded' })

  it('takes a video for the mode in use, keeps the file in the library, and refuses one that cannot be sent', async () => {
    const kit = await ready()
    kit.state().setMode('edit')
    await kit.state().setClip('sourceVideo', ...mp4())
    const [upload] = uploads()
    expect(upload).toMatchObject({ kind: 'video', name: 'walk.mp4', origin: 'uploaded' })
    expect(kit.state().video.sourceVideo).toEqual({ dataUrl: 'data:video/mp4;base64,AAAA', name: 'walk.mp4', seconds: 6, width: 1280, height: 720, poster: POSTER, sourceId: upload.id })
    expect(kit.state().said.video).toBeNull()

    await kit.state().setClip('referenceVideo', new Blob(['x'], { type: 'video/webm' }), 'odd.webm')
    expect(kit.state().video.referenceVideo).toBeNull()
    expect(kit.state().notice.video).toBe('That file could not be read as a video. Use an MP4 with H.264 video.')
    expect(uploads()).toHaveLength(1)

    await kit.state().setClip('sourceVideo', null)
    expect(kit.state().video.sourceVideo).toBeNull()
  })

  it('edits a video: one create with the source inline, paid by its length, and the result points back at it', async () => {
    const kit = await ready({ answers: [accepted('390000'), delivered()] })
    kit.state().setMode('edit')
    kit.state().setVideo({ family: 'HappyWan', prompt: 'make it night' })
    expect(videoView(kit.state(), kit.facts).button).toMatchObject({ action: null, message: 'Add the video to edit' })
    await kit.state().setClip('sourceVideo', ...mp4())
    expect(videoView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', price: '0.39 USDC', action: 'generate' })
    await kit.state().press('video')
    await settle()
    expect(kit.session.sent.map((request) => request.path)).toEqual(['/api/v1/video/queue', '/api/v1/video/retrieve'])
    expect(body(kit.session.sent[0])).toEqual({ model: 'happywan-video-to-video', prompt: 'make it night', duration: '6s', video_url: 'data:video/mp4;base64,AAAA', resolution: '720p' })
    const [source] = uploads()
    const [asset] = generated('video')
    expect(asset).toMatchObject({ prompt: 'make it night', model: 'HappyWan', priceUsdc: '390000', madeFrom: source.id })
    expect(await kit.notes.settings(asset.id)).toMatchObject({ mode: 'edit', resolution: '720p' })
    // The file a paid video was made from is not deleted from under it while it is still in the composer.
    await kit.state().remove(source.id)
    expect(uploads()).toHaveLength(1)
  })

  it('puts the source video’s sound back on a silent edit, and says so', async () => {
    const asked: [number, number][] = []
    const voiced = new Blob([MP4 as BlobPart, 'with sound'], { type: 'video/mp4' })
    const kit = await ready({ answers: [accepted('390000'), delivered()], restoreSound: async (result, original) => (asked.push([result.size, original.size]), voiced) })
    kit.state().setMode('edit')
    kit.state().setVideo({ family: 'HappyWan', prompt: 'make it night' })
    await kit.state().setClip('sourceVideo', ...mp4())
    await kit.state().press('video')
    await settle()
    const [source] = uploads()
    const [asset] = generated('video')
    // Asked once, with the result and the library's own copy of the source, which still has its sound.
    expect(asked).toEqual([[MP4.length, source.bytes]])
    expect(asset.bytes).toBe(voiced.size)
    expect(kit.state().said.video).toBe('The result came back silent, so the sound of your video was put back on it.')
  })

  it('keeps a result as it arrived when there is no sound to add, and never asks for a new clip', async () => {
    let asked = 0
    const kit = await ready({ answers: [accepted('390000'), delivered(), accepted('150000'), delivered()], restoreSound: async () => ((asked += 1), null) })
    kit.state().setMode('edit')
    kit.state().setVideo({ family: 'HappyWan', prompt: 'make it night' })
    await kit.state().setClip('sourceVideo', ...mp4())
    await kit.state().press('video')
    await settle()
    expect(asked).toBe(1)
    expect(generated('video')[0].bytes).toBe(MP4.length)
    expect(kit.state().said.video).toBeNull()
    kit.state().setMode('create')
    kit.state().setVideo({ family: 'Seedance 2.0', prompt: 'an ant' })
    await kit.state().press('video')
    await settle()
    expect(generated('video')).toHaveLength(2)
    expect(asked).toBe(1)
  })

  it('upscales with no prompt at all', async () => {
    const kit = await ready({ answers: [accepted('44000'), delivered()] })
    kit.state().setMode('upscale')
    await kit.state().setClip('sourceVideo', ...mp4())
    kit.state().setVideo({ resolution: '4x' })
    expect(videoView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', price: '0.044 USDC', action: 'generate' })
    await kit.state().press('video')
    await settle()
    expect(body(kit.session.sent[0])).toEqual({ model: 'topaz-video-upscale', duration: '6s', video_url: 'data:video/mp4;base64,AAAA', upscale_factor: 4 })
    expect(generated('video')).toMatchObject([{ prompt: '', name: 'Video', model: 'topaz-video-upscale' }])
  })

  it('lip syncs a portrait to a sound, as long as the sound', async () => {
    const kit = await ready({ answers: [accepted('360000'), delivered()] })
    kit.state().setMode('lipsync')
    kit.state().setVideo({ family: 'example-avatar-1' })
    await kit.state().setSoundTrack(new Blob(['x'], { type: 'audio/ogg' }), 'line.ogg')
    expect(kit.state().notice.video).toBe('The sound must be an MP3 or WAV file. Sellers measure no other kind.')
    await kit.state().setSoundTrack(wav, 'line.wav')
    expect(kit.state().video.soundTrack).toEqual({ dataUrl: 'data:audio/wav;base64,AAAA', name: 'line.wav', seconds: 4 })
    await kit.state().setFrame('firstFrame', picture(), 'face.jpg')
    // The picture went into a slot the page already showed: the mode and the model stay.
    expect(kit.state().video).toMatchObject({ mode: 'lipsync', family: 'example-avatar-1' })
    await kit.state().press('video')
    await settle()
    expect(body(kit.session.sent[0])).toEqual({ model: 'example-avatar-1', duration: '4s', audio_url: 'data:audio/wav;base64,AAAA', image_url: 'data:image/jpeg;base64,AAAA', resolution: '720p' })
    expect(generated('video')).toMatchObject([{ duration: 5, priceUsdc: '360000' }])
  })

  it('guides a clip with reference pictures, up to four, from files or from the library', async () => {
    const kit = await ready({ answers: [accepted('400000'), delivered()] })
    kit.state().setMode('reference')
    kit.state().setVideo({ family: 'pixverse-v7', prompt: 'the ant waves' })
    expect(videoView(kit.state(), kit.facts).button.message).toBe('This model works from a reference picture. Add one')
    expect(await kit.state().addVideoReference(picture(), 'ant.jpg')).toBe(true)
    const [upload] = uploads()
    expect(kit.state().video.references).toMatchObject([{ name: 'ant.jpg', sourceId: upload.id }])
    // The same library picture twice is one reference.
    expect(await kit.state().addVideoReference(upload.id)).toBe(true)
    expect(kit.state().video.references).toHaveLength(1)
    expect(await kit.state().addVideoReference(new Blob(['x'], { type: 'image/gif' }), 'a.gif')).toBe(false)
    expect(kit.state().notice.video).toBe('a.gif cannot be a reference: it must be a PNG, JPEG or WebP picture.')

    await kit.state().press('video')
    await settle()
    expect(body(kit.session.sent[0])).toEqual({ model: 'pixverse-v7-reference-to-video', prompt: 'the ant waves', duration: '5s', reference_image_urls: ['data:image/jpeg;base64,AAAA'], resolution: '720p', aspect_ratio: '16:9' })
    expect(generated('video')).toMatchObject([{ madeFrom: upload.id }])

    for (const each of [1, 2, 3]) await kit.state().addVideoReference(picture(new Uint8Array([...JPEG, each])), `more-${each}.jpg`)
    expect(kit.state().video.references).toHaveLength(4)
    expect(await kit.state().addVideoReference(picture(new Uint8Array([...JPEG, 9])), 'fifth.jpg')).toBe(false)
    expect(kit.state().notice.video).toBe('This model takes up to 4 reference pictures. Remove one first.')
    kit.state().removeVideoReference(0)
    expect(kit.state().video.references).toHaveLength(3)
  })

  it('stops at a 402 with nothing started, and sends nothing without a wallet', async () => {
    const kit = await ready({ answers: [json(402, { error: 'payment_required', requiredReserve: '390000' })] })
    kit.state().setMode('edit')
    kit.state().setVideo({ family: 'HappyWan', prompt: 'make it night' })
    await kit.state().setClip('sourceVideo', ...mp4())
    await kit.state().press('video')
    await settle()
    expect(kit.session.sent).toHaveLength(1)
    expect(kit.state().entries).toMatchObject([{ status: 'failed', charged: 'no' }])
    expect(loadJob(kit.jobs, GENERATION_JOB_KEYS)).toBeNull()

    const open = await ready({ connected: false })
    open.state().setMode('edit')
    await open.state().setClip('sourceVideo', ...mp4())
    await open.state().press('video')
    expect(open.asked.connect).toBe(1)
    expect(open.session.sent).toEqual([])
  })

  it('brings a result’s mode back with its settings, and sends a picture from the Assets page to Create', async () => {
    const kit = await ready({ answers: [accepted('44000'), delivered(), pictureAnswer()] })
    kit.state().setMode('upscale')
    await kit.state().setClip('sourceVideo', ...mp4())
    await kit.state().press('video')
    await settle()
    kit.state().setMode('create')
    const [asset] = generated('video')
    expect(await kit.state().reuse(asset.id)).toBe('video')
    expect(kit.state().video.mode).toBe('upscale')

    kit.state().setImage({ prompt: 'an ant on a leaf', family: 'FLUX 2' })
    await kit.state().press('image')
    const [made] = generated('image')
    expect(await kit.state().useAsFirstFrame(made.id)).toBe(true)
    expect(kit.state().video.mode).toBe('create')
  })
})

describe('frames', () => {
  it('takes a picture, refuses anything else, and drops the last frame with the first', async () => {
    const kit = await ready()
    await kit.state().setFrame('firstFrame', new Blob(['x'], { type: 'video/mp4' }), 'clip.mp4')
    expect(kit.state().notice.video).toBe('A frame must be a PNG, JPEG or WebP picture.')
    await kit.state().setFrame('firstFrame', new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: 'image/png' }), 'big.png')
    expect(kit.state().notice.video).toBe('That picture is over 8 MB. Use a smaller one.')
    expect(kit.state().video.firstFrame).toBeNull()

    await kit.state().setFrame('firstFrame', new Blob([JPEG as BlobPart], { type: 'image/jpeg' }), 'first.jpg')
    await kit.state().setFrame('lastFrame', new Blob([MP4 as BlobPart], { type: 'image/webp' }), 'last.webp')
    expect(kit.state().notice.video).toBeNull()
    expect(kit.state().video.lastFrame?.name).toBe('last.webp')
    await kit.state().setFrame('firstFrame', null)
    expect(kit.state().video).toMatchObject({ firstFrame: null, lastFrame: null })
  })

  it('still uses a frame the library could not keep, with nothing to point back at', async () => {
    const kit = await ready()
    kit.files.failNextWrite()
    await kit.state().setFrame('firstFrame', new Blob([JPEG as BlobPart], { type: 'image/jpeg' }), 'first.jpg')
    expect(kit.state().video.firstFrame).toMatchObject({ name: 'first.jpg', sourceId: null })
  })
})

describe('files handed over from the Assets page', () => {
  async function withPicture(options: KitOptions = {}) {
    const kit = await ready(options)
    const picture = await kit.library.add({
      origin: 'generated',
      kind: 'image',
      blob: new Blob([JPEG as BlobPart], { type: 'image/jpeg' }),
      name: 'Ant on moss',
      meta: { prompt: 'a leafcutter ant on wet moss', model: 'GPT Image 2', seller: 'Sample Seller Two', priceUsdc: '40000', madeWith: 'Image page' },
    })
    return { ...kit, picture }
  }

  it('loads a first frame, and moves to a model that takes one when the model in use does not, saying so', async () => {
    const kit = await withPicture()
    kit.state().setVideo({ family: 'Veo 3.1' })
    expect(await kit.state().useAsFirstFrame(kit.picture.id)).toBe(true)
    expect(kit.state().video).toMatchObject({ family: 'Kling 3', prompt: 'a leafcutter ant on wet moss', firstFrame: { sourceId: kit.picture.id, name: 'Ant on moss' }, lastFrame: null })
    expect(kit.state().said.video).toBe('Veo 3.1 takes no first frame, so the model is now Kling 3. First frame set from Ant on moss.')
    expect(videoView(kit.state(), kit.facts).plan.misfit).toBeNull()
    // The line stays until the user changes something.
    kit.state().setVideo({ seconds: 10 })
    expect(kit.state().said.video).toBeNull()
  })

  it('keeps the model in use when it takes a first frame, and the prompt when one is written', async () => {
    const kit = await withPicture()
    kit.state().setVideo({ family: 'Seedance 2.0', prompt: 'slow dolly in' })
    await kit.state().useAsFirstFrame(kit.picture.id)
    expect(kit.state().video).toMatchObject({ family: 'Seedance 2.0', prompt: 'slow dolly in' })
    expect(kit.state().said.video).toBe('First frame set from Ant on moss.')
  })

  it('picks the model once the offers are read, when the file arrives first', async () => {
    const kit = testStore()
    const picture = await kit.library.add({ origin: 'uploaded', kind: 'image', blob: new Blob([JPEG as BlobPart], { type: 'image/png' }), name: 'start.png' })
    kit.state().setVideo({ family: 'Veo 3.1' })
    await kit.state().useAsFirstFrame(picture.id)
    expect(kit.state().video.family).toBe('Veo 3.1')
    await kit.state().start()
    expect(kit.state().video.family).toBe('Kling 3')
    expect(kit.state().said.video).toBe('Veo 3.1 takes no first frame, so the model is now Kling 3. First frame set from start.png.')
  })

  it('leaves the mode and the model alone when a first frame is put back after a reload', async () => {
    const kit = await withPicture()
    kit.state().setVideo({ mode: 'edit', family: 'example', prompt: 'make it night' })
    expect(await kit.state().useAsFirstFrame(kit.picture.id, true)).toBe(true)
    expect(kit.state().video).toMatchObject({ mode: 'edit', family: 'example', prompt: 'make it night', firstFrame: { sourceId: kit.picture.id } })
  })

  it('takes a last frame from the library without storing it again', async () => {
    const kit = await withPicture()
    const before = (await kit.library.list()).length
    await kit.state().useAsFirstFrame(kit.picture.id)
    expect(await kit.state().useAsLastFrame(kit.picture.id)).toBe(true)
    expect(kit.state().video.lastFrame).toMatchObject({ sourceId: kit.picture.id, name: 'Ant on moss' })
    expect((await kit.library.list()).length).toBe(before)
    expect(await kit.state().useAsLastFrame('asset_404')).toBe(false)
    expect(kit.state().notice.video).toBe('That picture is no longer in your library.')
  })

  it('refuses a file that is gone, is not a picture, or is of a type no seller takes', async () => {
    const kit = await withPicture()
    expect(await kit.state().useAsFirstFrame('asset_404')).toBe(false)
    expect(kit.state().notice.video).toBe('That picture is no longer in your library.')
    const clip = await kit.library.add({ origin: 'uploaded', kind: 'video', blob: new Blob([MP4 as BlobPart], { type: 'video/mp4' }), name: 'clip.mp4' })
    expect(await kit.state().useAsFirstFrame(clip.id)).toBe(false)
    const gif = await kit.library.add({ origin: 'uploaded', kind: 'image', blob: new Blob(['GIF89a'], { type: 'image/gif' }), name: 'loop.gif' })
    expect(await kit.state().useAsFirstFrame(gif.id)).toBe(false)
    expect(kit.state().notice.video).toBe('loop.gif cannot be a first frame: it must be a PNG, JPEG or WebP picture.')
    expect(kit.state().video.firstFrame).toBeNull()
  })

  it('copies a picture’s prompt and model into the Image composer, and says so', async () => {
    const kit = await withPicture()
    expect(await kit.state().copyFromAsset(kit.picture.id)).toBe(true)
    expect(kit.state().image).toMatchObject({ prompt: 'a leafcutter ant on wet moss', family: 'GPT Image 2' })
    expect(kit.state().said.image).toBe('Prompt and model copied from Ant on moss')
    expect(imageView(kit.state(), kit.facts).plan.family?.name).toBe('GPT Image 2')
    expect(kit.session.sent).toEqual([])
  })

  /** The made-up sellers, with GPT Image 2 listing a field for pictures to work from. */
  const withReferenceModel = async () =>
    (JSON.parse(JSON.stringify(SAMPLE_SNAPSHOT)) as typeof SAMPLE_SNAPSHOT)
      .map((seller) => {
        for (const provider of seller.providers as unknown as { serviceCapabilities: Record<string, { supportedParameters?: string[] }> }[]) {
          const model = provider.serviceCapabilities['gpt-image-2']
          if (model) model.supportedParameters = ['image_urls', 'size']
        }
        return seller
      })
      .map(sellerSummaryFromMetadata)

  it('takes a picture to the Image composer as one to work from, on a model that takes one', async () => {
    const kit = await withPicture({ sellers: withReferenceModel })
    kit.state().setImage({ family: 'FLUX 2' })
    expect(await kit.state().workFromAsset(kit.picture.id)).toBe(true)
    expect(kit.state().image.family).toBe('GPT Image 2')
    expect(kit.state().image.references.map((reference) => reference.sourceId)).toEqual([kit.picture.id])
    expect(kit.state().said.image).toBe('FLUX 2 takes no picture to work from, so the model is now GPT Image 2. Ant on moss added as a picture to work from.')
    expect(imageView(kit.state(), kit.facts).plan.maxReferences).toBe(4)
    expect(kit.session.sent).toEqual([])
  })

  it('keeps the model in use when it takes a picture to work from', async () => {
    const kit = await withPicture({ sellers: withReferenceModel })
    kit.state().setImage({ family: 'GPT Image 2' })
    expect(await kit.state().workFromAsset(kit.picture.id)).toBe(true)
    expect(kit.state().said.image).toBe('Ant on moss added as a picture to work from.')
  })

  it('lends the prompt and model instead when no model on the network takes a picture, and says why', async () => {
    const kit = await withPicture()
    expect(await kit.state().workFromAsset(kit.picture.id)).toBe(true)
    expect(kit.state().image).toMatchObject({ prompt: 'a leafcutter ant on wet moss', family: 'GPT Image 2', references: [] })
    expect(kit.state().said.image).toBe('No image model on the network takes a picture to work from right now. Prompt and model copied from Ant on moss.')
  })

  it('takes a video to the Video page in the mode it was sent for, on a model that takes a video', async () => {
    const kit = await ready()
    const clip = await kit.library.add({ origin: 'generated', kind: 'video', blob: new Blob([MP4 as BlobPart], { type: 'video/mp4' }), name: 'Ant walk', meta: { prompt: 'an ant walks', model: 'Seedance 2.0' } })
    kit.state().openPreview(clip.id)
    for (const mode of ['edit', 'extend', 'upscale'] as const) {
      expect(await kit.state().useAsSource(clip.id, mode)).toBe(true)
      const { plan } = videoView(kit.state(), kit.facts)
      expect(plan.mode).toBe(mode)
      expect(plan.sourceVideo).not.toBeNull()
      expect(kit.state().video.sourceVideo).toMatchObject({ sourceId: clip.id, name: 'Ant walk' })
    }
    expect(kit.state().said.video).toBe('Ant walk is in place: video to upscale.')
    expect(kit.state().previewId).toBeNull()
    expect(kit.session.sent).toEqual([])
  })

  it('refuses a mode no seller has a model for, and a file that is gone', async () => {
    const onlyCreate = async () => (JSON.parse(JSON.stringify(SAMPLE_SNAPSHOT).replaceAll('extend', 'xtnd')) as typeof SAMPLE_SNAPSHOT).map(sellerSummaryFromMetadata)
    const kit = await ready({ sellers: onlyCreate })
    const clip = await kit.library.add({ origin: 'uploaded', kind: 'video', blob: new Blob([MP4 as BlobPart], { type: 'video/mp4' }), name: 'clip.mp4' })
    expect(videoView(kit.state(), kit.facts).plan.modes.map((mode) => mode.value)).not.toContain('extend')
    expect(await kit.state().useAsSource(clip.id, 'extend')).toBe(false)
    expect(kit.state().notice.video).toBe('No seller offers a model for Extend right now.')
    expect(kit.state().video.sourceVideo).toBeNull()
    expect(await kit.state().useAsSource('asset_404', 'edit')).toBe(false)
    expect(kit.state().notice.video).toBe('That video is no longer in your library.')
  })

  it('says plainly when a file has no prompt or model to copy', async () => {
    const kit = await ready()
    const upload = await kit.library.add({ origin: 'uploaded', kind: 'image', blob: new Blob([JPEG as BlobPart], { type: 'image/png' }), name: 'holiday.png' })
    kit.state().setImage({ prompt: 'mine' })
    expect(await kit.state().copyFromAsset(upload.id)).toBe(false)
    expect(kit.state().image.prompt).toBe('mine')
    expect(kit.state().said.image).toBe('holiday.png has no prompt or model to copy.')
    expect(await kit.state().copyFromAsset('asset_404')).toBe(false)
    expect(kit.state().notice.image).toBe('That file is no longer in your library.')
  })
})

describe('results in the library', () => {
  it('puts a result’s prompt, model and settings back in its composer', async () => {
    const kit = await ready({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2', count: 1, format: 'webp' })
    await kit.state().press('image')
    const [asset] = generated('image')
    kit.state().setImage({ prompt: 'something else', family: 'GPT Image 2', format: 'jpeg' })
    kit.state().openPreview(asset.id)
    expect(await kit.state().reuse(asset.id)).toBe('image')
    expect(kit.state().image).toMatchObject({ prompt: 'an ant', family: 'FLUX 2', size: '1024x1024', count: 1, format: 'webp' })
    expect(kit.state().previewId).toBeNull()
    expect(await kit.state().reuse('asset_404')).toBeNull()
  })

  it('deletes through the library, with the settings kept for it', async () => {
    const kit = await ready({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    await kit.state().press('image')
    const [asset] = generated('image')
    kit.state().openPreview(asset.id)
    await kit.state().remove(asset.id)
    expect(generated('image')).toEqual([])
    expect(await kit.library.bytes(asset.id)).toBeNull()
    expect(await kit.notes.settings(asset.id)).toBeNull()
    expect(kit.state().previewId).toBeNull()
  })

  it('will not delete a picture that is the first frame in the composer', async () => {
    const kit = await ready({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    await kit.state().press('image')
    const [asset] = generated('image')
    await kit.state().useAsFirstFrame(asset.id)
    await kit.state().remove(asset.id)
    expect(generated('image')).toHaveLength(1)
    expect(kit.state().notice.image).toBe("an ant is in use (as a frame here, or on the editor's timeline). Remove it there first.")
  })

  it('drops the settings of results deleted elsewhere', async () => {
    const kit = testStore()
    await kit.notes.setSettings('asset_gone', { count: 1 })
    const kept = await kit.library.add({ origin: 'generated', kind: 'image', blob: new Blob([JPEG as BlobPart], { type: 'image/jpeg' }), name: 'kept' })
    await kit.notes.setSettings(kept.id, { count: 2 })
    await kit.state().start()
    await settle()
    expect(await kit.notes.settingsIds()).toEqual([kept.id])
  })

  it('names a file after the first words of its prompt', () => {
    expect(resultName('  an ant\n on a leaf ', 'image')).toBe('an ant on a leaf')
    expect(resultName('', 'video')).toBe('Video')
    const long = resultName('a leafcutter ant carrying a glowing green seed across wet moss, macro photograph', 'image')
    expect(long).toBe('a leafcutter ant carrying a glowing green seed across wet…')
  })
})

describe('coming back after a reload', () => {
  /** A video accepted and being waited for when the page closed: the job and the page's note are all that is left. */
  async function interrupted() {
    const jobs = memoryStore()
    const first = await ready({ jobs, answers: [accepted(), json(200, { status: 'PROCESSING' })], sleep: () => new Promise<void>(() => {}) })
    first.state().setVideo({ prompt: 'an ant crosses a leaf', family: 'Seedance 2.0', resolution: '480p' })
    await first.state().press('video')
    await settle()
    expect(loadJob(jobs, GENERATION_JOB_KEYS)).not.toBeNull()
    return { jobs, notes: first.notes, library: { library: first.library, files: first.files } }
  }

  it('picks the video up with a buyer attached, as it was asked for, and stores it', async () => {
    const before = await interrupted()
    const kit = testStore({ ...before, answers: [json(200, { status: 'PROCESSING' }), delivered()] })
    await kit.state().start()
    await settle()
    expect(kit.session.sent.map((request) => request.path)).toEqual(['/api/v1/video/retrieve', '/api/v1/video/retrieve'])
    expect(generated('video')).toMatchObject([{ model: 'Seedance 2.0', seller: 'Sample Seller One', prompt: 'an ant crosses a leaf', priceUsdc: '150000' }])
    expect(kit.state().entries).toEqual([])
    expect(await kit.notes.job()).toBeNull()
  })

  it('shows it as waiting for the wallet without a buyer, then picks it up when one is attached', async () => {
    const before = await interrupted()
    const kit = testStore({ ...before, connected: false, answers: [delivered()] })
    await kit.state().start()
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ id: 'item_1', status: 'held', hold: 'kept', family: 'Seedance 2.0', note: WAITING_FOR_WALLET })
    expect(kit.session.sent).toEqual([])
    // Resume cannot reach a seller without a buyer; the job stays.
    await kit.state().resumeVideo('item_1')
    expect(kit.state().entries[0]).toMatchObject({ status: 'held', note: WAITING_FOR_WALLET })
    expect(loadJob(before.jobs, GENERATION_JOB_KEYS)).not.toBeNull()

    kit.facts.blocker = null
    kit.facts.blockerText = null
    await kit.state().useBackend(kit.backends.live)
    await settle()
    expect(generated('video')).toHaveLength(1)
    expect(kit.state().entries).toEqual([])
  })

  it('gives a remembered job an entry from the job itself when the page’s note is lost', async () => {
    const before = await interrupted()
    await before.notes.setJob(null)
    const kit = testStore({ ...before, connected: false })
    await kit.state().start()
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ id: 'item_1', status: 'held', family: 'seedance-2-0-text-to-video', sellerName: '11111111…', priceUsdc: '150000', duration: 5 })
  })

  it('still waits for a yes to a higher price', async () => {
    const jobs = memoryStore()
    const first = await ready({ jobs, answers: [accepted('150001')] })
    first.state().setVideo({ prompt: 'an ant', family: 'Seedance 2.0', resolution: '480p' })
    await first.state().press('video')
    await settle()
    const kit = testStore({ jobs, notes: first.notes, library: { library: first.library, files: first.files }, answers: [delivered()] })
    await kit.state().start()
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ status: 'held', hold: 'price' })
    expect(kit.state().entries[0].note).toContain('above the 0.15 USDC on the button')
    expect(kit.session.sent).toEqual([])
    await kit.state().resumeVideo('item_1')
    expect(generated('video')).toMatchObject([{ priceUsdc: '150001' }])
  })

  it('asks for the yes again after a reload when the page’s notes cannot be written or read', async () => {
    const jobs = memoryStore()
    const broken: CreateNotes = {
      ...memoryNotes(),
      job: () => Promise.reject(new Error('this browser has no IndexedDB')),
      setJob: () => Promise.reject(new Error('this browser has no IndexedDB')),
    }
    const first = await ready({ jobs, notes: broken, answers: [accepted('150001')] })
    first.state().setVideo({ prompt: 'an ant', family: 'Seedance 2.0', resolution: '480p' })
    await first.state().press('video')
    await settle()
    const kit = testStore({ jobs, notes: broken, library: { library: first.library, files: first.files }, answers: [delivered()] })
    await kit.state().start()
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ status: 'held', hold: 'price', priceUsdc: '150001' })
    expect(kit.state().entries[0].note).toBe('The seller accepted at 0.150001 USDC, above the 0.15 USDC on the button. Nothing is downloaded or charged unless you accept.')
    expect(kit.session.sent).toEqual([])
    expect(generated('video')).toEqual([])
  })

  it('does not ask again once the higher price was agreed to', async () => {
    const jobs = memoryStore()
    const first = await ready({ jobs, answers: [accepted('150001'), new Error('Connection lost')] })
    first.state().setVideo({ prompt: 'an ant', family: 'Seedance 2.0', resolution: '480p' })
    await first.state().press('video')
    await settle()
    await first.state().resumeVideo('item_1')
    await settle()
    expect(loadJob(jobs, GENERATION_JOB_KEYS)).not.toBeNull()
    const kit = testStore({ jobs, notes: first.notes, library: { library: first.library, files: first.files }, answers: [delivered()] })
    await kit.state().start()
    await settle()
    expect(generated('video')).toMatchObject([{ priceUsdc: '150001' }])
  })

  it('says a video may exist when the page closed before the seller answered, and clears the leftover note', async () => {
    const jobs = memoryStore()
    const first = await ready({ jobs, answers: [new Error('Connection lost')] })
    first.state().setVideo({ prompt: 'an ant', family: 'Seedance 2.0', resolution: '480p' })
    await first.state().press('video')
    await settle()
    // As if the page had closed while the request was in the air: a note, an unanswered create, no job.
    await first.notes.setJob({
      id: 'item_9', prompt: 'an ant', family: 'Seedance 2.0', service: 'seedance-2-0-text-to-video', sellerName: 'Sample Seller One', sellerPeerId: SAMPLE_SELLER_ONE,
      priceUsdc: '150000', createdAt: 1, width: null, height: null, duration: 5, madeFrom: null, settings: {}, hold: null, note: null,
    })
    const kit = testStore({ jobs, notes: first.notes })
    await kit.state().start()
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ id: 'item_9', status: 'failed', charged: 'maybe', note: 'The page was closed before the seller answered. A video may have started there and cannot be found.' })
    expect(await kit.notes.job()).toBeNull()
  })

  it('has nothing to show for a note whose job is simply gone', async () => {
    const before = await interrupted()
    before.jobs.removeItem(GENERATION_JOB_KEYS.job)
    const kit = testStore({ ...before })
    await kit.state().start()
    await settle()
    expect(kit.state().entries).toEqual([])
    expect(await kit.notes.job()).toBeNull()
  })
})
