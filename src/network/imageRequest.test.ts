import type { SerializedHttpResponse } from '@antseed/web-sdk'
import { describe, expect, it } from 'vitest'
import { SAMPLE_SELLERS, SAMPLE_SELLER_ONE } from './fixtures/generationSellers.ts'
import { imageOffers } from './generationOffers.ts'
import {
  ANSWER_CEILING_BYTES,
  IMAGE_SIZES,
  estimateAnswerBytes,
  fitsOneAnswer,
  imageBody,
  imageRequest,
  quoteImages,
  readImageAnswer,
  readImageFault,
  sizesFor,
  sniffImage,
  takesFormat,
  type ImageInput,
} from './imageRequest.ts'

const offers = imageOffers(SAMPLE_SELLERS)
const offer = (service: string) => offers.find((candidate) => candidate.service === service && candidate.peerId === SAMPLE_SELLER_ONE)!
const input: ImageInput = { prompt: '  a green ant carrying a seed  ', size: '1024x1024', format: 'jpeg' }

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46])
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const answer = (statusCode: number, body: unknown): SerializedHttpResponse => ({
  requestId: 'r',
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: new TextEncoder().encode(typeof body === 'string' ? body : JSON.stringify(body)),
})

describe('the image request', () => {
  it('sends only the fields the seller lists, and always one picture', () => {
    expect(imageBody(offer('z-image-turbo'), input)).toEqual({
      model: 'z-image-turbo',
      prompt: 'a green ant carrying a seed',
      size: '1024x1024',
      n: 1,
      response_format: 'b64_json',
    })
    expect(imageBody(offer('flux-2-pro'), { ...input, format: 'webp' })).toEqual({
      model: 'flux-2-pro',
      prompt: 'a green ant carrying a seed',
      size: '1024x1024',
      response_format: 'b64_json',
      output_format: 'webp',
      output_compression: 85,
    })
  })

  it('sends the model and the prompt alone to a seller that lists no fields', () => {
    expect(imageBody(offer('gpt-image-2'), input)).toEqual({ model: 'gpt-image-2', prompt: 'a green ant carrying a seed' })
  })

  it('leaves the size out when none is chosen', () => {
    expect(imageBody(offer('z-image-turbo'), { ...input, size: '' })).not.toHaveProperty('size')
  })

  it('posts JSON to the images path of the seller’s provider', () => {
    const request = imageRequest(offer('z-image-turbo'), input)
    expect(request).toMatchObject({ method: 'POST', path: '/v1/images/generations', provider: 'openai', headers: { 'content-type': 'application/json' } })
    expect(JSON.parse(request.body as string)).toEqual(imageBody(offer('z-image-turbo'), input))
  })
})

describe('the answer ceiling', () => {
  it('offers only sizes whose picture fits in one answer', () => {
    expect(sizesFor(offer('z-image-turbo')).map((size) => size.value)).toEqual(['1024x1024', '1280x720', '720x1280', '1152x896', '896x1152'])
    for (const size of IMAGE_SIZES) expect(fitsOneAnswer(size)).toBe(size.width * size.height <= 1024 * 1024)
  })

  it('estimates the measured 1024 px JPEG under the ceiling and anything larger, or a PNG, over it', () => {
    expect(estimateAnswerBytes(1024 * 1024, 'compact')).toBeLessThan(ANSWER_CEILING_BYTES)
    expect(estimateAnswerBytes(1536 * 1024, 'compact')).toBeGreaterThan(ANSWER_CEILING_BYTES)
    expect(estimateAnswerBytes(1024 * 1024, 'png')).toBeGreaterThan(ANSWER_CEILING_BYTES)
  })

  it('offers no size to a seller that takes none, and knows who takes a format', () => {
    expect(sizesFor(offer('gpt-image-2'))).toEqual([])
    expect(takesFormat(offer('flux-2-pro'))).toBe(true)
    expect(takesFormat(offer('z-image-turbo'))).toBe(false)
  })
})

