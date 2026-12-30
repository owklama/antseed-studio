/**
 * Which tools can make a real edit, and what each one sends.
 *
 * A tool is live when two things hold: it is on the allow-list below (someone
 * ran a paid test of it), and the network lists at least one offer it can use.
 * Adding a tool after its paid test is one line in LIVE_TOOLS.
 */
import { getTool } from '../studio/catalog'
import type { EditKind } from '../studio/types'
import type { EditOffer, OfferKind } from '../network/offers.ts'

interface LiveTool {
  /** The kind of network offer the tool runs on. */
  offerKind: OfferKind
  /**
   * How the prompt is put together. `preset-and-text`: the chosen preset's
   * sentence, then the user's words. `lead-and-text`: the tool's own sentence
   * (`lead`), then the user's words, so the tool works with nothing typed.
   * `none`: the model takes no words, and none are sent.
   */
  prompt: 'text' | 'preset-and-text' | 'lead-and-text' | 'none'
  /** The sentence a `lead-and-text` tool always sends: what the tool does, said to a model that only follows words. */
  lead?: string
  /** True when the edit cannot start without one picture (the new person's photo). */
  needsReference?: boolean
  /** Narrows the kind by the service id, the only other hint a seller gives about what a model does. */
  service?: RegExp
}

/**
 * The allow-list. Prompt, Relight, Location, Camera and Angle run on a
 * prompt-following video-to-video offer, the kind the paid proof used
 * (HappyWan Edit, 5 s, 480p, 0.15925 USDC). Only `prompt` itself was run for
 * money; the others send the same request with a different sentence. How well
 * such a model follows a camera instruction is not known yet.
 *
 * Upscale runs on an offer that takes no prompt (an upscaler: the video and a
 * factor such as `2x`, priced per video). No upscale has been run for money.
 *
 * Extend runs on an offer whose id says "extend". It is sent like any other
 * edit: the selected seconds as the source, and `duration` their length, which
 * is what a seller's check of an inline source demands. What comes back (only
 * the new footage, or the source with it) is not known until a paid run.
 *
 * Swap person runs on an offer that takes a picture beside the video. Some
 * change the video itself; a reference-to-video model makes a new clip guided
 * by both, and may not keep the shot. Neither has been run for money.
 */
export const EXTEND_LEAD = 'Continue this video from its last frame with new footage that follows on naturally.'
export const SWAP_LEAD = 'Replace the person in the video with the person in the reference image. Keep the movement, the camera and the background as they are.'

export const LIVE_TOOLS: Partial<Record<EditKind, LiveTool>> = {
  prompt: { offerKind: 'prompt', prompt: 'text' },
  relight: { offerKind: 'prompt', prompt: 'preset-and-text' },
  location: { offerKind: 'prompt', prompt: 'preset-and-text' },
  camera: { offerKind: 'prompt', prompt: 'preset-and-text' },
  angle: { offerKind: 'prompt', prompt: 'preset-and-text' },
  upscale: { offerKind: 'other', prompt: 'none', service: /upscal/i },
  extend: { offerKind: 'extend', prompt: 'lead-and-text', lead: EXTEND_LEAD },
  'swap-person': { offerKind: 'reference', prompt: 'lead-and-text', lead: SWAP_LEAD, needsReference: true },
}

/** True for a live tool that cannot start without a picture. */
export function needsReference(kind: EditKind): boolean {
  return LIVE_TOOLS[kind]?.needsReference === true
}

/** True for a live tool whose model takes no words: its edit starts with an empty prompt. */
export function takesNoPrompt(kind: EditKind): boolean {
  return LIVE_TOOLS[kind]?.prompt === 'none'
}

export type ToolAvailability =
  | { available: true; offers: EditOffer[] }
  | { available: false; reason: 'not-wired' | 'no-offer'; text: string }

/** The offers a tool can run on right now: its kind, reachable from a browser, needing nothing but the video, and not failing. Cheapest first is the caller's job. */
export function offersForTool(kind: EditKind, offers: readonly EditOffer[]): EditOffer[] {
  const tool = LIVE_TOOLS[kind]
  if (!tool) return []
  return offers.filter(
    (offer) => offer.kind === tool.offerKind && offer.blocked === null && offer.health !== 'failing' && (tool.service?.test(offer.service) ?? true),
  )
}

/** Whether a tool can make a real edit now, with the offers it can use or one plain line saying why not. */
export function toolAvailability(kind: EditKind, offers: readonly EditOffer[]): ToolAvailability {
  const label = getTool(kind).label
  if (!LIVE_TOOLS[kind]) {
    const wired = (Object.keys(LIVE_TOOLS) as EditKind[]).map((k) => getTool(k).label)
    return { available: false, reason: 'not-wired', text: `${label} is not connected to the network yet. Connected so far: ${wired.join(', ')}.` }
  }
  const usable = offersForTool(kind, offers)
  if (usable.length === 0) {
    return { available: false, reason: 'no-offer', text: `No seller is offering a model for ${label} right now. Check again in a minute.` }
  }
  return { available: true, offers: usable }
}

/**
 * The prompt a real edit sends. For Relight and Location it is the chosen
 * preset's sentence from the catalog followed by what the user typed, so
 * "Golden hour" alone, the user's words alone, or both together all work.
 * Returns '' when there is nothing to send, and always for a tool that takes
 * no words.
 */
export function buildPrompt(kind: EditKind, preset: string | null, text: string): string {
  const typed = text.trim()
  const tool = LIVE_TOOLS[kind]
  if (tool?.prompt === 'none') return ''
  if (!tool || tool.prompt === 'text') return typed
  if (tool.prompt === 'lead-and-text') return typed === '' ? (tool.lead ?? '') : `${tool.lead ?? ''} ${typed}`.trim()
  const sentence = getTool(kind).presets.find((p) => p.id === preset)?.prompt.trim() ?? ''
  // The composer may have put the preset's sentence into the box already; never send it twice.
  if (sentence === '' || typed.startsWith(sentence)) return typed
  return typed === '' ? sentence : `${sentence} ${typed}`
}
