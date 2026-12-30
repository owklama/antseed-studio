import { describe, expect, it } from 'vitest'
import type { SerializedHttpResponse } from '@antseed/web-sdk'
import { createBody, createRequest, looksLikeMp4, readCreateAnswer, readRetrieveAnswer, retrieveRequest, sellerReason, type EditTarget } from './videoRequest.ts'

const VENICE: EditTarget = { provider: 'venice-video', service: 'example-video-to-video', protocol: 'venice-video' }
const FAL: EditTarget = { provider: 'fal', service: 'example/v1/edit-video', protocol: 'fal-video' }
const INPUT = { prompt: '  pencil sketch \n', seconds: 5, resolution: '480p', videoDataUrl: 'data:video/mp4;base64,AAAA' }

function json(statusCode: number, body: unknown, headers: Record<string, string> = {}): SerializedHttpResponse {
  return { requestId: 'r', statusCode, headers: { 'content-type': 'application/json', ...headers }, body: new TextEncoder().encode(JSON.stringify(body)) }
}

const NOTHING = { bytes: 0, head: new Uint8Array(0) }
const MP4_HEAD = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])

function stream(headers: Record<string, string>, statusCode = 200): SerializedHttpResponse {
  return { requestId: 'r', statusCode, headers: { 'content-type': 'video/mp4', ...headers }, body: new Uint8Array(0) }
}

describe('the create request', () => {
  it('speaks Venice’s queue API to a venice-video seller: "5s", the service as model, the source inline', () => {
    const request = createRequest(VENICE, INPUT)
    expect(request).toMatchObject({ method: 'POST', path: '/api/v1/video/queue', provider: 'venice-video', headers: { 'content-type': 'application/json' } })
    expect(JSON.parse(request.body as string)).toEqual({
      model: 'example-video-to-video',
      video_url: 'data:video/mp4;base64,AAAA',
      duration: '5s',
      prompt: 'pencil sketch',
      resolution: '480p',
    })
  })

  it('speaks fal’s to a fal-video seller: a plain number, on the fixed fal path, under the seller’s provider name', () => {
    const request = createRequest(FAL, INPUT)
    expect(request).toMatchObject({ path: '/fal/v1/video/queue', provider: 'fal' })
    expect(JSON.parse(request.body as string)).toMatchObject({ model: 'example/v1/edit-video', duration: 5 })
  })

  it('leaves out a prompt or resolution that is empty, instead of sending blanks', () => {
    const body = JSON.parse(createRequest(VENICE, { ...INPUT, prompt: '  ', resolution: '' }).body as string)
    expect(Object.keys(body).sort()).toEqual(['duration', 'model', 'video_url'])
  })

  it('sends an upscaler its factor as the number upscale_factor, never as a resolution, and still the source length', () => {
    const body = createBody({ ...VENICE, service: 'example-video-upscale' }, { ...INPUT, prompt: '', resolution: '2x' })
    expect(body).toEqual({ model: 'example-video-upscale', video_url: INPUT.videoDataUrl, duration: '5s', upscale_factor: 2 })
    expect(createBody(VENICE, { ...INPUT, resolution: '4X' })).toMatchObject({ upscale_factor: 4 })
    expect(createBody(FAL, { ...INPUT, resolution: '2x' })).toMatchObject({ duration: 5, upscale_factor: 2 })
    for (const resolution of ['720p', '4k', '2K', 'true_1080p', '1080P']) {
      const sent = createBody(VENICE, { ...INPUT, resolution })
      expect(sent.resolution, resolution).toBe(resolution)
      expect(sent, resolution).not.toHaveProperty('upscale_factor')
    }
  })

  it('says whether the result has sound only when told to: many models fail a job that sets it', () => {
    expect(JSON.parse(createRequest(VENICE, INPUT).body as string)).not.toHaveProperty('audio')
    expect(JSON.parse(createRequest(VENICE, { ...INPUT, audio: true }).body as string).audio).toBe(true)
    expect(JSON.parse(createRequest(VENICE, { ...INPUT, audio: false }).body as string).audio).toBe(false)
  })

  it('sends the source as a reference video, and the photo in the field the model names', () => {
    const model: EditTarget = { ...VENICE, service: 'example-reference-to-video', sourceAs: 'reference', referenceImageField: 'reference_image_urls' }
    const photo = 'data:image/jpeg;base64,BBBB'
    const body = JSON.parse(createRequest(model, { ...INPUT, referenceImage: photo }).body as string)
    expect(body).toEqual({ model: 'example-reference-to-video', reference_video_urls: [INPUT.videoDataUrl], reference_image_urls: [photo], duration: '5s', prompt: 'pencil sketch', resolution: '480p' })
    // A field named for one picture takes it plain, and a model that changes the source keeps `video_url`.
    const recast: EditTarget = { ...FAL, referenceImageField: 'reference_image_url' }
    expect(JSON.parse(createRequest(recast, { ...INPUT, referenceImage: photo }).body as string)).toMatchObject({ video_url: INPUT.videoDataUrl, reference_image_url: photo })
    // No picture is sent unless one is given, and none to a model with nowhere to put it.
    expect(JSON.parse(createRequest(model, INPUT).body as string)).not.toHaveProperty('reference_image_urls')
    expect(() => createRequest(VENICE, { ...INPUT, referenceImage: photo })).toThrow('This model takes no reference picture')
  })

  it('refuses a length that is not whole seconds', () => {
    expect(() => createRequest(VENICE, { ...INPUT, seconds: 5.2 })).toThrow(/whole seconds/)
    expect(() => createRequest(FAL, { ...INPUT, seconds: 0 })).toThrow(/whole seconds/)
  })
})