describe('quoting pictures', () => {
  it('multiplies the price of one by the count', () => {
    expect(quoteImages(offer('flux-2-pro'), input, 1)).toEqual({ ok: true, usdc: 30_000n, each: 30_000n })
    expect(quoteImages(offer('flux-2-pro'), input, 4)).toEqual({ ok: true, usdc: 120_000n, each: 30_000n })
  })

  it('quotes a free model at zero', () => {
    expect(quoteImages(offer('z-image-turbo'), input, 2)).toEqual({ ok: true, usdc: 0n, each: 0n })
  })

  it('refuses an empty prompt, an overlong one, a bad count and an unlisted size', () => {
    expect(quoteImages(offer('flux-2-pro'), { ...input, prompt: '   ' }, 1)).toEqual({ ok: false, reason: 'Describe the picture first' })
    // What is sent is the trimmed prompt, so that is what is counted.
    expect(quoteImages(offer('flux-2-pro'), { ...input, prompt: `  ${'a'.repeat(4000)}  ` }, 1).ok).toBe(true)
    expect(quoteImages(offer('flux-2-pro'), { ...input, prompt: 'a'.repeat(4001) }, 1)).toEqual({ ok: false, reason: 'Keep the prompt under 4000 characters' })
    for (const count of [0, 5, 1.5]) expect(quoteImages(offer('flux-2-pro'), input, count)).toEqual({ ok: false, reason: 'Ask for 1 to 4 pictures' })
    expect(quoteImages(offer('flux-2-pro'), { ...input, size: '1536x1024' }, 1)).toEqual({ ok: false, reason: 'Choose one of the listed sizes' })
    expect(quoteImages(offer('gpt-image-2'), input, 1)).toEqual({ ok: false, reason: 'Choose one of the listed sizes' })
  })

  it('refuses a click above the limit', () => {
    const dear = { ...offer('flux-2-pro'), unitModel: { version: 1, components: [{ unit: 'output_images', priceUsd: 1.3 }] } } as ReturnType<typeof offer>
    expect(quoteImages(dear, input, 3)).toMatchObject({ ok: true, usdc: 3_900_000n })
    expect(quoteImages(dear, input, 4)).toEqual({ ok: false, reason: 'This is above the 5.00 USDC limit for one generation' })
  })
})

describe('reading the answer', () => {
  it('takes the picture from data[0].b64_json and names its type from its bytes', () => {
    const read = readImageAnswer(answer(200, { created: 1, data: [{ b64_json: base64(JPEG), media_type: 'image/png', revised_prompt: 'an ant' }] }))
    expect(read).toEqual({ kind: 'image', bytes: JPEG, mime: 'image/jpeg', revisedPrompt: 'an ant' })
  })

  it('takes Venice’s images[0] and a whole data URL', () => {
    expect(readImageAnswer(answer(200, { images: [base64(JPEG)] }))).toMatchObject({ kind: 'image', mime: 'image/jpeg', revisedPrompt: null })
    expect(readImageAnswer(answer(200, { data: [{ b64_json: `data:image/jpeg;base64,${base64(JPEG)}` }] }))).toMatchObject({ kind: 'image', bytes: JPEG })
  })

  it('hands back a link when that is all the seller sent, https only', () => {
    expect(readImageAnswer(answer(200, { data: [{ url: 'https://example.com/a.png' }] }))).toEqual({ kind: 'link', url: 'https://example.com/a.png' })
    expect(readImageAnswer(answer(200, { data: [{ url: 'http://example.com/a.png' }] }))).toEqual({ kind: 'empty', reason: 'The seller answered without a picture', carried: true })
  })

  it('calls an answer without a picture, or with bytes that are no picture, empty', () => {
    expect(readImageAnswer(answer(200, { data: [] }))).toEqual({ kind: 'empty', reason: 'The seller answered without a picture', carried: false })
    expect(readImageAnswer(answer(200, { data: [{ b64_json: base64(new Uint8Array([1, 2, 3, 4])) }] }))).toEqual({
      kind: 'empty',
      reason: 'The seller answered with something that is not a picture',
      carried: true,
    })
    expect(readImageAnswer(answer(200, { data: [{ b64_json: '%%%' }] })).kind).toBe('empty')
  })

  it('reads a 402 as needing funds, with the reserve the buyer names', () => {
    expect(readImageAnswer(answer(402, { error: 'payment_required', message: 'deposit too low', requiredReserve: '1000000' }))).toEqual({
      kind: 'needs-funds',
      requiredReserveUsdc: 1_000_000n,
      reason: 'payment_required: deposit too low',
    })
    expect(readImageAnswer(answer(402, 'no funds'))).toEqual({ kind: 'needs-funds', requiredReserveUsdc: null, reason: 'no funds' })
  })

  it('reads any other refusal with the seller’s own words', () => {
    expect(readImageAnswer(answer(400, { error: { code: 'invalid_size', message: 'size must be 1024x1024' } }))).toEqual({
      kind: 'refused',
      status: 400,
      reason: 'invalid_size: size must be 1024x1024',
    })
    expect(readImageAnswer(answer(200, { error: 'model_overloaded' }))).toEqual({ kind: 'refused', status: 200, reason: 'model_overloaded' })
    expect(readImageAnswer(answer(502, ''))).toEqual({ kind: 'refused', status: 502, reason: 'HTTP 502' })
  })
})

