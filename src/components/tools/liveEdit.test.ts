import { describe, expect, it, vi } from 'vitest'
import { liveLayer } from '../../live/testLayer.ts'
import { getTool } from '../../studio/catalog'
import type { LivePhase } from '../../studio/types'
import {
  CLEAR_REQUEST,
  FORGET_JOB,
  forgetCopy,
  resumeLine,
  bytesLabel,
  chargedLine,
  elapsedLabel,
  isRunning,
  jobOf,
  liveActs,
  phaseLine,
  priceCheck,
  priceTerm,
  presetName,
  removeCopy,
  resultFileName,
  runAct,
  sampleStatus,
  type JobActions,
  type LiveAct,
} from './liveEdit'
import { liveJob } from './testLive'

const PHASES: LivePhase[] = ['preparing', 'uploading', 'queued', 'processing', 'downloading', 'delivered', 'failed', 'kept', 'price-check', 'no-answer']

describe('liveActs', () => {
  it('offers each phase its own actions while the job is this edit’s', () => {
    const acts = Object.fromEntries(PHASES.map((phase) => [phase, liveActs(phase, 'edit_1', liveJob('edit_1', { phase }))]))
    expect(acts).toEqual({
      preparing: [],
      uploading: [],
      queued: ['stop'],
      processing: ['stop'],
      downloading: ['stop'],
      delivered: [],
      failed: [],
      kept: ['resume', 'forget'],
      'price-check': ['accept', 'decline'],
      'no-answer': ['clear'],
    })
  })

  it('offers nothing when there is no job, or the job is another edit’s', () => {
    for (const phase of PHASES) {
      expect(liveActs(phase, 'edit_1', null), phase).toEqual([])
      expect(liveActs(phase, 'edit_1', liveJob('edit_2', { phase })), phase).toEqual([])
    }
  })

  it('lets an unanswered strip clear a request that lost track of its strip in a reload', () => {
    expect(liveActs('no-answer', 'edit_1', liveJob(null, { phase: 'no-answer' }))).toEqual(['clear'])
    // Only that: a strip in any other phase is not the one the request was for.
    expect(liveActs('kept', 'edit_1', liveJob(null, { phase: 'no-answer' }))).toEqual([])
  })

  it('goes by the job’s phase, which is the truth while it runs', () => {
    expect(liveActs('processing', 'edit_1', liveJob('edit_1', { phase: 'kept' }))).toEqual(['resume', 'forget'])
  })
})

describe('runAct', () => {
  const spies = () => ({
    stopWaiting: vi.fn<JobActions['stopWaiting']>(),
    resume: vi.fn<JobActions['resume']>(async () => {}),
    forgetJob: vi.fn<JobActions['forgetJob']>(),
    acceptPrice: vi.fn<JobActions['acceptPrice']>(async () => {}),
    declinePrice: vi.fn<JobActions['declinePrice']>(),
    clearUnanswered: vi.fn<JobActions['clearUnanswered']>(),
  })

  it('calls exactly the one store action each act stands for', () => {
    const calls: [LiveAct, keyof JobActions][] = [
      ['stop', 'stopWaiting'],
      ['resume', 'resume'],
      ['forget', 'forgetJob'],
      ['accept', 'acceptPrice'],
      ['decline', 'declinePrice'],
      ['clear', 'clearUnanswered'],
    ]
    for (const [act, action] of calls) {
      const live = spies()
      runAct(act, live)
      for (const name of Object.keys(live) as (keyof JobActions)[]) {
        expect(live[name], `${act} -> ${name}`).toHaveBeenCalledTimes(name === action ? 1 : 0)
      }
    }
  })
})

describe('jobOf', () => {
  it('is the job only when it fills this strip', () => {
    const job = liveJob('edit_1')
    expect(jobOf(job, 'edit_1')).toBe(job)
    expect(jobOf(job, 'edit_2')).toBeNull()
    expect(jobOf(null, 'edit_1')).toBeNull()
  })
})

