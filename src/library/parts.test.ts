import { describe, expect, it } from 'vitest'
import { posterMoment, posterSize } from './describe.ts'
import { countLabel, formatBytes, formatDimensions, formatExactPrice, formatLength, formatPrice, originLabel } from './format.ts'
import { useHandoff } from './handoff.ts'
import { contentHash, FULL_HASH_LIMIT } from './hash.ts'
import { downloadName, kindOf } from './kinds.ts'
import { countByOrigin } from './query.ts'
import { filesKept, fits, freeSpace, keepFiles, readSpace, SPACE_MARGIN, usedShare } from './space.ts'
import type { Asset } from './types.ts'

describe('sizes', () => {
  it('reads as a file manager shows them', () => {
    expect(formatBytes(0)).toBe('0 KB')
    expect(formatBytes(512)).toBe('1 KB')
    expect(formatBytes(293_017)).toBe('293 KB')
    expect(formatBytes(3_150_000)).toBe('3.15 MB')
    expect(formatBytes(31_500_000)).toBe('31.5 MB')
    expect(formatBytes(315_000_000)).toBe('315 MB')
    expect(formatBytes(1_200_000_000)).toBe('1.2 GB')
    expect(formatBytes(48_000_000_000)).toBe('48 GB')
    expect(formatBytes(1_000_000)).toBe('1 MB')
    expect(formatBytes(100_000)).toBe('100 KB')
    expect(formatBytes(Number.NaN)).toBe('0 KB')
  })

  it('gives pixel sizes, or nothing when unknown', () => {
    expect(formatDimensions(1920, 1080)).toBe('1920 × 1080')
    expect(formatDimensions(0, 0)).toBeNull()
  })
})

describe('lengths', () => {
  it('reads as a clock', () => {
    expect(formatLength(5.2)).toBe('0:05')
    expect(formatLength(75)).toBe('1:15')
    expect(formatLength(3723)).toBe('1:02:03')
    expect(formatLength(-1)).toBe('0:00')
  })
})

describe('prices', () => {
  it('rounds a tile price up to the cent, so it is never below the charge', () => {
    expect(formatPrice('159250')).toBe('$0.16')
    expect(formatPrice('1000000')).toBe('$1.00')
    expect(formatPrice('1')).toBe('$0.01')
    expect(formatPrice('12340000')).toBe('$12.34')
  })

  it('gives the exact amount for the detail panel', () => {
    expect(formatExactPrice('159250')).toBe('0.15925 USDC')
    expect(formatExactPrice('1000000')).toBe('1.0 USDC')
    expect(formatExactPrice('2500000')).toBe('2.5 USDC')
  })

  it('says Free for zero and nothing for no price or a malformed one', () => {
    expect(formatPrice('0')).toBe('Free')
    expect(formatExactPrice('0')).toBe('Free')
    expect(formatPrice(null)).toBeNull()
    expect(formatPrice('0.16')).toBeNull()
    expect(formatExactPrice('abc')).toBeNull()
  })
})

describe('labels', () => {
  it('names origins and counts', () => {
    expect(originLabel('generated')).toBe('Generated')
    expect(originLabel('edited')).toBe('Edited')
    expect(originLabel('uploaded')).toBe('Uploaded')
    expect(countLabel(1)).toBe('1 file')
    expect(countLabel(0)).toBe('0 files')
    expect(countLabel(3, 'video')).toBe('3 videos')
  })

  it('counts files by origin', () => {
    const of = (origin: Asset['origin']) => ({ origin }) as Asset
    expect(countByOrigin([of('uploaded'), of('generated'), of('generated')])).toEqual({ all: 3, uploaded: 1, generated: 2, edited: 0 })
  })
})

describe('room', () => {
  const space = { used: 9_000_000, quota: 10_000_000 }

  it('knows what is free and how full the browser is', () => {
    expect(freeSpace(space)).toBe(1_000_000)
    expect(freeSpace({ used: 12, quota: 10 })).toBe(0)
    expect(usedShare(space)).toBe(0.9)
    expect(usedShare({ used: 12, quota: 10 })).toBe(1)
  })

  it('keeps a margin on top of the file itself', () => {
    const roomy = { used: 0, quota: 10_000_000 }
    expect(fits(10_000_000 - SPACE_MARGIN, roomy)).toBe(true)
    expect(fits(10_000_000 - SPACE_MARGIN + 1, roomy)).toBe(false)
    expect(fits(1, space)).toBe(false)
    expect(fits(10_000_000_000, null)).toBe(true)
  })

  it('reads the browser estimate, and survives a browser without one', async () => {
    expect(await readSpace({ estimate: async () => ({ usage: 5, quota: 50 }) })).toEqual({ used: 5, quota: 50 })
    expect(await readSpace({ estimate: async () => ({}) })).toBeNull()
    expect(await readSpace({ estimate: async () => Promise.reject(new Error('no')) })).toBeNull()
    expect(await readSpace(undefined)).toBeNull()
  })

  it('reports the answer to "keep my files"', async () => {
    expect(await keepFiles({ persist: async () => true })).toBe(true)
    expect(await keepFiles({ persist: async () => false })).toBe(false)
    expect(await keepFiles({ persist: async () => Promise.reject(new Error('no')) })).toBe(false)
    expect(await keepFiles({})).toBeNull()
    expect(await filesKept({ persisted: async () => true })).toBe(true)
    expect(await filesKept(undefined)).toBeNull()
  })
})

