import { describe, expect, it } from 'vitest'
import { SAMPLE_SELLERS, SAMPLE_SELLER_ONE } from '../network/fixtures/generationSellers'
import { imageOffers, videoGenOffers } from '../network/generationOffers'
import { CreateBlockedError } from '../network/videoEdit'
import { GENERATION_JOB_KEYS } from '../network/videoGen'
import { chargedText, elapsed, phaseText, shapeOf } from './format'
import { liveBackend } from './liveBackend'
import { NOT_CONNECTED, WAITING_FOR_WALLET, publicBackend } from './publicBackend'
import { JPEG, fakeSession, json, memoryStore, pictureAnswer } from './testKit'

const flux = imageOffers(SAMPLE_SELLERS).find((offer) => offer.service === 'flux-2-pro' && offer.peerId === SAMPLE_SELLER_ONE)!
const seedance = videoGenOffers(SAMPLE_SELLERS).find((offer) => offer.service === 'seedance-2-0-text-to-video')!
const picture = { prompt: 'an ant', size: '1024x1024', format: 'jpeg' as const }
const clip = { prompt: 'an ant', seconds: 5, resolution: '480p', aspectRatio: '', firstFrame: null, lastFrame: null, sound: true }

describe('the public backend', () => {
  it('is not connected, reads the real seller list, and knows no deposit', async () => {
    const open = publicBackend({ sellers: async () => SAMPLE_SELLERS })
    expect(open.connected).toBe(false)
    expect(await open.account()).toEqual({ networkReachable: false, freeDepositUsdc: null })
    const offers = await open.offers()
    expect(offers.image.map((offer) => offer.service)).toContain('z-image-turbo')
    expect(offers.video.map((offer) => offer.service)).toContain('seedance-2-0-text-to-video')
    expect(await open.account()).toEqual({ networkReachable: true, freeDepositUsdc: null })
    // The same prices a buyer would be quoted.
    expect(open.quoteImages(flux, picture, 2)).toEqual({ ok: true, usdc: 60_000n, each: 30_000n })
    expect(open.quoteVideo(seedance, clip)).toEqual({ ok: true, usdc: 150_000n })
  })

  it('says the network is not reachable when the list cannot be read', async () => {
    const open = publicBackend({ sellers: async () => Promise.reject(new Error('no relay answered at http://127.0.0.1:8917')) })
    await expect(open.offers()).rejects.toThrow('no relay answered')
    expect(await open.account()).toEqual({ networkReachable: false, freeDepositUsdc: null })
  })

  it('makes nothing and sends nothing', async () => {
    const open = publicBackend({ sellers: async () => SAMPLE_SELLERS })
    expect(await open.generateImage(flux, picture, 30_000n)).toEqual({ kind: 'failed', reason: NOT_CONNECTED, charged: 'no' })
    expect(await open.createVideo(seedance, clip, 150_000n, 'item_1')).toEqual({ kind: 'refused', reason: NOT_CONNECTED })
    expect(open.pendingVideo()).toEqual({ job: null, unansweredSince: null })
    open.forgetVideo()
    open.forgetUnanswered()
  })

  it('still sees a video job a buyer left behind, keeps it, and lets the user give it up', async () => {
    const store = memoryStore()
    const session = fakeSession([json(200, { queue_id: 'job_1' })])
    const live = liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => session, account: () => ({ networkReachable: true, freeDepositUsdc: 5n }), store })
    const created = await live.createVideo(seedance, clip, 150_000n, 'item_1')
    if (created.kind !== 'accepted') throw new Error('not accepted')

    const open = publicBackend({ sellers: async () => SAMPLE_SELLERS, store })
    expect(open.pendingVideo().job?.tag).toBe('item_1')
    expect(await open.waitForVideo(created.job, { onDelivered: () => {} })).toEqual({ kind: 'kept', reason: WAITING_FOR_WALLET })
    expect(store.getItem(GENERATION_JOB_KEYS.job)).not.toBeNull()
    expect(session.sent).toHaveLength(1)
    open.forgetVideo()
    expect(store.getItem(GENERATION_JOB_KEYS.job)).toBeNull()
  })
})

