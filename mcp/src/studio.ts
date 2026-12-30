/**
 * What the tools do, apart from the protocol that carries them. Everything
 * that reaches the network goes through the studio's own `GenerationBackend`,
 * so a request built here is the request the Image and Video pages build, is
 * priced by the same code, and keeps the same rules about money:
 *
 * - nothing is sent before it is quoted, and a quote above a limit is refused;
 * - one video at a time, and never a second create while an earlier one may
 *   have reached a seller;
 * - a video is charged when it is delivered, so one accepted above its quote
 *   and above the limit for one job is left where it is;
 * - a spend is counted against the limits before its request leaves, and
 *   taken back only when the answer says nothing was charged and the agent's
 *   key signed nothing a seller could claim while it was out;
 * - what the key signed is counted where it is more than the quote: a seller
 *   can claim a signed amount whatever it answered.
 */
import { basename, extname, isAbsolute } from 'node:path'
import type { GenerationBackend } from '../../src/create/backend.ts'
import { MAX_AUDIO_BYTES, readClip, readSound } from '../../src/create/media.ts'
import { reasonOf } from '../../src/lib/errors.ts'
import { megabytes } from '../../src/lib/format.ts'
import type { ImageOffer, VideoGenOffer, VideoMode } from '../../src/network/generationOffers.ts'
import { IMAGE_SIZES, largeAnswerRisk, referenceSlot, sizesFor, sniffImage, type ImageInput } from '../../src/network/imageRequest.ts'
import { CreateBlockedError, priceAboveQuote, type SavedJob } from '../../src/network/paidCreate.ts'
import { amountText } from '../../src/network/usdc.ts'
import { STUB_FRAME, STUB_SOUND, STUB_VIDEO, paidSeconds, type TimedMedia, type VideoGenInput } from '../../src/network/videoGenRequest.ts'
import type { Budget } from './budget.ts'

export interface Account {
  address: string
  /** USDC base units free to spend, and held for payments in progress. Null when Base could not be read. */
  free: bigint | null
  held: bigint | null
  /** The wallet that can withdraw the deposit, or null while there is none. */
  operator: string | null
}

export interface StudioDeps {
  backend: GenerationBackend
  budget: Budget
  /**
   * What the agent's key has signed away to sellers so far, in USDC base units:
   * the sum of what its spending authorizations let them claim. Left out, a
   * spend is counted at its quote alone.
   */
  signedUsdc?(): bigint
  account(): Promise<Account>
  /** The folder results are saved in, for messages. */
  output: string
  /** What is at a path, asked before it is read: a device or a pipe read as a file would never end. */
  statFile(path: string): Promise<{ isFile: boolean; size: number }>
  readFile(path: string): Promise<Uint8Array>
  /** Saves under a name that is free and answers the full path. Never writes over a file. */
  saveFile(name: string, bytes: Uint8Array): Promise<string>
  now?(): number
}

/** What a tool answers. `ok: false` is a refusal or a failure the agent should read, not a crash. */
export type Answer = { ok: boolean } & Record<string, unknown>

const usdc = (units: bigint) => `${amountText(units)} USDC`
const fail = (reason: string, more: Record<string, unknown> = {}): Answer => ({ ok: false, reason, ...more })

/** The largest picture read from a path. A request carries about 24 MB in all, so a larger one could not be sent anyway. */
export const MAX_PICTURE_FILE_BYTES = 30 * 1000 * 1000
/** The largest video read from a path. It is repacked without its sound before it is measured for a request, so the file may be well above what is sent. */
export const MAX_VIDEO_FILE_BYTES = 500 * 1000 * 1000

const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }

/** A file name from the first words of a prompt: "a-red-fox-in-snow". */
export function slug(prompt: string): string {
  const words = prompt.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
  return words.slice(0, 6).join('-').slice(0, 48) || 'result'
}

function stamp(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
}

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
}