describe('telling files apart', () => {
  it('names the same bytes the same and different bytes differently', async () => {
    const a = await contentHash(new Blob(['the same bytes']))
    expect(a).toBe(await contentHash(new Blob(['the same bytes'], { type: 'image/png' })))
    expect(a).not.toBe(await contentHash(new Blob(['the same bytez'])))
    expect(a.startsWith('full:14:')).toBe(true)
  })

  it('samples a file too large to hash whole', async () => {
    const seen: number[] = []
    const subtle = { digest: async (_: string, data: BufferSource) => (seen.push((data as ArrayBuffer).byteLength), new ArrayBuffer(32)) } as unknown as SubtleCrypto
    const megabyte = new Uint8Array(1024 * 1024)
    const large = new Blob(Array.from({ length: FULL_HASH_LIMIT / megabyte.length + 2 }, () => megabyte))
    expect(await contentHash(large, subtle)).toMatch(new RegExp(`^sampled:${large.size}:`))
    expect(seen).toEqual([3 * 1024 * 1024])
  })
})

describe('what kind of file', () => {
  it('goes by type, then by name', () => {
    expect(kindOf({ type: 'image/png', name: 'a' })).toBe('image')
    expect(kindOf({ type: 'video/quicktime', name: 'a.mov' })).toBe('video')
    expect(kindOf({ type: '', name: 'clip.MP4' })).toBe('video')
    expect(kindOf({ type: '', name: 'photo.jpeg' })).toBe('image')
    expect(kindOf({ type: 'image/svg+xml', name: 'logo.svg' })).toBeNull()
    expect(kindOf({ type: 'application/pdf', name: 'doc.mp4' })).toBeNull()
    expect(kindOf({ type: '', name: 'notes' })).toBeNull()
  })

  it('downloads under the file name, with the right ending when it has none', () => {
    expect(downloadName({ name: 'street.mp4', mime: 'video/mp4' })).toBe('street.mp4')
    expect(downloadName({ name: 'made picture', mime: 'image/jpeg' })).toBe('made picture.jpg')
    expect(downloadName({ name: 'a/b:c?', mime: 'video/webm' })).toBe('a b c.webm')
    expect(downloadName({ name: '///', mime: 'image/png' })).toBe('file.png')
    expect(downloadName({ name: 'odd', mime: 'application/x-unknown' })).toBe('odd')
    expect(downloadName({ name: 'photo.JPEG', mime: 'image/jpeg' })).toBe('photo.JPEG')
  })

  it('does not take the end of a prompt for a file ending', () => {
    expect(downloadName({ name: 'a poster for node.js', mime: 'image/jpeg' })).toBe('a poster for node.js.jpg')
    expect(downloadName({ name: 'A video ant.mov', mime: 'video/mp4' })).toBe('A video ant.mov.mp4')
  })
})

describe('posters', () => {
  it('scales down to fit and never up', () => {
    expect(posterSize(1920, 1080)).toEqual({ width: 480, height: 270 })
    expect(posterSize(1080, 1920)).toEqual({ width: 270, height: 480 })
    expect(posterSize(200, 100)).toEqual({ width: 200, height: 100 })
    expect(posterSize(0, 0)).toEqual({ width: 0, height: 0 })
  })

  it('takes the frame just in, never past the end', () => {
    expect(posterMoment(10)).toBe(0.5)
    expect(posterMoment(1)).toBe(0.25)
    expect(posterMoment(Number.NaN)).toBe(0)
  })
})

describe('handing a file to another page', () => {
  it('is taken once, and only by the page it is meant for', () => {
    useHandoff.getState().give({ to: 'video-first-frame', assetId: 'asset_1' })
    expect(useHandoff.getState().take('image-source')).toBeNull()
    expect(useHandoff.getState().take('video-first-frame')).toEqual({ to: 'video-first-frame', assetId: 'asset_1' })
    expect(useHandoff.getState().take('video-first-frame')).toBeNull()
  })
})
