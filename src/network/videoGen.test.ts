import type { RequestInput, SerializedHttpResponse } from '@antseed/web-sdk'
import { describe, expect, it } from 'vitest'
import type { KeyValueStore } from './buyerKey.ts'
import { SAMPLE_SELLERS, SAMPLE_SELLER_ONE } from './fixtures/generationSellers.ts'
import { videoGenOffers } from './generationOffers.ts'
import { CreateBlockedError, PROOF_JOB_KEYS, loadJob, unansweredCreate, waitForEdit } from './videoEdit.ts'
import { GENERATION_JOB_KEYS, createVideo } from './videoGen.ts'
import type { VideoGenInput } from './videoGenRequest.ts'

const offer = videoGenOffers(SAMPLE_SELLERS).find((candidate) => candidate.service === 'seedance-2-0-text-to-video')!
const input: VideoGenInput = { prompt: 'an ant crosses a leaf', seconds: 5, resolution: '480p', aspectRatio: '16:9', firstFrame: null, lastFrame: null, sound: true }

function memory(): KeyValueStore & { keys(): string[] } {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    keys: () => [...items.keys()],
  }
}

const json = (statusCode: number, body: unknown, headers: Record<string, string> = {}): SerializedHttpResponse => ({
  requestId: 'r',
  statusCode,
  headers: { 'content-type': 'application/json', ...headers },
  body: new TextEncoder().encode(JSON.stringify(body)),
})

function session(answers: (SerializedHttpResponse | Error)[]) {
  const sent: RequestInput[] = []
  return {
    sent,
    async request(request: RequestInput) {
      sent.push(request)
      const next = answers.shift()
      if (!next) throw new Error('no more answers')
      if (next instanceof Error) throw next
      return next
    },
  }
}

describe('creating a video', () => {
  it('remembers an accepted job under this page’s own keys, with its tag', async () => {
    const store = memory()
    const seller = session([json(200, { queue_id: 'job_1' }, { 'x-antseed-video-price-usdc': '150000' })])
    const outcome = await createVideo({ session: seller, offer, input, quotedUsdc: 150_000n, store, now: () => 1000, tag: 'item_1' })
    expect(outcome).toMatchObject({ kind: 'accepted', priceAboveQuote: false, job: { jobId: 'job_1', priceUsdc: '150000', quotedUsdc: '150000', tag: 'item_1', sellerPeerId: SAMPLE_SELLER_ONE } })
    expect(seller.sent).toHaveLength(1)
    expect(seller.sent[0].path).toBe('/api/v1/video/queue')
    expect(loadJob(store, GENERATION_JOB_KEYS)).toMatchObject({ jobId: 'job_1', service: offer.service, protocol: 'venice-video', seconds: 5 })
    expect(unansweredCreate(store, GENERATION_JOB_KEYS)).toBeNull()
    // The editor's and the proof page's jobs live elsewhere.
    expect(loadJob(store, PROOF_JOB_KEYS)).toBeNull()
    expect(store.keys()).toEqual(['antseed-studio.create-job'])
  })

  it('says when the seller accepted at more than the price on the button', async () => {
    const outcome = await createVideo({
      session: session([json(200, { queue_id: 'job_1' }, { 'x-antseed-video-price-usdc': '150001' })]),
      offer,
      input,
      quotedUsdc: 150_000n,
      store: memory(),
    })
    expect(outcome).toMatchObject({ kind: 'accepted', priceAboveQuote: true })
  })

  it('never sends a second create while a job is remembered', async () => {
    const store = memory()
    await createVideo({ session: session([json(200, { queue_id: 'job_1' })]), offer, input, quotedUsdc: 150_000n, store })
    const second = session([json(200, { queue_id: 'job_2' })])
    await expect(createVideo({ session: second, offer, input, quotedUsdc: 150_000n, store })).rejects.toBeInstanceOf(CreateBlockedError)
    expect(second.sent).toHaveLength(0)
  })

  it('keeps the marker of a create that got no answer, and blocks the next one', async () => {
    const store = memory()
    const outcome = await createVideo({ session: session([new Error('Connection closed during request')]), offer, input, quotedUsdc: 150_000n, store, now: () => 77 })
    expect(outcome).toEqual({ kind: 'no-answer', reason: 'Connection closed during request' })
    expect(unansweredCreate(store, GENERATION_JOB_KEYS)).toBe(77)
    const second = session([json(200, { queue_id: 'job_2' })])
    await expect(createVideo({ session: second, offer, input, quotedUsdc: 150_000n, store })).rejects.toBeInstanceOf(CreateBlockedError)
    expect(second.sent).toHaveLength(0)
  })

  it('clears the marker when the buyer’s own check refused before sending', async () => {
    const store = memory()
    const fault = Object.assign(new Error('Budget too low'), { code: 'buyer-budget-too-low' })
    expect(await createVideo({ session: session([fault]), offer, input, quotedUsdc: 150_000n, store })).toEqual({ kind: 'refused', reason: 'Budget too low' })
    expect(unansweredCreate(store, GENERATION_JOB_KEYS)).toBeNull()
  })

  it('stops at a 402 with nothing remembered', async () => {
    const store = memory()
    const outcome = await createVideo({ session: session([json(402, { error: 'payment_required', requiredReserve: '1000000' })]), offer, input, quotedUsdc: 150_000n, store })
    expect(outcome).toEqual({ kind: 'needs-funds', requiredReserveUsdc: 1_000_000n, reason: 'payment_required' })
    expect(store.keys()).toEqual([])
  })

  it('reports a refusal in the seller’s words with nothing remembered', async () => {
    const store = memory()
    const outcome = await createVideo({ session: session([json(400, { error: { code: 'invalid_duration', message: 'duration must be 5s or 10s' } })]), offer, input, quotedUsdc: 150_000n, store })
    expect(outcome).toEqual({ kind: 'refused', reason: 'HTTP 400: invalid_duration: duration must be 5s or 10s' })
    expect(store.keys()).toEqual([])
  })
})

describe('waiting for a generated video', () => {
  it('uses the edit’s waiting with this page’s keys: saved before the job is forgotten', async () => {
    const store = memory()
    const created = await createVideo({ session: session([json(200, { queue_id: 'job_1' })]), offer, input, quotedUsdc: 150_000n, store })
    if (created.kind !== 'accepted') throw new Error('not accepted')
    const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4])
    const order: string[] = []
    const seller = {
      calls: 0,
      async request(_request: RequestInput, callbacks?: { onChunk?: (data: Uint8Array, done: boolean) => void }): Promise<SerializedHttpResponse> {
        this.calls += 1
        if (this.calls === 1) return json(200, { status: 'PROCESSING' })
        callbacks?.onChunk?.(mp4, false)
        return { requestId: 'r', statusCode: 200, headers: { 'content-type': 'video/mp4', 'x-antseed-video-delivered': '1' }, body: new Uint8Array(0) }
      },
    }
    const outcome = await waitForEdit({
      session: seller,
      job: created.job,
      store,
      keys: GENERATION_JOB_KEYS,
      sleep: async () => {},
      onDelivered: () => {
        order.push(loadJob(store, GENERATION_JOB_KEYS) ? 'saved while the job is still remembered' : 'saved after the job was forgotten')
      },
    })
    expect(outcome).toMatchObject({ kind: 'delivered', bytes: mp4.length })
    expect(order).toEqual(['saved while the job is still remembered'])
    expect(loadJob(store, GENERATION_JOB_KEYS)).toBeNull()
  })
})