export function createStudio({ backend, budget, signedUsdc, account, output, statFile, readFile, saveFile, now = Date.now }: StudioDeps) {
  async function read(path: string, what: string, maxBytes: number): Promise<Uint8Array> {
    if (!isAbsolute(path)) throw new Error(`Give the full path of the ${what}, not "${path}"`)
    let facts: { isFile: boolean; size: number }
    try {
      facts = await statFile(path)
    } catch (cause) {
      throw new Error(`The ${what} at ${path} could not be read (${reasonOf(cause)})`, { cause })
    }
    if (!facts.isFile) throw new Error(`${path} is not a file, so it was not read as a ${what}.`)
    if (facts.size > maxBytes) throw new Error(`The ${what} at ${path} is ${megabytes(facts.size)}. Use one under ${maxBytes / 1_000_000} MB.`)
    try {
      return await readFile(path)
    } catch (cause) {
      throw new Error(`The ${what} at ${path} could not be read (${reasonOf(cause)})`, { cause })
    }
  }

  /**
   * One video action at a time: starting, checking and forgetting each read
   * the job and then act on it, and one running in the middle of another would
   * act on a job that is no longer what it read.
   */
  let videoTurn: Promise<unknown> = Promise.resolve()
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = videoTurn.then(work, work)
    videoTurn = run.catch(() => {})
    return run
  }

  /**
   * What the key signed away since this was last asked. The payment code signs
   * ahead of a seller's answer, up to its ceiling for one request, and a seller
   * can claim that whether it then delivers, refuses or says nothing. So this,
   * not the seller's answer, is the least a request is counted as.
   */
  let signedSoFar = 0n
  function newlySigned(): bigint {
    const now = signedUsdc?.() ?? 0n
    const more = now - signedSoFar
    if (more <= 0n) return 0n
    signedSoFar = now
    return more
  }

  /** Counts a signed amount for its 24 hours: nothing gives it back. */
  function keep(usdc: bigint, what: string): void {
    if (usdc <= 0n) return
    const id = `signed-${crypto.randomUUID()}`
    budget.reserve({ id, usdc, what })
    budget.settle(id)
  }

  /** Requests of this server's that are out now. What is signed meanwhile belongs to them. */
  let out = 0
  async function whileOut<T>(work: () => Promise<T>): Promise<T> {
    out += 1
    try {
      return await work()
    } finally {
      out -= 1
    }
  }

  /** Counts what was signed while no request of this server's was out, such as a seller asking late for what it is owed. */
  function countSignedMeanwhile(): void {
    if (out === 0) keep(newlySigned(), 'signed between requests')
  }

  const more = (a: bigint, b: bigint) => (a > b ? a : b)

  /** The id a video's spend is kept under: the tag the job was saved with. A job started before spends had ids of their own has a tag no spend is under, and `release` finds its spend by the seller's id. */
  const spendId = (job: SavedJob) => job.tag ?? job.jobId

  async function picture(path: string): Promise<string> {
    const bytes = await read(path, 'picture', MAX_PICTURE_FILE_BYTES)
    const mime = sniffImage(bytes)
    if (!mime) throw new Error(`${basename(path)} is not a picture. Use a JPEG, PNG or WebP file.`)
    return `data:${mime};base64,${base64(bytes)}`
  }

  async function clip(path: string): Promise<TimedMedia> {
    const { file, seconds } = await readClip(new Blob([(await read(path, 'video', MAX_VIDEO_FILE_BYTES)) as BlobPart]))
    return { dataUrl: `data:video/mp4;base64,${base64(new Uint8Array(await file.arrayBuffer()))}`, seconds }
  }

  async function sound(path: string): Promise<TimedMedia> {
    const { file, seconds } = await readSound(new Blob([(await read(path, 'sound', MAX_AUDIO_BYTES)) as BlobPart]))
    return { dataUrl: `data:${file.type};base64,${base64(new Uint8Array(await file.arrayBuffer()))}`, seconds }
  }

  /** Where the money stands, for the end of every answer. Reading Base may fail; the answer does not fail with it. */
  async function standing(): Promise<Record<string, unknown>> {
    const spent = budget.spentToday()
    const told: Record<string, unknown> = { spent_last_24h: usdc(spent), daily_limit: usdc(budget.limits.perDay) }
    try {
      const { free } = await account()
      if (free !== null) told.deposit_free = usdc(free)
    } catch {
      // Left out: what was asked for happened whether or not the balance can be read.
    }
    return told
  }

  async function howToFund(): Promise<Record<string, unknown>> {
    const { address } = await account()
    return {
      agent_wallet: address,
      how_to_fund: `Ask the person to run "pnpm mcp fund <their wallet address>" in the studio folder and open the link it prints. They deposit USDC on Base for this agent from their own wallet, and only that wallet can withdraw it.`,
    }
  }

  function named<T extends ImageOffer | VideoGenOffer>(offers: readonly T[], model: string | undefined, seller: string | undefined): T[] {
    let found = [...offers]
    if (model) {
      const wanted = model.toLowerCase()
      const exact = found.filter((offer) => offer.id.toLowerCase() === wanted || offer.service.toLowerCase() === wanted)
      found = exact.length > 0 ? exact : found.filter((offer) => offer.service.toLowerCase().includes(wanted))
    }
    if (seller) {
      const wanted = seller.toLowerCase()
      found = found.filter((offer) => offer.sellerName.toLowerCase().includes(wanted) || offer.peerId.toLowerCase() === wanted)
    }
    return found
  }

  // ───────────────────────────── models ─────────────────────────────

  function exampleVideoInput(offer: VideoGenOffer): VideoGenInput {
    const seconds = Math.min(...offer.durations)
    return {
      prompt: 'x',
      seconds,
      resolution: offer.resolutions[0] ?? '',
      aspectRatio: '',
      firstFrame: offer.firstFrame?.required ? STUB_FRAME : null,
      lastFrame: null,
      sound: true,
      sourceVideo: offer.sourceVideo ? { dataUrl: STUB_VIDEO, seconds } : null,
      referenceVideo: offer.referenceVideo?.required ? STUB_VIDEO : null,
      references: offer.references?.required || (offer.mode === 'reference' && !offer.firstFrame) ? [STUB_FRAME] : [],
      soundTrack: offer.sound?.required ? { dataUrl: STUB_SOUND, seconds } : null,
    }
  }

  function needs(offer: VideoGenOffer): string[] {
    const list: string[] = []
    if (offer.sourceVideo?.required) list.push('video_path')
    if (offer.firstFrame?.required) list.push('first_frame_path')
    if (offer.sound?.required) list.push('audio_path')
    if (offer.references?.required) list.push('reference_image_paths')
    return list
  }

  async function listModels({ kind, search, limit = 40 }: { kind?: 'image' | 'video'; search?: string; limit?: number }): Promise<Answer> {
    let offers
    try {
      offers = await backend.offers()
    } catch (cause) {
      return fail(reasonOf(cause))
    }
    const rows: { price: bigint; row: Record<string, unknown> }[] = []
    if (kind !== 'video') {
      for (const offer of offers.image) {
        const sizes = sizesFor(offer).map((size) => size.value)
        const quote = backend.quoteImages(offer, { prompt: 'x', size: sizes[0] ?? '', format: 'jpeg' }, 1)
        if (!quote.ok) continue
        rows.push({
          price: quote.each,
          row: {
            kind: 'image',
            model: offer.service,
            seller: offer.sellerName,
            price: `${usdc(quote.each)} a picture`,
            ...(sizes.length > 0 ? { sizes } : {}),
            ...(referenceSlot(offer) ? { reference_pictures: referenceSlot(offer)!.max } : {}),
            ...(largeAnswerRisk(offer, { size: sizes[0] ?? '' }) ? { caution: 'answers with a large file that may not arrive; left out unless asked for by name with accept_large_picture_risk' } : {}),
          },
        })
      }
    }
    if (kind !== 'image') {
      for (const offer of offers.video) {
        const input = exampleVideoInput(offer)
        const quote = backend.quoteVideo(offer, input)
        if (!quote.ok) continue
        rows.push({
          price: quote.usdc,
          row: {
            kind: 'video',
            use: offer.mode,
            model: offer.service,
            seller: offer.sellerName,
            price: `${usdc(quote.usdc)} for ${paidSeconds(offer, input)} s${input.resolution ? ` at ${input.resolution}` : ''}`,
            seconds: offer.durations,
            ...(offer.resolutions.length > 0 ? { resolutions: offer.resolutions } : {}),
            ...(offer.aspectRatios.length > 0 ? { aspect_ratios: offer.aspectRatios } : {}),
            ...(needs(offer).length > 0 ? { needs: needs(offer) } : {}),
          },
        })
      }
    }
    const wanted = search?.toLowerCase().trim()
    const matching = rows.filter(({ row }) => !wanted || `${row.model} ${row.seller} ${row.use ?? ''}`.toLowerCase().includes(wanted)).sort((a, b) => (a.price < b.price ? -1 : a.price > b.price ? 1 : 0))
    return {
      ok: true,
      models: matching.slice(0, limit).map(({ row }) => row),
      ...(matching.length > limit ? { not_shown: matching.length - limit, hint: 'Narrow the list with "search" or "kind".' } : {}),
      ...(rows.length === 0 ? { hint: 'No seller is listed yet. A relay that has just started needs a minute or two: ask again shortly.' } : {}),
    }
  }

  // ───────────────────────────── pictures ─────────────────────────────

  interface ImageArgs {
    prompt: string
    model?: string
    seller?: string
    /** `1024x1024`, or a shape such as `16:9`. */
    size?: string
    count?: number
    reference_image_paths?: string[]
    accept_large_picture_risk?: boolean
  }

  async function generateImage({ prompt, model, seller, size, count = 1, reference_image_paths = [], accept_large_picture_risk = false }: ImageArgs): Promise<Answer> {
    let references: string[]
    let offers: ImageOffer[]
    try {
      references = await Promise.all(reference_image_paths.map(picture))
      offers = named((await backend.offers()).image, model, seller)
    } catch (cause) {
      return fail(reasonOf(cause))
    }
    if (offers.length === 0) return fail(model ? `No seller lists an image model named "${model}" right now. Call list_models to see what is offered.` : 'No seller lists an image model right now.')

    const wantedSize = size ? (IMAGE_SIZES.find((each) => each.value === size || each.ratio === size)?.value ?? size) : null
    let best: { offer: ImageOffer; input: ImageInput; each: bigint } | null = null
    let why = ''
    for (const offer of offers) {
      const sizes = sizesFor(offer).map((each) => each.value)
      const input: ImageInput = { prompt, size: wantedSize ?? (sizes.includes('1024x1024') ? '1024x1024' : (sizes[0] ?? '')), format: 'jpeg', references }
      // A model that takes no size is asked for none, whatever was wished for.
      if (sizes.length === 0) input.size = ''
      const quote = backend.quoteImages(offer, input, count)
      if (!quote.ok) {
        why ||= quote.reason
        continue
      }
      if (!accept_large_picture_risk && largeAnswerRisk(offer, input)) {
        why ||= `${offer.service} answers with a file that may be too large to arrive, and it is charged either way. Choose a size of 1024 or less on a model that takes one, or pass accept_large_picture_risk.`
        continue
      }
      if (!best || quote.each < best.each) best = { offer, input, each: quote.each }
    }
    if (!best) return fail(why || 'No offer can be priced for this request.')

    const { offer, input, each } = best
    // One call is one job: its pictures together stay under the limit for one job, not each on its own.
    const whole = each * BigInt(count)
    if (count > 1 && whole > budget.limits.perJob) {
      return fail(`${count} pictures at ${usdc(each)} each cost ${usdc(whole)}, above the limit of ${usdc(budget.limits.perJob)} for one job. Nothing was sent. Ask for fewer in one call. The limit is set by the person who runs this server, not by a tool.`, { model: offer.service })
    }
    const files: string[] = []
    let charged = 0n
    let problem: string | null = null
    for (let made = 0; made < count; made++) {
      countSignedMeanwhile()
      problem = budget.refusal(each)
      if (problem) break
      // Reserved before the request leaves: calls made side by side each see what the others are about to spend.
      const spend = `image-${crypto.randomUUID()}`
      budget.reserve({ id: spend, usdc: each, what: `image ${offer.service}` })
      let outcome
      try {
        outcome = await whileOut(() => backend.generateImage(offer, input, each))
      } catch (cause) {
        // Not known to be free, so it stays counted.
        const counted = more(each, newlySigned())
        budget.settle(spend, { usdc: counted, what: `image ${offer.service}, no picture received` })
        charged += counted
        problem = reasonOf(cause)
        break
      }
      // A seller can claim this much whatever it answered.
      const signed = newlySigned()
      if (outcome.kind === 'made') {
        const counted = more(outcome.chargedUsdc, signed)
        budget.settle(spend, { usdc: counted })
        charged += counted
        const bytes = new Uint8Array(await outcome.image.arrayBuffer())
        try {
          files.push(await saveFile(`${stamp(now())}-${slug(prompt)}.${EXTENSION[outcome.image.type] ?? 'jpg'}`, bytes))
        } catch (cause) {
          problem = `A picture was made and paid for, and could not be saved in ${output} (${reasonOf(cause)}).`
          break
        }
        continue
      }
      if (outcome.kind === 'needs-funds') {
        if (signed > 0n) budget.settle(spend, { usdc: signed, what: `image ${offer.service}, signed for and not received` })
        else budget.release(spend)
        return fail(`The agent's deposit is too low for this. ${outcome.reason}`.trim(), {
          ...(outcome.requiredReserveUsdc !== null ? { needed: usdc(outcome.requiredReserveUsdc) } : {}),
          ...(files.length > 0 ? { files } : {}),
          ...(await howToFund()),
          ...(await standing()),
        })
      }
      if (outcome.charged === 'maybe') {
        // Counted against the limit: it is better to stop early than to pass it on a guess.
        const counted = more(each, signed)
        budget.settle(spend, { usdc: counted, what: `image ${offer.service}, no picture received` })
        charged += counted
      } else if (signed > 0n) {
        // The seller says nothing was made, and holds a signature for this much all the same.
        budget.settle(spend, { usdc: signed, what: `image ${offer.service}, signed for and not received` })
        charged += signed
        problem = `${outcome.reason} The agent's key signed for ${usdc(signed)} while the request was out, which the seller can claim, so it is counted as spent.`
        break
      } else {
        budget.release(spend)
      }
      problem = outcome.reason
      break
    }
    return {
      ok: files.length > 0,
      ...(files.length > 0 ? { files } : {}),
      ...(problem ? { [files.length > 0 ? 'stopped_early' : 'reason']: problem } : {}),
      model: offer.service,
      seller: offer.sellerName,
      cost: usdc(charged),
      ...(await standing()),
    }
  }

  // ───────────────────────────── video ─────────────────────────────

  interface VideoArgs {
    prompt?: string
    model?: string
    seller?: string
    seconds?: number
    resolution?: string
    aspect_ratio?: string
    first_frame_path?: string
    last_frame_path?: string
    reference_image_paths?: string[]
    video_path?: string
    audio_path?: string
    silent?: boolean
  }

  function pendingProblem(): Answer | null {
    const pending = backend.pendingVideo()
    if (pending.job) return fail('A video is already being made. One is made at a time: call check_video until it is delivered.', { job: describe(pending.job) })
    if (pending.unansweredSince !== null) {
      return fail(
        'An earlier video request left and no answer came back, so a seller may be making it. Starting another could pay for two. If the person accepts that, call forget_video with confirm set, then ask again.',
        { sent_at: new Date(pending.unansweredSince).toISOString() },
      )
    }
    return null
  }

  function describe(job: SavedJob): Record<string, unknown> {
    return {
      id: job.jobId,
      model: job.service,
      seconds: job.seconds,
      ...(job.resolution ? { resolution: job.resolution } : {}),
      price: usdc(BigInt(job.priceUsdc ?? job.quotedUsdc)),
      started: new Date(job.createdAt).toISOString(),
    }
  }

  const startVideo = (modes: readonly VideoMode[], args: VideoArgs) => inTurn(() => startVideoNow(modes, args))

  async function startVideoNow(modes: readonly VideoMode[], args: VideoArgs): Promise<Answer> {
    const blocked = pendingProblem()
    if (blocked) return blocked
    const input: Omit<VideoGenInput, 'seconds' | 'resolution'> = {
      prompt: args.prompt ?? '',
      aspectRatio: args.aspect_ratio ?? '',
      firstFrame: null,
      lastFrame: null,
      sound: !args.silent,
    }
    let offers: VideoGenOffer[]
    try {
      if (args.first_frame_path) input.firstFrame = await picture(args.first_frame_path)
      if (args.last_frame_path) input.lastFrame = await picture(args.last_frame_path)
      if (args.reference_image_paths?.length) input.references = await Promise.all(args.reference_image_paths.map(picture))
      if (args.video_path) input.sourceVideo = await clip(args.video_path)
      if (args.audio_path) input.soundTrack = await sound(args.audio_path)
      offers = named((await backend.offers()).video.filter((offer) => modes.includes(offer.mode)), args.model, args.seller)
    } catch (cause) {
      return fail(reasonOf(cause))
    }
    if (offers.length === 0) {
      return fail(args.model ? `No seller lists a video model named "${args.model}" for this right now. Call list_models to see what is offered.` : 'No seller lists a video model for this right now.')
    }

    let best: { offer: VideoGenOffer; input: VideoGenInput; usdc: bigint } | null = null
    let why = ''
    for (const offer of offers) {
      const seconds = args.seconds ?? Math.min(...offer.durations)
      // With no resolution asked for, the cheapest one the seller lists.
      const resolutions = args.resolution ? [args.resolution] : offer.resolutions.length > 0 ? offer.resolutions : ['']
      for (const resolution of resolutions) {
        const candidate: VideoGenInput = { ...input, seconds, resolution }
        const quote = backend.quoteVideo(offer, candidate)
        if (!quote.ok) {
          why ||= `${offer.service}: ${quote.reason}`
          continue
        }
        if (!best || quote.usdc < best.usdc) best = { offer, input: candidate, usdc: quote.usdc }
      }
    }
    if (!best) return fail(why || 'No offer can be priced for this request.')
    countSignedMeanwhile()
    const refusal = budget.refusal(best.usdc)
    if (refusal) return fail(refusal, { model: best.offer.service, seller: best.offer.sellerName })

    // The job is saved with this tag, and its spend is kept under it: reserved now, before the request leaves.
    const spend = `mcp-${now()}-${crypto.randomUUID()}`
    const what = `video ${best.offer.service}`
    budget.reserve({ id: spend, usdc: best.usdc, what })
    let outcome
    try {
      outcome = await whileOut(() => backend.createVideo(best.offer, best.input, best.usdc, spend))
    } catch (cause) {
      budget.release(spend)
      keep(newlySigned(), `${what}, signed for and not started`)
      if (cause instanceof CreateBlockedError) return pendingProblem() ?? fail(cause.message)
      return fail(reasonOf(cause))
    }
    // Only an accepted job can be delivered, and a video is charged at delivery: every other answer gives the spend back.
    if (outcome.kind !== 'accepted') budget.release(spend)
    // What the key signed to start it can be claimed whether or not a video follows: that part is counted now, for good.
    const signed = newlySigned()
    keep(signed, outcome.kind === 'accepted' ? `${what}, signed when it started` : `${what}, signed for and not started`)
    const signedNote = signed > 0n ? ` The agent's key signed for ${usdc(signed)} while the request was out, which the seller can claim, so that is counted as spent.` : ''
    switch (outcome.kind) {
      case 'accepted': {
        const price = BigInt(outcome.job.priceUsdc ?? outcome.job.quotedUsdc)
        // The rest of the price is signed when the video is delivered.
        const rest = price > signed ? price - signed : 0n
        if (rest !== best.usdc) budget.reserve({ id: spend, usdc: rest, what })
        return {
          ok: true,
          status: 'started',
          job: describe(outcome.job),
          seller: best.offer.sellerName,
          ...(outcome.priceAboveQuote ? { note: `The seller accepted it at ${usdc(price)}, above the ${usdc(best.usdc)} it was quoted at.` } : {}),
          next: 'Call check_video to wait for it. A video usually takes one to five minutes, and is charged when it is delivered.',
          ...(await standing()),
        }
      }
      case 'needs-funds':
        return fail(`The agent's deposit is too low for this. ${outcome.reason}`.trim(), {
          ...(outcome.requiredReserveUsdc !== null ? { needed: usdc(outcome.requiredReserveUsdc) } : {}),
          ...(await howToFund()),
          ...(await standing()),
        })
      case 'refused':
        return fail(`${signed > 0n ? 'No video was started.' : 'No video was started and nothing was charged.'} ${outcome.reason}${signedNote}`, { model: best.offer.service, seller: best.offer.sellerName })
      case 'no-answer':
        return fail(`The request left and no answer came back (${outcome.reason}). A seller may be making the video. Nothing else can be started until the person decides: forget_video with confirm set clears it.${signedNote}`)
    }
  }

  const generateVideo = (args: VideoArgs) => startVideo(['create', 'reference'], args)

  const EDIT_MODES: Record<string, VideoMode> = { edit: 'edit', extend: 'extend', upscale: 'upscale', lipsync: 'lipsync' }

  function editVideo({ change = 'edit', ...args }: VideoArgs & { change?: string }): Promise<Answer> {
    const mode = EDIT_MODES[change]
    if (!mode) return Promise.resolve(fail(`"change" is one of: ${Object.keys(EDIT_MODES).join(', ')}`))
    if (!args.video_path && mode !== 'lipsync') return Promise.resolve(fail('Give video_path: the full path of the MP4 to work on.'))
    return startVideo([mode], args)
  }

  /** The check that is waiting or running. A second one asked for meanwhile is given its answer instead of asking the seller again. */
  let checking: Promise<Answer> | null = null

  function checkVideo(args: { wait_seconds?: number }): Promise<Answer> {
    if (checking) return checking
    const check = inTurn(() => checkVideoNow(args)).finally(() => {
      checking = null
    })
    checking = check
    return check
  }

  async function checkVideoNow({ wait_seconds = 45 }: { wait_seconds?: number }): Promise<Answer> {
    const { job, unansweredSince } = backend.pendingVideo()
    if (!job) {
      return unansweredSince !== null ? (pendingProblem() as Answer) : { ok: true, status: 'none', note: 'No video is being made.' }
    }
    if (priceAboveQuote(job) && BigInt(job.priceUsdc ?? '0') > budget.limits.perJob) {
      return fail(
        `The seller accepted this video at ${usdc(BigInt(job.priceUsdc ?? '0'))}, above its quote and above the limit of ${usdc(budget.limits.perJob)} for one job. It is charged when it is delivered, so it was not fetched. forget_video with confirm set drops it uncharged.`,
        { job: describe(job) },
      )
    }
    let saved: string | null = null
    let arrived = false
    let unsaved: string | null = null
    let sellerStatus: string | null = null
    const seconds = Math.min(Math.max(Math.round(wait_seconds), 0), 600)
    const signal = AbortSignal.timeout(seconds * 1000)
    countSignedMeanwhile()
    const outcome = await whileOut(() => backend.waitForVideo(job, {
      signal,
      onEvent: (event) => {
        if (event.type === 'status' && event.sellerStatus) sellerStatus = event.sellerStatus
      },
      onDelivered: async (video) => {
        arrived = true
        const name = `${stamp(now())}-${slug(job.prompt || job.service)}.mp4`
        try {
          saved = await saveFile(name, new Uint8Array(await video.arrayBuffer()))
        } catch (cause) {
          unsaved = reasonOf(cause)
          throw cause
        }
      },
    }))
    // Charged the moment it arrived, saved or not: from here on the spend is never given back.
    const signed = newlySigned()
    if (arrived) {
      // Counted as what it was reserved at, or as what was signed for it when that is more.
      const reserved = budget.amount(spendId(job))
      if (reserved === null) keep(signed, `video ${job.service}`)
      else budget.settle(spendId(job), signed > reserved ? { usdc: signed } : {})
    } else {
      keep(signed, `video ${job.service}, signed for and not delivered`)
    }
    if (outcome.kind === 'delivered') {
      return { ok: true, status: 'delivered', file: saved, job: describe(job), cost: usdc(BigInt(job.priceUsdc ?? job.quotedUsdc)), ...(await standing()) }
    }
    if (outcome.kind === 'failed') {
      budget.release(spendId(job), job.jobId)
      return fail(outcome.reason, { status: 'failed', job: describe(job), ...(await standing()) })
    }
    if (unsaved !== null) {
      return fail(`The video arrived and was charged, but it could not be saved in ${output} (${unsaved}). The job is kept: make room or fix the folder, then call check_video to fetch it again.`, {
        status: 'not_saved',
        job: describe(job),
        ...(await standing()),
      })
    }
    return {
      ok: true,
      status: 'in_progress',
      ...(sellerStatus ? { seller_says: sellerStatus } : {}),
      ...(signal.aborted ? {} : { note: outcome.reason }),
      job: describe(job),
      next: 'Call check_video again.',
    }
  }

  const forgetVideo = (args: { confirm?: boolean }) => inTurn(() => forgetVideoNow(args))

  async function forgetVideoNow({ confirm }: { confirm?: boolean }): Promise<Answer> {
    const { job, unansweredSince } = backend.pendingVideo()
    if (!job && unansweredSince === null) return { ok: true, note: 'There is nothing to forget.' }
    if (!confirm) {
      return fail(
        job
          ? 'Forgetting the job means its video can never be fetched. Ask the person, then call again with confirm set.'
          : 'Clearing this accepts that a seller may be making a video nobody can find. Ask the person, then call again with confirm set.',
        job ? { job: describe(job) } : {},
      )
    }
    let charged = false
    if (job) {
      backend.forgetVideo()
      // A video is charged at delivery. One that arrived and could not be saved was charged, and its spend stays.
      charged = budget.settled(spendId(job))
      budget.release(spendId(job), job.jobId)
    }
    if (unansweredSince !== null) backend.forgetUnanswered()
    return {
      ok: true,
      note: !job ? 'Cleared. A new video can be started.' : charged ? 'The job is forgotten. Its video had arrived and was charged, so that spend stays counted.' : 'The job is forgotten. It was not delivered, so it is not charged.',
    }
  }

  // ───────────────────────────── wallet ─────────────────────────────

  async function wallet(): Promise<Answer> {
    let facts: Account
    try {
      facts = await account()
    } catch (cause) {
      return fail(`The agent's wallet could not be read (${reasonOf(cause)})`)
    }
    const funded = facts.free !== null && facts.held !== null && facts.free + facts.held > 0n
    return {
      ok: true,
      agent_wallet: facts.address,
      ...(facts.free !== null ? { deposit_free: usdc(facts.free) } : { deposit: 'Base could not be read right now.' }),
      ...(facts.held !== null && facts.held > 0n ? { deposit_held_for_payments: usdc(facts.held) } : {}),
      withdrawable_by: facts.operator ?? 'no wallet yet',
      limit_for_one_job: usdc(budget.limits.perJob),
      daily_limit: usdc(budget.limits.perDay),
      spent_last_24h: usdc(budget.spentToday()),
      results_folder: output,
      ...(funded ? {} : await howToFund()),
    }
  }

  return { listModels, generateImage, generateVideo, editVideo, checkVideo, forgetVideo, wallet }
}

export type Studio = ReturnType<typeof createStudio>

/** A name that is free in the folder: `name.jpg`, then `name-2.jpg`. */
export function freeName(name: string, taken: (candidate: string) => boolean): string {
  if (!taken(name)) return name
  const extension = extname(name)
  const stem = name.slice(0, name.length - extension.length)
  for (let n = 2; ; n++) {
    const candidate = `${stem}-${n}${extension}`
    if (!taken(candidate)) return candidate
  }
}