describe('phaseLine', () => {
  it('has a plain sentence for every phase', () => {
    for (const phase of PHASES) {
      const line = phaseLine(phase, null)
      expect(line.length, phase).toBeGreaterThan(10)
      expect(line.endsWith('.'), phase).toBe(true)
    }
  })

  it('gives the cut’s true progress, and how much has been downloaded', () => {
    expect(phaseLine('preparing', { prepared: 0.42, bytes: 0 })).toBe('Cutting the selected seconds out of your video, in this browser: 42%.')
    expect(phaseLine('downloading', { prepared: 1, bytes: 2_200_000 })).toBe('Downloading the finished video: 2.2 MB so far.')
    expect(phaseLine('downloading', { prepared: 1, bytes: 0 })).toBe('Downloading the finished video.')
  })

  it('never prints a percentage for the phases that have none', () => {
    for (const phase of ['uploading', 'queued', 'processing'] as const) {
      expect(phaseLine(phase, { prepared: 1, bytes: 0 }), phase).not.toContain('%')
    }
  })

  it('says a job may exist when a request got no answer, and that the higher price needs a yes', () => {
    expect(phaseLine('no-answer', null)).toContain('a job may have started at the seller')
    expect(phaseLine('price-check', null)).toContain('Nothing is downloaded or charged unless you accept')
    expect(phaseLine('kept', null)).toContain('It is kept')
  })
})

describe('isRunning', () => {
  it('is true only for the phases being worked on right now', () => {
    expect(PHASES.filter(isRunning)).toEqual(['preparing', 'uploading', 'queued', 'processing', 'downloading'])
  })
})

describe('what a failure cost', () => {
  it('says whether anything was charged, in the three ways it can be known', () => {
    expect(chargedLine('no')).toBe('Nothing was charged.')
    expect(chargedLine('yes')).toBe('This was charged.')
    expect(chargedLine('unknown')).toBe('It is not known whether this was charged.')
  })

  it('calls the amount paid only once money has moved', () => {
    expect(priceTerm('delivered', null)).toBe('Paid')
    expect(priceTerm('failed', { reason: 'x', charged: 'yes' })).toBe('Paid')
    expect(priceTerm('failed', { reason: 'x', charged: 'no' })).toBe('Price')
    expect(priceTerm('failed', { reason: 'x', charged: 'unknown' })).toBe('Price')
    expect(priceTerm('processing', null)).toBe('Price')
    // A video that arrived and could not be stored was charged, though its job is only kept.
    expect(priceTerm('kept', { reason: 'x', charged: 'yes' })).toBe('Paid')
    expect(priceTerm('kept', { reason: 'x', charged: 'no' })).toBe('Price')
    expect(priceTerm('price-check', null)).toBe('Price')
  })
})

describe('labels', () => {
  it('writes elapsed time in minutes and seconds', () => {
    expect(elapsedLabel(0)).toBe('0 s')
    expect(elapsedLabel(59_999)).toBe('59 s')
    expect(elapsedLabel(75_000)).toBe('1 min 15 s')
    expect(elapsedLabel(-5)).toBe('0 s')
  })

  it('writes a file size', () => {
    expect(bytesLabel(16)).toBe('16 bytes')
    expect(bytesLabel(20_480)).toBe('20 KB')
    expect(bytesLabel(999)).toBe('999 bytes')
    expect(bytesLabel(4_404_019)).toBe('4.4 MB')
  })

  it('names the download for the video, the tool and the seconds', () => {
    expect(resultFileName('tea-house.mp4', 'Relight', 2, 7)).toBe('tea-house-relight-2s-7s.mp4')
    expect(resultFileName('My Holiday (final).MOV', 'Edit with prompt', 0, 5)).toBe('my-holiday-final-edit-with-prompt-0s-5s.mp4')
    expect(resultFileName(null, 'Change location', 3, 9)).toBe('video-change-location-3s-9s.mp4')
    expect(resultFileName('日本.mp4', 'Relight', 2, 7)).toBe('video-relight-2s-7s.mp4')
  })

  it('shows a real edit’s preset by its name, and a sample’s as it is', () => {
    const relight = getTool('relight')
    expect(presetName(relight, 'golden-hour')).toBe('Golden hour')
    expect(presetName(relight, 'Golden hour')).toBe('Golden hour')
    expect(presetName(relight, 'Light from the top right')).toBe('Light from the top right')
  })

  it('marks a sample in the list of edits', () => {
    expect(sampleStatus({ enabled: true })).toBe('Sample')
    expect(sampleStatus({ enabled: false })).toBe('Sample, hidden')
  })
})

