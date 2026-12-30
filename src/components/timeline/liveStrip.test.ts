import { describe, expect, it } from 'vitest'
import { liveLayer } from '../../live/testLayer'
import type { EditLayer, LivePhase } from '../../studio/types'
import { liveDescription, liveStatusText, stripState } from './liveStrip'

/** The same layer as a sample edit: nothing real behind it. */
function sampleLayer(): EditLayer {
  const layer = liveLayer('a')
  delete layer.live
  return layer
}

describe('stripState', () => {
  it('is a sample for an edit nobody paid for', () => {
    const sample = sampleLayer()
    expect(stripState(sample)).toBe('sample')
  })

  it('is working while the job moves', () => {
    for (const phase of ['preparing', 'uploading', 'queued', 'processing', 'downloading'] as LivePhase[]) {
      expect(stripState(liveLayer('a', { phase }))).toBe('working')
    }
  })

  it('is waiting when the job has stopped for the user', () => {
    for (const phase of ['kept', 'price-check', 'no-answer'] as LivePhase[]) {
      expect(stripState(liveLayer('a', { phase }))).toBe('waiting')
    }
  })

  it('is failed or delivered at the end', () => {
    expect(stripState(liveLayer('a', { phase: 'failed' }))).toBe('failed')
    expect(stripState(liveLayer('a', { phase: 'delivered' }))).toBe('delivered')
  })
})

describe('liveStatusText', () => {
  it('names each phase in words', () => {
    const words: Record<LivePhase, string> = {
      preparing: 'Preparing',
      uploading: 'Sending',
      queued: 'Queued',
      processing: 'Making the video',
      downloading: 'Downloading',
      delivered: 'Ready',
      failed: 'Failed',
      kept: 'Paused',
      'price-check': 'Price changed',
      'no-answer': 'No answer',
    }
    for (const [phase, text] of Object.entries(words)) {
      expect(liveStatusText(liveLayer('a', { phase: phase as LivePhase, bytes: 0 }))).toBe(text)
    }
  })

  it('never prints a percentage, whatever the progress number says', () => {
    for (const phase of ['preparing', 'uploading', 'queued', 'processing', 'downloading'] as LivePhase[]) {
      expect(liveStatusText(liveLayer('a', { phase }, { progress: 0.42 }))).not.toMatch(/%|42/)
    }
  })

  it('says how much has arrived while downloading', () => {
    expect(liveStatusText(liveLayer('a', { phase: 'downloading', bytes: 1_300_000 }))).toBe('Downloading 1.3 MB')
    expect(liveStatusText(liveLayer('a', { phase: 'downloading', bytes: 0 }))).toBe('Downloading')
    // The size belongs to the download only.
    expect(liveStatusText(liveLayer('a', { phase: 'processing', bytes: 1_300_000 }))).toBe('Making the video')
  })
})

describe('liveDescription', () => {
  it('is the phase while the job moves', () => {
    expect(liveDescription(liveLayer('a', { phase: 'queued' }))).toBe('Queued')
  })

  it('adds the reason to a job that waits or has failed', () => {
    const failure = { reason: 'The seller stopped answering.', charged: 'no' as const }
    expect(liveDescription(liveLayer('a', { phase: 'kept', failure }))).toBe('Paused. The seller stopped answering.')
    expect(liveDescription(liveLayer('a', { phase: 'failed', failure }))).toBe('Failed. The seller stopped answering.')
    expect(liveDescription(liveLayer('a', { phase: 'price-check', failure: null }))).toBe('Price changed')
  })

  it('has nothing to add to a delivered edit, unless it is hidden', () => {
    expect(liveDescription(liveLayer('a'))).toBeUndefined()
    expect(liveDescription(liveLayer('a', {}, { enabled: false }))).toBe('Hidden, left out of the result')
  })

  it('leaves sample edits to their own wording', () => {
    const sample = sampleLayer()
    expect(liveDescription(sample)).toBeUndefined()
  })
})