describe('reading a request that threw', () => {
  it('knows a refusal by the buyer’s own checks sent nothing', () => {
    const fault = Object.assign(new Error('Deposits too low'), { code: 'buyer-deposits-insufficient' })
    expect(readImageFault(fault)).toEqual({ kind: 'not-sent', reason: 'Deposits too low' })
  })

  it('explains a connection that closed while the picture was due', () => {
    const read = readImageFault(new Error('Connection to 1111 closed during request abcd'))
    expect(read.kind).toBe('dropped')
    expect(read.reason).toContain('256 KiB')
    expect(read.reason).toContain('may charge')
  })

  it('says that anything else may have been made', () => {
    expect(readImageFault(new Error('timed out'))).toEqual({
      kind: 'no-answer',
      reason: 'No answer came back (timed out). The seller may have made the picture and may charge for it.',
    })
  })
})

describe('sniffing', () => {
  it('knows JPEG, PNG, WebP and GIF, and nothing else', () => {
    expect(sniffImage(JPEG)).toBe('image/jpeg')
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png')
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp')
    expect(sniffImage(new TextEncoder().encode('GIF89a'))).toBe('image/gif')
    expect(sniffImage(new TextEncoder().encode('<html>'))).toBeNull()
  })
})

describe('reference pictures', () => {
  const plain = offer('z-image-turbo')
  const many = { ...plain, fields: [...plain.fields, 'image_urls'] }
  const one = { ...plain, fields: [...plain.fields, 'image_url'] }
  const A = 'data:image/jpeg;base64,AAAA'
  const B = 'data:image/png;base64,BBBB'

  it('reads where a seller takes them, and how many', async () => {
    const { referenceSlot } = await import('./imageRequest.ts')
    expect(referenceSlot(plain)).toBeNull()
    expect(referenceSlot(many)).toEqual({ field: 'image_urls', max: 4 })
    expect(referenceSlot(one)).toEqual({ field: 'image_url', max: 1 })
  })

  it('sends them only in the field the seller lists', () => {
    expect(imageBody(many, { ...input, references: [A, B] }).image_urls).toEqual([A, B])
    expect(imageBody(one, { ...input, references: [A] }).image_url).toBe(A)
    expect(JSON.stringify(imageBody(plain, { ...input, references: [A] }))).not.toContain('AAAA')
    expect(imageBody(many, input)).not.toHaveProperty('image_urls')
  })

  it('refuses, before anything is sent, a picture the model cannot take', () => {
    expect(quoteImages(plain, { ...input, references: [A] }, 1)).toEqual({ ok: false, reason: 'This model takes no reference picture. Remove it or choose another model' })
    expect(quoteImages(one, { ...input, references: [A, B] }, 1)).toEqual({ ok: false, reason: 'This model takes one reference picture. Remove the others' })
    expect(quoteImages(many, { ...input, references: [A, B] }, 1).ok).toBe(true)
  })
})