describe('the retrieve request', () => {
  it('names the job in the body and the service in a header, and asks for the video as a stream', () => {
    const request = retrieveRequest(VENICE, 'job_123')
    expect(request).toMatchObject({ method: 'POST', path: '/api/v1/video/retrieve', provider: 'venice-video' })
    expect(request.headers).toMatchObject({
      'x-antseed-service': 'example-video-to-video',
      'x-antseed-video-download': 'video-stream-v1',
      'x-antseed-download-window': '16',
    })
    expect(Number(request.headers!['x-antseed-video-max-bytes'])).toBeGreaterThan(0)
    expect(JSON.parse(request.body as string)).toEqual({ model: 'example-video-to-video', queue_id: 'job_123' })
  })

  it('uses request_id on the fal path', () => {
    const request = retrieveRequest(FAL, 'abc-123')
    expect(request.path).toBe('/fal/v1/video/retrieve')
    expect(JSON.parse(request.body as string)).toEqual({ model: 'example/v1/edit-video', request_id: 'abc-123' })
  })

  it('stays small: sellers refuse a download request over 4 KiB', () => {
    expect((retrieveRequest(FAL, 'a'.repeat(128)).body as string).length).toBeLessThan(4096)
  })
})

describe('reading the create answer', () => {
  it('takes the job id and the price the buyer accepted', () => {
    const answer = readCreateAnswer('venice-video', json(200, { queue_id: 'job_123' }, { 'x-antseed-video-price-usdc': '162500' }))
    expect(answer).toEqual({ kind: 'accepted', jobId: 'job_123', priceUsdc: 162_500n })
  })

  it('reads fal’s request_id, and a missing price as unknown', () => {
    expect(readCreateAnswer('fal-video', json(200, { request_id: 'abc-123' }))).toEqual({ kind: 'accepted', jobId: 'abc-123', priceUsdc: null })
    // A header value may arrive with a space before it: the price must still be read, or a price above the button goes unasked.
    expect(readCreateAnswer('fal-video', json(200, { request_id: 'abc-123' }, { 'x-antseed-video-price-usdc': ' 900000' }))).toEqual({ kind: 'accepted', jobId: 'abc-123', priceUsdc: 900000n })
  })

  it('does not take a 200 without a usable job id for a job', () => {
    expect(readCreateAnswer('venice-video', json(200, { request_id: 'abc-123' })).kind).toBe('refused')
    expect(readCreateAnswer('fal-video', json(200, { request_id: 'has spaces' })).kind).toBe('refused')
    expect(readCreateAnswer('venice-video', json(200, { queue_id: 'job_123', error: 'rejected' })).kind).toBe('refused')
  })

  it('reads an unfunded buyer’s 402 with the reserve the seller asks for', () => {
    const answer = readCreateAnswer('venice-video', json(402, { error: 'payment_required', code: 'insufficient_deposits', requiredReserve: '1000000', message: 'You are out of credits.' }))
    expect(answer).toEqual({ kind: 'needs-funds', requiredReserveUsdc: 1_000_000n, reason: 'payment_required: You are out of credits.' })
  })

  it('passes on the seller’s reason for a refusal', () => {
    const answer = readCreateAnswer('venice-video', json(422, { error: { code: 'invalid_video_duration', message: 'duration must be 5' } }))
    expect(answer).toEqual({ kind: 'refused', status: 422, reason: 'invalid_video_duration: duration must be 5' })
  })
})

