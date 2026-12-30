import { priceWithExact, type LiveJob, type LiveState } from '../../live'
import type { Tool } from '../../studio/catalog'
import type { EditLayer, LiveFailure, LivePhase } from '../../studio/types'

/*
  The words of a real edit's details: where it stands, what it cost and
  whether that was charged, and what can be done about it. Kept apart from
  the view so each state can be tested without a network.
*/

/** The job the live store is running, when it is this layer's. */
export function jobOf(job: LiveJob | null, layerId: string): LiveJob | null {
  return job !== null && job.layerId === layerId ? job : null
}

/** What can be done about an edit in its current state. */
export type LiveAct = 'stop' | 'resume' | 'forget' | 'accept' | 'decline' | 'clear'

/**
 * The actions an edit offers. They all act on the store's one job, so an edit
 * offers them only while that job is its own, and by the job's phase, which
 * is the truth while it runs. A request found unanswered after a reload has
 * lost track of its strip, so an unanswered strip may clear it.
 */
export function liveActs(layerPhase: LivePhase, layerId: string, job: LiveJob | null): LiveAct[] {
  if (!job) return []
  if (job.layerId !== layerId) {
    return layerPhase === 'no-answer' && job.phase === 'no-answer' && job.layerId === null ? ['clear'] : []
  }
  switch (job.phase) {
    case 'queued':
    case 'processing':
    case 'downloading':
      return ['stop']
    case 'kept':
      return ['resume', 'forget']
    case 'price-check':
      return ['accept', 'decline']
    case 'no-answer':
      return ['clear']
    default:
      return []
  }
}

/** The live store's actions on its one job. */
export type JobActions = Pick<LiveState, 'stopWaiting' | 'resume' | 'forgetJob' | 'acceptPrice' | 'declinePrice' | 'clearUnanswered'>

/** Carry out one action on the job. Accepting is the only one that leads to a payment, at the price its button shows. */
export function runAct(act: LiveAct, live: JobActions): void {
  switch (act) {
    case 'stop':
      live.stopWaiting()
      return
    case 'resume':
      void live.resume()
      return
    case 'forget':
      live.forgetJob()
      return
    case 'accept':
      void live.acceptPrice()
      return
    case 'decline':
      live.declinePrice()
      return
    case 'clear':
      live.clearUnanswered()
      return
  }
}

/** True while the edit is being worked on right now: the phases that show a clock. */
export function isRunning(phase: LivePhase): boolean {
  return phase === 'preparing' || phase === 'uploading' || phase === 'queued' || phase === 'processing' || phase === 'downloading'
}

/** One sentence on what is happening in a phase. */
export function phaseLine(phase: LivePhase, job: Pick<LiveJob, 'prepared' | 'bytes'> & Partial<Pick<LiveJob, 'acceptedUsdc'>> | null): string {
  switch (phase) {
    case 'preparing': {
      const percent = job ? Math.min(100, Math.max(0, Math.round(job.prepared * 100))) : null
      return percent === null
        ? 'Cutting the selected seconds out of your video, in this browser.'
        : `Cutting the selected seconds out of your video, in this browser: ${percent}%.`
    }
    case 'uploading':
      return 'Sending the cut to the seller.'
    case 'queued':
      return 'The seller has the job. It is waiting its turn.'
    case 'processing':
      return 'The model is making the video. This can take a few minutes.'
    case 'downloading':
      return job && job.bytes > 0 ? `Downloading the finished video: ${bytesLabel(job.bytes)} so far.` : 'Downloading the finished video.'
    case 'delivered':
      return 'The video is here and kept in Assets.'
    case 'failed':
      return 'This edit ended without a video.'
    case 'kept':
      return 'Nobody is waiting for this job right now. It is kept, and can be picked up again.'
    case 'price-check':
      return job && job.acceptedUsdc === null
        ? 'The seller took the job without stating its price, so the one you agreed to is not confirmed. Nothing is downloaded or charged unless you accept.'
        : 'The seller took the job at a higher price than the one you agreed to. Nothing is downloaded or charged unless you accept.'
    case 'no-answer':
      return 'The request left this browser and no answer came back, so a job may have started at the seller. New edits wait until this is cleared.'
  }
}

/** Whether a failed edit cost anything, in one sentence. */
export function chargedLine(charged: LiveFailure['charged']): string {
  if (charged === 'yes') return 'This was charged.'
  if (charged === 'no') return 'Nothing was charged.'
  return 'It is not known whether this was charged.'
}

/** "Paid" once money has moved for the edit; "Price" while it is only agreed. */
export function priceTerm(phase: LivePhase, failure: LiveFailure | null): 'Paid' | 'Price' {
  return phase === 'delivered' || ((phase === 'failed' || phase === 'kept') && failure?.charged === 'yes') ? 'Paid' : 'Price'
}

