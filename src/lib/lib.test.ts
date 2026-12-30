import { describe, expect, it } from 'vitest'
import { reasonOf } from './errors.ts'
import { formatBytes, megabytes, minutesSeconds } from './format.ts'
import { newId } from './id.ts'

describe('shared helpers', () => {
  it('reads the reason out of whatever was thrown', () => {
    expect(reasonOf(new Error('ICE failed'))).toBe('ICE failed')
    expect(reasonOf('plain words')).toBe('plain words')
    expect(reasonOf(404)).toBe('404')
  })

  it('makes ids that carry their prefix and do not repeat', () => {
    const ids = new Set(Array.from({ length: 200 }, () => newId('asset')))
    expect(ids.size).toBe(200)
    for (const id of ids) expect(id).toMatch(/^asset_[0-9a-z]{20}$/)
  })

  it('writes sizes and times one way', () => {
    expect(formatBytes(3_150_000)).toBe('3.15 MB')
    expect(megabytes(1_240_000)).toBe('1.2 MB')
    expect(megabytes(12_960_000)).toBe('13.0 MB')
    expect(minutesSeconds(7.4)).toBe('0:07')
    expect(minutesSeconds(760)).toBe('12:40')
    expect(minutesSeconds(-5)).toBe('0:00')
  })
})