describe('the seller’s reason', () => {
  it('prefers the seller’s own message inside a wrapped error', () => {
    expect(sellerReason(json(400, { error: { type: 'invalid_request', message: 'wrapped', peer_message: 'aspect_ratio: not supported' } }).body)).toBe('invalid_request: aspect_ratio: not supported')
  })

  it('falls back to plain text', () => {
    expect(sellerReason(new TextEncoder().encode('Pinned peer is not reachable'))).toBe('Pinned peer is not reachable')
  })
})

describe('reading a retrieve answer', () => {
  it('is delivered only for a complete MP4 stream the buyer recorded', () => {
    expect(readRetrieveAnswer(stream({ 'x-antseed-video-delivered': '1' }), { bytes: 900_000, head: MP4_HEAD })).toEqual({ kind: 'delivered' })
  })

  it('keeps the job when the file is good but its delivery could not be saved', () => {
    expect(readRetrieveAnswer(stream({ 'x-antseed-video-delivered': 'unrecorded' }), { bytes: 900_000, head: MP4_HEAD })).toEqual({ kind: 'unrecorded' })
  })

  it('does not accept a stream the buyer did not mark as delivered', () => {
    expect(readRetrieveAnswer(stream({}), { bytes: 900_000, head: MP4_HEAD }).kind).toBe('not-accepted')
  })

  it('does not accept bytes that are not an MP4, whatever the headers say', () => {
    const html = new TextEncoder().encode('<!doctype html><html>')
    expect(looksLikeMp4(html)).toBe(false)
    expect(readRetrieveAnswer(stream({ 'x-antseed-video-delivered': '1' }), { bytes: 500, head: html.subarray(0, 12) }).kind).toBe('not-accepted')
  })

  it.each(['PROCESSING', 'processing', 'IN_QUEUE', 'IN_PROGRESS', 'QUEUED', 'PENDING', 'RUNNING'])('keeps waiting on %s', (status) => {
    expect(readRetrieveAnswer(json(200, { status }), NOTHING)).toEqual({ kind: 'processing', sellerStatus: status })
  })

  it.each(['FAILED', 'failed', 'ERROR', 'CANCELLED', 'CANCELED'])('ends the job on %s', (status) => {
    expect(readRetrieveAnswer(json(200, { status, error: { message: 'No person detected' } }), NOTHING)).toEqual({ kind: 'failed', reason: 'No person detected' })
  })

  it('treats "completed" in JSON as not delivered: a finished video arrives as the stream', () => {
    expect(readRetrieveAnswer(json(200, { status: 'COMPLETED' }), NOTHING)).toMatchObject({ kind: 'failed', reason: expect.stringMatching(/^video_not_delivered/) })
  })

  it('polls again when the seller cannot read the job or answers with a server error', () => {
    expect(readRetrieveAnswer(json(200, { hello: 'world' }), NOTHING).kind).toBe('unknown')
    expect(readRetrieveAnswer(json(502, { error: { code: 'video_status_unavailable' } }), NOTHING).kind).toBe('unknown')
    expect(readRetrieveAnswer(json(503, {}), NOTHING).kind).toBe('unknown')
  })

  it('waits as long as a busy seller asks', () => {
    expect(readRetrieveAnswer(json(429, { error: { code: 'video_download_busy' } }, { 'retry-after': '7' }), NOTHING)).toEqual({ kind: 'busy', retryAfterSeconds: 7 })
    expect(readRetrieveAnswer(json(429, {}, { 'retry-after': 'soon' }), NOTHING)).toEqual({ kind: 'busy', retryAfterSeconds: null })
  })

  it('knows the job is gone when the seller no longer has it', () => {
    expect(readRetrieveAnswer(json(404, { error: { code: 'video_route_not_found' } }), NOTHING)).toMatchObject({ kind: 'gone', status: 404 })
    expect(readRetrieveAnswer(json(410, {}), NOTHING)).toMatchObject({ kind: 'gone', status: 410 })
  })

  it('tells a video too large for the seller (the job ends) from one too large only for this page (the job is kept)', () => {
    const sellerLimit = json(413, { error: { code: 'video_too_large', bytes: 900, max_bytes: 500, seller_max_bytes: 500 } })
    const pageLimit = json(413, { error: { code: 'video_too_large', bytes: 900, max_bytes: 500, seller_max_bytes: 5000 } })
    expect(readRetrieveAnswer(sellerLimit, NOTHING).kind).toBe('failed')
    expect(readRetrieveAnswer(pageLimit, NOTHING).kind).toBe('too-large')
  })

  it('stops on any other refusal, with the seller’s reason', () => {
    expect(readRetrieveAnswer(json(400, { error: { code: 'unsupported_video_request', message: 'Unsupported video service or queue_id' } }), NOTHING)).toEqual({
      kind: 'stopped',
      status: 400,
      reason: 'unsupported_video_request: Unsupported video service or queue_id',
    })
  })
})