describe('priceCheck', () => {
  it('gives the price agreed to and the price the seller took the job at, both exact', () => {
    expect(priceCheck({ quotedUsdc: 162_500n, acceptedUsdc: 200_000n }, '200000')).toEqual({
      agreed: '$0.17 (0.1625 USDC)',
      asked: '$0.20 (0.2 USDC)',
      accept: '$0.20 (0.2 USDC)',
    })
  })

  it('falls back to the strip’s own price, and admits when the agreed price is not known', () => {
    expect(priceCheck(null, '200000')).toEqual({ agreed: null, asked: '$0.20 (0.2 USDC)', accept: '$0.20 (0.2 USDC)' })
  })

  it('says the seller stated no price, and offers the agreed one to accept', () => {
    expect(priceCheck({ quotedUsdc: 162_500n, acceptedUsdc: null }, '162500')).toEqual({
      agreed: '$0.17 (0.1625 USDC)',
      asked: null,
      accept: '$0.17 (0.1625 USDC)',
    })
  })
})

describe('the questions asked first', () => {
  it('says a paid video stays in Assets when its edit is removed', () => {
    const copy = removeCopy(liveLayer('edit_1'))
    expect(copy.title).toBe('Remove this edit?')
    expect(copy.body).toContain('The video you paid for stays in Assets.')
    expect(copy.go).toBe('Remove edit')
  })

  it('does not promise a file that was already deleted from Assets', () => {
    const body = removeCopy(liveLayer('edit_1', { missing: true, resultUrl: null, resultId: null })).body
    expect(body).toBe('The edit is taken off the timeline. Its file was already deleted from Assets. Undo brings the edit back.')
  })

  it('warns that removing an unfinished edit does not stop it', () => {
    for (const phase of ['preparing', 'processing', 'kept', 'price-check', 'no-answer'] as const) {
      expect(removeCopy(liveLayer('edit_1', { phase })).body, phase).toContain('does not stop it')
    }
  })

  it('promises nothing about Assets for a failed edit or a sample', () => {
    expect(removeCopy(liveLayer('edit_1', { phase: 'failed' })).body).toBe('The edit is taken off the timeline. Undo brings it back.')
    expect(removeCopy({}).body).toBe('The sample edit is taken off the timeline. Undo brings it back.')
  })

  it('says what forgetting a job and clearing a request lose', () => {
    expect(FORGET_JOB.body).toContain('charged only when it is downloaded')
    expect(FORGET_JOB.body).toContain('the video is lost')
    expect(FORGET_JOB.go).toBe('Forget this job')
    expect(CLEAR_REQUEST.body).toContain('a job may have started at the seller')
    expect(CLEAR_REQUEST.go).toBe('Clear and allow new edits')
  })

  it('does not promise "never charged" for a job whose video was already charged', () => {
    expect(forgetCopy('no')).toBe(FORGET_JOB)
    expect(forgetCopy(undefined)).toBe(FORGET_JOB)
    const paid = forgetCopy('yes')
    expect(paid.body).toContain('was charged')
    expect(paid.body).not.toContain('never charged')
    expect(resumeLine('yes', '0.1625 USDC')).toBe('Resuming fetches the video again. It was already charged.')
    expect(resumeLine('no', '0.1625 USDC')).toBe('Resuming waits for the video again. You pay 0.1625 USDC only when it arrives.')
  })
})
