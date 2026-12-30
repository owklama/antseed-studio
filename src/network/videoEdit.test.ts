import { buyerFault, type RequestInput, type SerializedHttpResponse } from '@antseed/web-sdk'
import { describe, expect, it } from 'vitest'
import type { KeyValueStore } from './buyerKey.ts'
import {
  CreateBlockedError,
  JOB_STORAGE,
  createEdit,
  forgetUnansweredCreate,
  loadJob,
  unansweredCreate,
  waitForEdit,
  type EditSession,
  type SavedJob,
  type WaitEvent,
  PROOF_JOB_KEYS,
} from './videoEdit.ts'
import type { EditTarget } from './videoRequest.ts'

const TARGET: EditTarget = { provider: 'venice-video', service: 'example-video-to-video', protocol: 'venice-video' }
const INPUT = { prompt: 'pencil sketch', seconds: 5, resolution: '480p', videoDataUrl: 'data:video/mp4;base64,AAAA' }
const SELLER = 'a'.repeat(40)
const MP4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4])

function memoryStore(): KeyValueStore & { entries: Map<string, string> } {
  const entries = new Map<string, string>()
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, value),
    removeItem: (key) => void entries.delete(key),
  }
}

function json(statusCode: number, body: unknown, headers: Record<string, string> = {}): SerializedHttpResponse {
  return { requestId: 'r', statusCode, headers: { 'content-type': 'application/json', ...headers }, body: new TextEncoder().encode(JSON.stringify(body)) }
}

type Step = SerializedHttpResponse | Error | { stream: Uint8Array[]; headers?: Record<string, string> }

/** A seller session that plays back `steps` in order and records what it was sent. */
function fakeSession(steps: Step[]): EditSession & { sent: RequestInput[] } {
  const sent: RequestInput[] = []
  return {
    sent,
    async request(input, callbacks) {
      sent.push(input)
      const step = steps.shift()
      if (!step) throw new Error('no more answers scripted')
      if (step instanceof Error) throw step
      if ('stream' in step) {
        step.stream.forEach((chunk, index) => callbacks?.onChunk?.(chunk, index === step.stream.length - 1))
        return { requestId: 'r', statusCode: 200, headers: { 'content-type': 'video/mp4', 'x-antseed-video-delivered': '1', ...step.headers }, body: new Uint8Array(0) }
      }
      return step
    },
  }
}

const accepted = (price = '162500') => json(200, { queue_id: 'job_123' }, { 'x-antseed-video-price-usdc': price })
const create = (session: EditSession, store: KeyValueStore, quotedUsdc = 162_500n) =>
  createEdit({ keys: PROOF_JOB_KEYS, session, target: TARGET, sellerPeerId: SELLER, input: INPUT, quotedUsdc, store, now: () => 1_000 })

const JOB: SavedJob = { ...TARGET, sellerPeerId: SELLER, jobId: 'job_123', priceUsdc: '162500', quotedUsdc: '162500', seconds: 5, resolution: '480p', prompt: 'pencil sketch', createdAt: 1_000 }
const noSleep = async () => {}

