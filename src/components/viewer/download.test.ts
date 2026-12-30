import { describe, expect, it } from 'vitest'
import { downloadName } from './download'

const RELIGHT = { kind: 'relight', fullStart: 2, fullEnd: 7 } as const

describe('downloadName', () => {
  it('is the clip, the tool and the seconds, as an MP4', () => {
    expect(downloadName('street.mp4', RELIGHT)).toBe('street-relight-2s-to-7s.mp4')
    expect(downloadName('street.mp4', { kind: 'prompt', fullStart: 0, fullEnd: 10 })).toBe('street-edit-with-prompt-0s-to-10s.mp4')
    expect(downloadName('street.mp4', { kind: 'location', fullStart: 12, fullEnd: 15 })).toBe('street-change-location-12s-to-15s.mp4')
  })

  it('names the seconds that were paid for, which are the seconds in the file, not the trimmed ones', () => {
    const trimmed = { kind: 'relight', start: 4, end: 6, fullStart: 2, fullEnd: 7 } as const
    expect(downloadName('street.mp4', trimmed)).toBe('street-relight-2s-to-7s.mp4')
  })

  it('drops the clip\'s own extension, whatever it is, and only the last one', () => {
    expect(downloadName('Holiday.MOV', RELIGHT)).toBe('holiday-relight-2s-to-7s.mp4')
    expect(downloadName('cut.v2.webm', RELIGHT)).toBe('cut-v2-relight-2s-to-7s.mp4')
    expect(downloadName('no extension', RELIGHT)).toBe('no-extension-relight-2s-to-7s.mp4')
  })

  it('keeps nothing a file system would refuse', () => {
    expect(downloadName('My Trip: Day 1/2 (final)?.mp4', RELIGHT)).toBe('my-trip-day-1-2-final-relight-2s-to-7s.mp4')
    expect(downloadName('../../etc/passwd', RELIGHT)).toBe('etc-passwd-relight-2s-to-7s.mp4')
    expect(downloadName('Été à Zürich.mp4', RELIGHT)).toBe('ete-a-zurich-relight-2s-to-7s.mp4')
    expect(downloadName('street.mp4', RELIGHT)).toMatch(/^[a-z0-9-]+\.mp4$/)
  })

  it('still has a name when the clip\'s gives it nothing to go on', () => {
    expect(downloadName('', RELIGHT)).toBe('video-relight-2s-to-7s.mp4')
    expect(downloadName('???.mp4', RELIGHT)).toBe('video-relight-2s-to-7s.mp4')
    expect(downloadName('日本語.mp4', RELIGHT)).toBe('video-relight-2s-to-7s.mp4')
  })

  it('keeps a very long name to a sensible length without ending on a hyphen', () => {
    const name = downloadName(`${'a very long name '.repeat(12)}.mp4`, RELIGHT)
    expect(name.length).toBeLessThanOrEqual(48 + '-relight-2s-to-7s.mp4'.length)
    expect(name).not.toContain('--')
    expect(name).toMatch(/[a-z0-9]-relight-2s-to-7s\.mp4$/)
  })

  it('writes a part second without a dot that could be read as an extension', () => {
    expect(downloadName('street.mp4', { kind: 'relight', fullStart: 2.5, fullEnd: 7 })).toBe('street-relight-2-5s-to-7s.mp4')
  })
})