/** 75_000 ms -> "1 min 15 s". For how long an edit has been running. */
export function elapsedLabel(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return minutes === 0 ? `${seconds} s` : `${minutes} min ${seconds} s`
}

/** 4_404_019 -> "4.4 MB". A megabyte is a million bytes here, as in the status the live store writes. */
export function bytesLabel(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}

/** The two prices of a price check, both exact. `agreed` is null when it is not known, `asked` when the seller stated none. */
export function priceCheck(job: Pick<LiveJob, 'quotedUsdc' | 'acceptedUsdc'> | null, layerPriceUsdc: string): { agreed: string | null; asked: string | null; accept: string } {
  // Once the seller accepts, the layer's own price is the accepted one, or the agreed one when the seller stated none.
  const price = priceWithExact(job?.acceptedUsdc ?? BigInt(layerPriceUsdc))
  return { agreed: job ? priceWithExact(job.quotedUsdc) : null, asked: job && job.acceptedUsdc === null ? null : price, accept: price }
}

/**
 * A name for the downloaded file that says what it is: the video it was cut
 * from, the tool, and the seconds. "tea-house-relight-2s-7s.mp4".
 */
export function resultFileName(clipName: string | null, toolLabel: string, start: number, end: number): string {
  const slug = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  const source = slug((clipName ?? '').replace(/\.[a-z0-9]{1,5}$/i, '')) || 'video'
  return `${source}-${slug(toolLabel) || 'edit'}-${Math.round(start)}s-${Math.round(end)}s.mp4`
}

/** A preset as it is shown: a real edit keeps the preset's id, a sample its name. */
export function presetName(tool: Pick<Tool, 'presets'>, preset: string): string {
  return tool.presets.find((p) => p.id === preset)?.label ?? preset
}

/** What taking an edit off the timeline means for it, said before it is done. */
export function removeWarning(layer: Pick<EditLayer, 'live'>): string {
  if (!layer.live) return 'The sample edit is taken off the timeline. Undo brings it back.'
  switch (layer.live.phase) {
    case 'delivered':
      // A file already deleted from Assets is not there to stay.
      return layer.live.missing
        ? 'The edit is taken off the timeline. Its file was already deleted from Assets. Undo brings the edit back.'
        : 'The edit is taken off the timeline. The video you paid for stays in Assets. Undo brings the edit back.'
    case 'failed':
      return 'The edit is taken off the timeline. Undo brings it back.'
    default:
      return 'This edit is not finished. Taking it off the timeline does not stop it: if the video arrives, it is charged and kept in Assets. Undo brings the edit back.'
  }
}

/** One or two words for an edit in the list of edits. A sample says that it is one. */
export function sampleStatus(layer: Pick<EditLayer, 'enabled'>): string {
  return layer.enabled ? 'Sample' : 'Sample, hidden'
}

/** The words of a question asked before something that cannot be taken back. */
export interface ConfirmCopy {
  title: string
  body: string
  /** The button that backs out. */
  keep: string
  /** The button that goes ahead. */
  go: string
}

export const FORGET_JOB: ConfirmCopy = {
  title: 'Forget this job?',
  body: 'The seller may still finish the video. A video is charged only when it is downloaded, so forgetting the job means it is never downloaded and never charged, and the video is lost.',
  keep: 'Keep job',
  go: 'Forget this job',
}

/** For a job whose video already arrived and was charged, but could not be stored: forgetting it loses a paid video. */
export const FORGET_PAID_JOB: ConfirmCopy = {
  title: 'Forget this job?',
  body: 'This video arrived and was charged, but it could not be saved in this browser. Forgetting the job means it can never be fetched again: the video is lost, and the charge stays.',
  keep: 'Keep job',
  go: 'Forget this job',
}

/** What forgetting a kept job means, by whether its video was already charged. */
export function forgetCopy(charged: LiveFailure['charged'] | undefined): ConfirmCopy {
  return charged === 'yes' ? FORGET_PAID_JOB : FORGET_JOB
}

/** The line under Resume: what picking the job back up does, and what it costs. */
export function resumeLine(charged: LiveFailure['charged'] | undefined, price: string): string {
  return charged === 'yes' ? 'Resuming fetches the video again. It was already charged.' : `Resuming waits for the video again. You pay ${price} only when it arrives.`
}

export const CLEAR_REQUEST: ConfirmCopy = {
  title: 'Clear this request?',
  body: 'The request got no answer, so a job may have started at the seller. Clearing it means that job is never downloaded, so it is not charged, and its video is lost. After this, new edits can start.',
  keep: 'Keep it',
  go: 'Clear and allow new edits',
}

export function removeCopy(layer: Pick<EditLayer, 'live'>): ConfirmCopy {
  return { title: 'Remove this edit?', body: removeWarning(layer), keep: 'Keep edit', go: 'Remove edit' }
}