describe('creating an edit', () => {
  it('remembers the accepted job, with what was agreed', async () => {
    const store = memoryStore()
    const outcome = await create(fakeSession([accepted()]), store)
    expect(outcome).toEqual({ kind: 'accepted', job: JOB, priceAboveQuote: false })
    expect(loadJob(store, PROOF_JOB_KEYS)).toEqual(JOB)
    expect(unansweredCreate(store, PROOF_JOB_KEYS)).toBeNull()
  })

  it('hands the accepted job back when the browser refuses to store it, and still knows a job may have started', async () => {
    const store = memoryStore()
    const full: KeyValueStore = { ...store, setItem: (key, value) => (key === PROOF_JOB_KEYS.job ? (() => { throw new Error('QuotaExceededError') })() : store.setItem(key, value)) }
    const outcome = await create(fakeSession([accepted()]), full)
    expect(outcome).toEqual({ kind: 'accepted', job: JOB, priceAboveQuote: false })
    // Nothing says "no job": a reload does not send a second create.
    expect(unansweredCreate(store, PROOF_JOB_KEYS)).toBe(1_000)
  })

  it('never creates again while a job is remembered', async () => {
    const store = memoryStore()
    await create(fakeSession([accepted()]), store)
    const second = fakeSession([accepted()])
    await expect(create(second, store)).rejects.toBeInstanceOf(CreateBlockedError)
    expect(second.sent).toHaveLength(0)
  })

  it('flags a job accepted above the quote, so nothing downloads it without a yes', async () => {
    const outcome = await create(fakeSession([accepted('200000')]), memoryStore())
    expect(outcome).toMatchObject({ kind: 'accepted', priceAboveQuote: true, job: { priceUsdc: '200000', quotedUsdc: '162500' } })
  })

  it('does not flag a job accepted at or below the quote', async () => {
    expect(await create(fakeSession([accepted('100000')]), memoryStore())).toMatchObject({ priceAboveQuote: false })
  })

  it('reports an unfunded buyer and remembers nothing', async () => {
    const store = memoryStore()
    const outcome = await create(fakeSession([json(402, { error: 'payment_required', requiredReserve: '1000000', message: 'Out of credits.' })]), store)
    expect(outcome).toEqual({ kind: 'needs-funds', requiredReserveUsdc: 1_000_000n, reason: 'payment_required: Out of credits.' })
    expect(store.entries.size).toBe(0)
  })

  it('reports a refusal with the seller’s reason and allows another try', async () => {
    const store = memoryStore()
    const outcome = await create(fakeSession([json(422, { error: { code: 'invalid_video_duration', message: 'duration must be 5' } })]), store)
    expect(outcome).toEqual({ kind: 'refused', reason: 'HTTP 422: invalid_video_duration: duration must be 5' })
    expect(store.entries.size).toBe(0)
    expect((await create(fakeSession([accepted()]), store)).kind).toBe('accepted')
  })

  it('treats the buyer’s own refusal before sending as nothing started', async () => {
    const store = memoryStore()
    const outcome = await create(fakeSession([buyerFault('Video costs 6 USDC, limit is 5 USDC', 'buyer-budget-too-low')]), store)
    expect(outcome).toEqual({ kind: 'refused', reason: 'Video costs 6 USDC, limit is 5 USDC' })
    expect(unansweredCreate(store, PROOF_JOB_KEYS)).toBeNull()
  })

  it('after a create with no answer, blocks every new create until the user clears it', async () => {
    const store = memoryStore()
    const outcome = await create(fakeSession([new Error('Request timed out')]), store)
    expect(outcome).toEqual({ kind: 'no-answer', reason: 'Request timed out' })
    expect(unansweredCreate(store, PROOF_JOB_KEYS)).toBe(1_000)

    const retry = fakeSession([accepted()])
    await expect(create(retry, store)).rejects.toBeInstanceOf(CreateBlockedError)
    expect(retry.sent).toHaveLength(0)

    forgetUnansweredCreate(store, PROOF_JOB_KEYS)
    expect((await create(retry, store)).kind).toBe('accepted')
  })

  it('ignores a damaged saved job instead of resuming nonsense', () => {
    const store = memoryStore()
    store.setItem(JOB_STORAGE, '{"jobId":"job_123"}')
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
    store.setItem(JOB_STORAGE, 'not json')
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
  })
})

describe('reading a kept job', () => {
  it('does not read a job whose quoted price is not a whole amount', () => {
    const store = memoryStore()
    store.setItem(PROOF_JOB_KEYS.job, JSON.stringify({ ...JOB, quotedUsdc: '0.16' }))
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
  })

  it('reads an accepted price that is missing or not a whole amount as none', () => {
    const store = memoryStore()
    for (const priceUsdc of [undefined, 'soon', 12]) {
      store.setItem(PROOF_JOB_KEYS.job, JSON.stringify({ ...JOB, priceUsdc }))
      expect(loadJob(store, PROOF_JOB_KEYS)).toEqual({ ...JOB, priceUsdc: null })
    }
  })
})