describe('the live backend', () => {
  const backend = (answers: Parameters<typeof fakeSession>[0], change: Partial<Parameters<typeof liveBackend>[0]> = {}) => {
    const session = fakeSession(answers)
    const store = memoryStore()
    return { session, store, live: liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => session, account: () => ({ networkReachable: true, freeDepositUsdc: 5n }), store, sleep: async () => {}, ...change }) }
  }

  it('reads offers from the seller list it is given, and the account as it is told', async () => {
    const { live } = backend([])
    expect(live.connected).toBe(true)
    expect((await live.offers()).image.map((offer) => offer.service)).toContain('z-image-turbo')
    expect(await live.account()).toEqual({ networkReachable: true, freeDepositUsdc: 5n })
  })

  it('returns the picture at the quoted price', async () => {
    const { live, session } = backend([pictureAnswer()])
    const outcome = await live.generateImage(flux, picture, 30_000n)
    expect(outcome).toMatchObject({ kind: 'made', chargedUsdc: 30_000n })
    expect(outcome.kind === 'made' && outcome.image.type).toBe('image/jpeg')
    expect(session.sent).toHaveLength(1)
  })

  it('sends nothing when the seller cannot be reached', async () => {
    const { live, session } = backend([pictureAnswer()], { connect: async () => Promise.reject(new Error('ICE failed')) })
    expect(await live.generateImage(flux, picture, 30_000n)).toEqual({ kind: 'failed', reason: 'The seller could not be reached (ICE failed). Nothing was sent.', charged: 'no' })
    expect(await live.createVideo(seedance, clip, 150_000n, 'item_1')).toEqual({ kind: 'refused', reason: 'The seller could not be reached (ICE failed)' })
    expect(session.sent).toHaveLength(0)
  })

  it('downloads a picture the seller answered with as a link, and says so when it cannot', async () => {
    const link = json(200, { data: [{ url: 'https://example.com/a.jpg' }] })
    const fetched = backend([link], { fetchLink: async () => new Blob([JPEG as BlobPart], { type: 'image/jpeg' }) })
    expect(await fetched.live.generateImage(flux, picture, 30_000n)).toMatchObject({ kind: 'made', chargedUsdc: 30_000n })
    const blocked = backend([link], { fetchLink: async () => Promise.reject(new Error('CORS')) })
    const outcome = await blocked.live.generateImage(flux, picture, 30_000n)
    expect(outcome).toMatchObject({ kind: 'failed', charged: 'maybe' })
    expect(outcome.kind === 'failed' && outcome.reason).toContain('could not download it (CORS)')
  })

  it('keeps a linked file only as the picture its bytes say it is, whatever the host calls it', async () => {
    const link = json(200, { data: [{ url: 'https://example.com/a.jpg' }] })
    const svg = backend([link], { fetchLink: async () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/svg+xml' }) })
    const refused = await svg.live.generateImage(flux, picture, 30_000n)
    expect(refused).toMatchObject({ kind: 'failed', charged: 'maybe' })
    expect(refused.kind === 'failed' && refused.reason).toContain('not a picture')
    const mislabelled = backend([link], { fetchLink: async () => new Blob([JPEG as BlobPart], { type: 'text/html' }) })
    const made = await mislabelled.live.generateImage(flux, picture, 30_000n)
    expect(made.kind === 'made' && made.image.type).toBe('image/jpeg')
  })

  it('calls an answer without a picture not charged', async () => {
    const { live } = backend([json(200, { data: [] })])
    expect(await live.generateImage(flux, picture, 30_000n)).toMatchObject({ kind: 'failed', charged: 'no' })
  })

  it('does not promise that an answer carrying something in the picture\'s place is free', async () => {
    // The buyer pays for any answer with bytes or a link where the picture goes, whether or not this page can show it.
    const { live } = backend([json(200, { data: [{ b64_json: btoa('not a picture this page can read') }] })])
    expect(await live.generateImage(flux, picture, 30_000n)).toMatchObject({ kind: 'failed', charged: 'maybe' })
  })

  it('sends a picture request once more when it was lost before any payment was signed', async () => {
    const session = fakeSession([new Error('Connection lost'), pictureAnswer()])
    let connects = 0
    const live = liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => (connects++, session), account: () => ({ networkReachable: true, freeDepositUsdc: 5n }), store: memoryStore(), signatures: () => 3 })
    expect(await live.generateImage(flux, picture, 30_000n)).toMatchObject({ kind: 'made', chargedUsdc: 30_000n })
    expect(session.sent).toHaveLength(2)
    expect(connects).toBe(2)
  })

  it('sends a lost picture request only twice, and says nothing was charged', async () => {
    const session = fakeSession([new Error('Connection lost'), new Error('Connection lost'), pictureAnswer()])
    const live = liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => session, account: () => ({ networkReachable: true, freeDepositUsdc: 5n }), store: memoryStore(), signatures: () => 3 })
    expect(await live.generateImage(flux, picture, 30_000n)).toMatchObject({ kind: 'failed', charged: 'no' })
    expect(session.sent).toHaveLength(2)
  })

  it('never resends a picture request once a payment was signed, or when the count is not known', async () => {
    let signed = 3
    const paid = fakeSession([new Error('Connection lost'), pictureAnswer()])
    const paidRequest = paid.request.bind(paid)
    paid.request = async (...args) => {
      signed += 1
      return paidRequest(...args)
    }
    const store = memoryStore()
    const account = () => ({ networkReachable: true, freeDepositUsdc: 5n })
    expect(await liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => paid, account, store, signatures: () => signed }).generateImage(flux, picture, 30_000n)).toMatchObject({ kind: 'failed', charged: 'maybe' })
    expect(paid.sent).toHaveLength(1)
    const unknown = fakeSession([new Error('Connection lost'), pictureAnswer()])
    expect(await liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => unknown, account, store }).generateImage(flux, picture, 30_000n)).toMatchObject({ kind: 'failed', charged: 'maybe' })
    expect(unknown.sent).toHaveLength(1)
  })

  it('sends a video create once more when it was lost before any payment was signed', async () => {
    const session = fakeSession([new Error('Connection lost'), json(200, { queue_id: 'job_1' })])
    const live = liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => session, account: () => ({ networkReachable: true, freeDepositUsdc: 5n }), store: memoryStore(), signatures: () => 0 })
    expect(await live.createVideo(seedance, clip, 150_000n, 'item_1')).toMatchObject({ kind: 'accepted', job: { jobId: 'job_1' } })
    expect(session.sent).toHaveLength(2)
  })

  it('stops after a second lost video create, with nothing remembered and nothing blocked', async () => {
    const session = fakeSession([new Error('Connection lost'), new Error('Connection lost'), json(200, { queue_id: 'job_1' })])
    const live = liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => session, account: () => ({ networkReachable: true, freeDepositUsdc: 5n }), store: memoryStore(), signatures: () => 0 })
    expect(await live.createVideo(seedance, clip, 150_000n, 'item_1')).toMatchObject({ kind: 'refused' })
    expect(session.sent).toHaveLength(2)
    expect(live.pendingVideo()).toEqual({ job: null, unansweredSince: null })
  })

  it('keeps a lost video create as unanswered once a payment was signed', async () => {
    let signed = 0
    const session = fakeSession([new Error('Connection lost'), json(200, { queue_id: 'job_1' })])
    const request = session.request.bind(session)
    session.request = async (...args) => {
      signed += 1
      return request(...args)
    }
    const live = liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => session, account: () => ({ networkReachable: true, freeDepositUsdc: 5n }), store: memoryStore(), signatures: () => signed })
    expect(await live.createVideo(seedance, clip, 150_000n, 'item_1')).toMatchObject({ kind: 'no-answer' })
    expect(session.sent).toHaveLength(1)
    expect(live.pendingVideo().unansweredSince).not.toBeNull()
  })

  it('refuses a second create without opening a connection', async () => {
    let connects = 0
    const { live, store, session } = backend([json(200, { queue_id: 'job_1' })], {})
    const counted = liveBackend({ sellers: async () => SAMPLE_SELLERS, connect: async () => (connects++, session), account: () => ({ networkReachable: true, freeDepositUsdc: 5n }), store })
    await live.createVideo(seedance, clip, 150_000n, 'item_1')
    await expect(counted.createVideo(seedance, clip, 150_000n, 'item_2')).rejects.toBeInstanceOf(CreateBlockedError)
    expect(connects).toBe(0)
    expect(counted.pendingVideo().job?.tag).toBe('item_1')
    counted.forgetVideo()
    expect(store.getItem(GENERATION_JOB_KEYS.job)).toBeNull()
  })

  it('keeps a job whose seller has left the network', async () => {
    const { live } = backend([json(200, { queue_id: 'job_1' })])
    const created = await live.createVideo(seedance, clip, 150_000n, 'item_1')
    if (created.kind !== 'accepted') throw new Error('not accepted')
    const gone = liveBackend({ sellers: async () => [], connect: async () => fakeSession([]), account: () => ({ networkReachable: true, freeDepositUsdc: null }), store: memoryStore() })
    expect(await gone.waitForVideo(created.job, { onDelivered: () => {} })).toMatchObject({ kind: 'kept' })
  })
})

