import { describe, expect, it } from 'vitest'
import { sellerSummaryFromMetadata } from '@antseed/web-sdk'
import { SAMPLE_SELLERS } from '../network/fixtures/generationSellers'
import { SELLER_SNAPSHOT } from '../network/fixtures/sellerSnapshot'
import { checkPlan, readFailure, readOutcome, type CheckMedia } from './plan'

const MEDIA: CheckMedia = { picture: 'data:image/jpeg;base64,PIC', video: { dataUrl: 'data:video/mp4;base64,VID', seconds: 5 }, sound: { dataUrl: 'data:audio/wav;base64,SND', seconds: 3 } }
const SELLERS = [...SAMPLE_SELLERS, ...SELLER_SNAPSHOT.map(sellerSummaryFromMetadata)]
const answer = (statusCode: number, body: unknown) => ({ requestId: 'r', statusCode, headers: {}, body: new TextEncoder().encode(JSON.stringify(body)) })
const bodyOf = (request: { body?: Uint8Array | string }) => JSON.parse(typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body)) as Record<string, unknown>

describe('the seller check', () => {
  const plan = checkPlan(SELLERS, MEDIA)

  it('has a request for the Image page, the Video page and the editing room', () => {
    const pages = new Set(plan.map((check) => check.page.split(':')[0]))
    expect([...pages].sort()).toEqual(['image', 'studio', 'video'])
  })

  it('sends each model by its own id, to the seller that lists it', () => {
    for (const check of plan) {
      expect(bodyOf(check.request).model).toBe(check.service)
      expect(check.seller.peerId).toBe(check.peerId)
    }
  })

  it('gives a model that works on a video the real file and its length', () => {
    const edits = plan.filter((check) => check.page === 'studio')
    expect(edits.length).toBeGreaterThan(0)
    for (const check of edits) expect(JSON.stringify(bodyOf(check.request))).toContain(MEDIA.video.dataUrl)
  })

  it('reads a 402 as fit to pay for, with what the seller wants held', () => {
    expect(readOutcome(answer(402, { error: 'payment_required', requiredReserve: '390000' }))).toMatchObject({ verdict: 'wants-payment', status: 402, requiredReserveUsdc: '390000' })
  })

  it('reads any other refusal as the request being turned down, in the seller\'s words', () => {
    expect(readOutcome(answer(422, { error: { message: 'invalid_video_duration' } }))).toMatchObject({ verdict: 'refused', status: 422, reason: expect.stringContaining('invalid_video_duration') })
  })

  it('flags a seller that starts work unpaid', () => {
    expect(readOutcome(answer(200, { queue_id: 'job-1' })).verdict).toBe('took-it')
  })

  it('tells a refusal for lack of funds from a seller that never answered', () => {
    expect(readFailure(new Error('Insufficient deposit for this request')).verdict).toBe('wants-payment')
    expect(readFailure(new Error('Example Seller A did not answer in 45 s')).verdict).toBe('no-answer')
  })
})