describe('waiting for the video', () => {
  function seeded() {
    const store = memoryStore()
    store.setItem(JOB_STORAGE, JSON.stringify(JOB))
    return store
  }

  it('polls while the seller is working, then returns the streamed MP4 and forgets the job', async () => {
    const store = seeded()
    const events: WaitEvent[] = []
    const session = fakeSession([json(200, { status: 'PROCESSING' }), json(200, { status: 'PROCESSING' }), { stream: [MP4.subarray(0, 10), MP4.subarray(10)] }])
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS, session, job: JOB, store, onEvent: (event) => events.push(event), sleep: noSleep })
    expect(outcome.kind).toBe('delivered')
    if (outcome.kind !== 'delivered') return
    expect(outcome.bytes).toBe(MP4.length)
    expect(new Uint8Array(await outcome.video.arrayBuffer())).toEqual(MP4)
    expect(outcome.video.type).toBe('video/mp4')
    expect(session.sent).toHaveLength(3)
    expect(session.sent[0].path).toBe('/api/v1/video/retrieve')
    expect(events.filter((event) => event.type === 'download').at(-1)).toEqual({ type: 'download', bytes: MP4.length })
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
  })

  it('ends a failed job with the seller’s reason and forgets it', async () => {
    const store = seeded()
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS, session: fakeSession([json(200, { status: 'FAILED', error: { message: 'No person detected' } })]), job: JOB, store, sleep: noSleep })
    expect(outcome).toMatchObject({ kind: 'failed', reason: expect.stringMatching(/^No person detected\. The video is not charged\./) })
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
  })

  it('does not take a stream the buyer did not record as delivered for the video', async () => {
    const store = seeded()
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS, session: fakeSession([{ stream: [MP4], headers: { 'x-antseed-video-delivered': '' } }]), job: JOB, store, sleep: noSleep })
    expect(outcome.kind).toBe('failed')
  })

  it('keeps the job when the seller cannot be reached, and resumes with the same job id', async () => {
    const store = seeded()
    const down = Array.from({ length: 5 }, () => new Error('DataChannel closed'))
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS, session: fakeSession(down), job: JOB, store, sleep: noSleep })
    expect(outcome).toMatchObject({ kind: 'kept' })
    expect(loadJob(store, PROOF_JOB_KEYS)).toEqual(JOB)

    const later = fakeSession([{ stream: [MP4] }])
    expect((await waitForEdit({ keys: PROOF_JOB_KEYS, session: later, job: loadJob(store, PROOF_JOB_KEYS)!, store, sleep: noSleep })).kind).toBe('delivered')
    expect(JSON.parse(later.sent[0].body as string)).toEqual({ model: 'example-video-to-video', queue_id: 'job_123' })
  })

  it('starts the download over after an interrupted stream instead of joining two halves', async () => {
    const store = seeded()
    const session: EditSession & { calls: number } = {
      calls: 0,
      async request(_input, callbacks) {
        this.calls += 1
        if (this.calls === 1) {
          callbacks?.onChunk?.(MP4.subarray(0, 8), false)
          throw new Error('Video download interrupted')
        }
        callbacks?.onChunk?.(MP4, true)
        return { requestId: 'r', statusCode: 200, headers: { 'content-type': 'video/mp4', 'x-antseed-video-delivered': '1' }, body: new Uint8Array(0) }
      },
    }
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS, session, job: JOB, store, sleep: noSleep })
    expect(outcome.kind === 'delivered' && outcome.bytes).toBe(MP4.length)
  })

  it('waits as long as a busy seller asks before the next check', async () => {
    const waits: number[] = []
    const session = fakeSession([json(429, {}, { 'retry-after': '7' }), { stream: [MP4] }])
    await waitForEdit({ keys: PROOF_JOB_KEYS, session, job: JOB, store: seeded(), sleep: async (ms) => void waits.push(ms) })
    expect(waits).toEqual([7_000])
  })

  it('gives up for now after the allowed number of checks, keeping the job', async () => {
    const store = seeded()
    const session = fakeSession(Array.from({ length: 3 }, () => json(200, { status: 'IN_PROGRESS' })))
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS, session, job: JOB, store, maxPolls: 3, sleep: noSleep })
    expect(outcome.kind).toBe('kept')
    expect(session.sent).toHaveLength(3)
    expect(loadJob(store, PROOF_JOB_KEYS)).toEqual(JOB)
  })

  it('stops between checks when asked, keeping the job', async () => {
    const store = seeded()
    const controller = new AbortController()
    const session = fakeSession([json(200, { status: 'PROCESSING' }), json(200, { status: 'PROCESSING' })])
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS, session, job: JOB, store, signal: controller.signal, sleep: async () => controller.abort() })
    expect(outcome.kind).toBe('kept')
    expect(session.sent).toHaveLength(1)
    expect(loadJob(store, PROOF_JOB_KEYS)).toEqual(JOB)
  })

  it('leaves alone a newer job that took this one’s place while it was being asked for', async () => {
    const store = seeded()
    const newer = { ...JOB, jobId: 'job_newer' }
    const session = fakeSession([json(404, { error: { code: 'video_route_not_found' } })])
    const asked = session.request.bind(session)
    // Another tab finishes this job and starts the next one under the same key before the seller answers.
    session.request = async (...args: Parameters<typeof asked>) => {
      store.setItem(PROOF_JOB_KEYS.job, JSON.stringify(newer))
      return asked(...args)
    }
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS, session, job: JOB, store, sleep: noSleep })
    expect(outcome.kind).toBe('failed')
    expect(loadJob(store, PROOF_JOB_KEYS)).toEqual(newer)
  })

  it('forgets a job the seller no longer has', async () => {
    const store = seeded()
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS, session: fakeSession([json(404, { error: { code: 'video_route_not_found' } })]), job: JOB, store, sleep: noSleep })
    expect(outcome.kind).toBe('failed')
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
  })
})