describe('the words on a tile', () => {
  it('formats time', () => {
    expect(elapsed(0)).toBe('0:00')
    expect(elapsed(7_400)).toBe('0:07')
    expect(elapsed(760_000)).toBe('12:40')
    expect(elapsed(-5)).toBe('0:00')
  })

  it('names each phase', () => {
    expect(phaseText(null, 'image')).toBe('Sending')
    expect(phaseText({ phase: 'queued', bytes: 0, text: null }, 'video')).toBe('Queued')
    expect(phaseText({ phase: 'making', bytes: 0, text: null }, 'image')).toBe('Making the picture')
    expect(phaseText({ phase: 'making', bytes: 0, text: null }, 'video')).toBe('Making the video')
    expect(phaseText({ phase: 'downloading', bytes: 2_200_000, text: null }, 'video')).toBe('Downloading 2.2 MB')
  })

  it('says whether money moved, exactly', () => {
    expect(chargedText({ charged: 'yes', priceUsdc: '159250' })).toBe('Charged 0.15925 USDC')
    expect(chargedText({ charged: 'maybe', priceUsdc: '159250' })).toBe('May have been charged')
    expect(chargedText({ charged: 'no', priceUsdc: '159250' })).toBe('Not charged')
  })

  it('gives a tile the file’s shape, else the one asked for, else its kind’s usual one', () => {
    expect(shapeOf({ kind: 'image', width: 1280, height: 720 })).toBeCloseTo(16 / 9)
    expect(shapeOf({ kind: 'video', width: null, height: null, settings: { aspectRatio: '9:16' } })).toBeCloseTo(9 / 16)
    expect(shapeOf({ kind: 'video', width: 0, height: 0 })).toBeCloseTo(16 / 9)
    expect(shapeOf({ kind: 'image', width: null, height: null })).toBe(1)
  })
})
