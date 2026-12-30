import { describe, expect, it } from 'vitest'
import { MAX_SOURCE_BYTES, isMp4, sourceProblem, toDataUrl, wholeSeconds } from './source.ts'

function mp4(size = 64): Uint8Array {
  const bytes = new Uint8Array(size)
  bytes.set([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
  return bytes
}

describe('the length an edit is paid by', () => {
  it('is the source length in whole seconds, rounded down', () => {
    expect(wholeSeconds(5.208)).toBe(5)
    expect(wholeSeconds(5.999)).toBe(5)
    expect(wholeSeconds(10)).toBe(10)
    expect(wholeSeconds(1)).toBe(1)
  })

  it('is nothing for a clip under one second or an unreadable length', () => {
    expect(wholeSeconds(0.96)).toBeNull()
    expect(wholeSeconds(0)).toBeNull()
    expect(wholeSeconds(Number.NaN)).toBeNull()
    expect(wholeSeconds(Number.POSITIVE_INFINITY)).toBeNull()
  })
})

describe('checking a source file', () => {
  it('accepts an MP4 of a second or more', () => {
    expect(sourceProblem({ bytes: mp4(), lengthSeconds: 5.2 })).toBeNull()
  })

  it('refuses a file that is not an MP4, whatever its name says', () => {
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(isMp4(webm)).toBe(false)
    expect(sourceProblem({ bytes: webm, lengthSeconds: 5 })).toMatch(/MP4/)
    expect(sourceProblem({ bytes: new Uint8Array(4), lengthSeconds: 5 })).toMatch(/MP4/)
  })

  it('refuses a clip shorter than one second', () => {
    expect(sourceProblem({ bytes: mp4(), lengthSeconds: 0.5 })).toMatch(/one second/)
  })

  it('refuses a file too large to fit in one request', () => {
    expect(sourceProblem({ bytes: mp4(MAX_SOURCE_BYTES), lengthSeconds: 5 })).toBeNull()
    expect(sourceProblem({ bytes: mp4(MAX_SOURCE_BYTES + 1), lengthSeconds: 5 })).toMatch(/under 24 MB/)
  })
})

describe('sending the source inline', () => {
  it('builds an MP4 data URL that decodes back to the same bytes', () => {
    const bytes = new Uint8Array(100_000).map((_, index) => (index * 31) % 256)
    const url = toDataUrl(bytes)
    expect(url.startsWith('data:video/mp4;base64,')).toBe(true)
    expect(new Uint8Array(Buffer.from(url.slice(22), 'base64'))).toEqual(bytes)
  })
})