describe('a page with its own job keys', () => {
  const EDITOR = { job: 'antseed-studio.live-job', pendingCreate: 'antseed-studio.live-create-sent' }

  it('remembers its job under its own key, with its tag, apart from the proof page', async () => {
    const store = memoryStore()
    const outcome = await createEdit({ session: fakeSession([accepted()]), target: TARGET, sellerPeerId: SELLER, input: INPUT, quotedUsdc: 162_500n, store, now: () => 1_000, keys: EDITOR, tag: 'edit_abc' })
    expect(outcome.kind).toBe('accepted')
    expect(loadJob(store, EDITOR)).toEqual({ ...JOB, tag: 'edit_abc' })
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
    expect([...store.entries.keys()]).toEqual([EDITOR.job])
  })

  it('is not blocked by the proof page’s job or its unanswered create, and does not block it', async () => {
    const store = memoryStore()
    await create(fakeSession([accepted()]), store)
    const editor = fakeSession([accepted()])
    await createEdit({ session: editor, target: TARGET, sellerPeerId: SELLER, input: INPUT, quotedUsdc: 162_500n, store, keys: EDITOR })
    expect(editor.sent).toHaveLength(1)
    await expect(createEdit({ session: fakeSession([accepted()]), target: TARGET, sellerPeerId: SELLER, input: INPUT, quotedUsdc: 162_500n, store, keys: EDITOR })).rejects.toBeInstanceOf(CreateBlockedError)
  })

  it('keeps its own unanswered marker', async () => {
    const store = memoryStore()
    await createEdit({ session: fakeSession([new Error('connection lost')]), target: TARGET, sellerPeerId: SELLER, input: INPUT, quotedUsdc: 162_500n, store, now: () => 5, keys: EDITOR })
    expect(unansweredCreate(store, EDITOR)).toBe(5)
    expect(unansweredCreate(store, PROOF_JOB_KEYS)).toBeNull()
    forgetUnansweredCreate(store, EDITOR)
    expect(unansweredCreate(store, EDITOR)).toBeNull()
  })
})

describe('saving a delivered video before forgetting its job', () => {
  const seededJob = () => {
    const store = memoryStore()
    store.setItem(JOB_STORAGE, JSON.stringify(JOB))
    return store
  }

  it('hands the video over while the job is still remembered, then forgets it', async () => {
    const store = seededJob()
    const seen: { bytes: number; jobStillThere: boolean }[] = []
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS,
      session: fakeSession([{ stream: [MP4] }]),
      job: JOB,
      store,
      sleep: noSleep,
      onDelivered: async (video, bytes) => void seen.push({ bytes: video.size + bytes, jobStillThere: loadJob(store, PROOF_JOB_KEYS) !== null }),
    })
    expect(outcome.kind).toBe('delivered')
    expect(seen).toEqual([{ bytes: 32, jobStillThere: true }])
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
  })

  it('keeps the job when the video could not be saved, so it can be fetched again', async () => {
    const store = seededJob()
    const outcome = await waitForEdit({ keys: PROOF_JOB_KEYS,
      session: fakeSession([{ stream: [MP4] }]),
      job: JOB,
      store,
      sleep: noSleep,
      onDelivered: async () => {
        throw new Error('quota exceeded')
      },
    })
    expect(outcome).toMatchObject({ kind: 'kept' })
    if (outcome.kind === 'kept') expect(outcome.reason).toMatch(/charged.*quota exceeded.*kept/)
    expect(loadJob(store, PROOF_JOB_KEYS)).toEqual(JOB)
  })
})

describe('a request that ends without an answer, and what the buyer signed for it', () => {
  const DROP = new Error(`Connection to ${SELLER} closed during request 690b4efa`)
  const send = (store: ReturnType<typeof memoryStore>, signatures?: () => number | null, session = fakeSession([DROP])) =>
    createEdit({ keys: PROOF_JOB_KEYS, session, target: TARGET, sellerPeerId: SELLER, input: INPUT, quotedUsdc: 162_500n, store, signatures })

  it('is a plain refusal that can be sent again when nothing was signed for payment', async () => {
    const store = memoryStore()
    const outcome = await send(store, () => 3)
    expect(outcome).toEqual({ kind: 'refused', reason: DROP.message, beforePayment: true })
    expect(unansweredCreate(store, PROOF_JOB_KEYS)).toBeNull()
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
    // Nothing blocks the next create.
    expect((await send(store, () => 3, fakeSession([accepted()]))).kind).toBe('accepted')
  })

  it('stays "no answer" when a payment authorization was signed while the request was out', async () => {
    const store = memoryStore()
    let signed = 0
    const session: EditSession & { sent: RequestInput[] } = {
      sent: [],
      request: async () => {
        signed += 1
        throw DROP
      },
    }
    const outcome = await send(store, () => signed, session)
    expect(outcome).toEqual({ kind: 'no-answer', reason: DROP.message })
    expect(unansweredCreate(store, PROOF_JOB_KEYS)).not.toBeNull()
    await expect(send(store, () => signed, fakeSession([accepted()]))).rejects.toBeInstanceOf(CreateBlockedError)
  })

  it('stays "no answer" when what was signed is not known', async () => {
    for (const signatures of [undefined, () => null]) {
      const store = memoryStore()
      expect(await send(store, signatures)).toEqual({ kind: 'no-answer', reason: DROP.message })
      expect(unansweredCreate(store, PROOF_JOB_KEYS)).not.toBeNull()
    }
  })

  it('treats a timeout the same way: it is what was signed that decides, not how the request ended', async () => {
    const store = memoryStore()
    expect(await send(store, () => 0, fakeSession([new Error('Request 1 timed out')]))).toMatchObject({ kind: 'refused', beforePayment: true })
  })

  it('does not mark an answered refusal as dropped', async () => {
    const store = memoryStore()
    const outcome = await send(store, () => 0, fakeSession([json(400, { error: { message: 'bad prompt' } })]))
    expect(outcome.kind).toBe('refused')
    expect(outcome).not.toHaveProperty('beforePayment')
  })
})
