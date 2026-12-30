import {
  needsReference,
  priceWithExact,
  type LiveBlocker,
  type LiveOffer,
  type LiveQuote,
  type LiveQuoteResult,
  type LiveRate,
} from '../../live'
import type { Tool } from '../../studio/catalog'
import type { EditKind, EditRequest, ReferenceImage, TimeRange } from '../../studio/types'
import type { MenuOption } from './FloatingMenu'
import { lightLabel, lightPrompt, type Light } from './lightDirection'

/** 5 -> "5s". For places too narrow for "5 seconds". */
export function shortSeconds(seconds: number): string {
  return `${Math.round(seconds)}s`
}

/** The three ways the relight tool is told what light to make. */
export type RelightMode = 'presets' | 'custom' | 'prompt'

/**
 * What the big button says when it can buy. A tool that takes no direction at
 * all does one thing, so the button names it ("Upscale"); the others generate
 * what was asked for.
 */
export function buyLabel(tool: Pick<Tool, 'label' | 'prompt' | 'presets'>): string {
  return tool.prompt === 'none' && tool.presets.length === 0 ? tool.label : 'Generate'
}

export interface DirectionDraft {
  tool: Pick<Tool, 'kind' | 'prompt' | 'reference'>
  /** What is typed in the prompt box, whether or not the box is switched on. */
  prompt: string
  /** For a tool whose prompt is optional: whether its switch is on. */
  promptOn: boolean
  /** The chosen preset's id, when the tool has presets and one is chosen. */
  presetId: string | null
  references: ReferenceImage[]
  /** Which of its three panels the relight tool is on. Ignored by the other tools. */
  relightMode: RelightMode
  light: Light
}

export interface Direction {
  prompt: string
  /**
   * A preset's id from the catalog, which the network layer turns into the
   * preset's sentence. For a light placed by hand it is that light's name
   * instead: no preset has that id, so only the prompt is sent, and the name
   * stays with the edit to say what was chosen.
   */
  preset: string | null
  references: ReferenceImage[]
}

/**
 * What the model is told, from everything the composer holds. Only what is
 * on screen is sent: a prompt typed and then switched off stays behind, and
 * the relight tool sends the panel it is on and not the other two.
 */
export function directionToSend(draft: DirectionDraft): Direction {
  const { tool } = draft
  const typed = draft.prompt.trim()
  const references = tool.reference === 'none' ? [] : draft.references

  if (tool.kind === 'relight') {
    switch (draft.relightMode) {
      case 'presets':
        return { prompt: '', preset: draft.presetId, references: [] }
      case 'custom':
        return { prompt: lightPrompt(draft.light), preset: lightLabel(draft.light), references: [] }
      case 'prompt':
        return { prompt: typed, preset: null, references }
    }
  }

  const prompt = tool.prompt === 'none' || (tool.prompt === 'optional' && !draft.promptOn) ? '' : typed
  return { prompt, preset: draft.presetId, references }
}

export interface DirectionCheck {
  kind: Tool['kind']
  promptMode: Tool['prompt']
  /** Whether the tool offers presets at all, which changes the advice. */
  hasPresets: boolean
  relightMode: RelightMode
  /** What would be sent, from `directionToSend`. */
  direction: Pick<Direction, 'prompt' | 'preset'> & Partial<Pick<Direction, 'references'>>
  /** For a tool a seller runs only with a picture: what the picture is, as the catalog names it. */
  neededReference?: string | null
}

/**
 * What the edit still has to be told before a model can run it, as a line of
 * advice. Null when it has enough. A tool with presets (relight, camera,
 * angle) has an optional prompt only because a preset can stand in for it:
 * with neither, the model has nothing to do.
 */
export function missingDirection(check: DirectionCheck): string | null {
  const hasPrompt = check.direction.prompt !== ''
  const hasPreset = check.direction.preset !== null
  if (check.neededReference && (check.direction.references?.length ?? 0) === 0) return `Add a ${check.neededReference.toLowerCase()}.`
  if (check.kind === 'relight') {
    if (check.relightMode === 'presets') return hasPreset ? null : 'Pick a preset.'
    if (check.relightMode === 'prompt') return hasPrompt ? null : 'Describe the light.'
    return null
  }
  if (check.hasPresets && check.promptMode !== 'none') {
    return hasPrompt || hasPreset ? null : 'Pick a preset, or describe the change.'
  }
  if (check.promptMode === 'required') return hasPrompt ? null : 'Describe the change.'
  return null
}

/** The offer in use: the one chosen while a seller still lists it, otherwise the cheapest. Null when there is none. */
export function pickOffer(offers: readonly LiveOffer[], chosenId: string | null): LiveOffer | null {
  return offers.find((offer) => offer.id === chosenId) ?? offers[0] ?? null
}

/** The resolutions of an offer that have a price, smallest first. A seller that lists none has one rate with no name. */
export function pricedRates(offer: LiveOffer): LiveRate[] {
  return offer.rates.filter((rate) => rate.resolution !== '')
}

/**
 * The resolution to quote: the one chosen when this offer prices it, otherwise
 * the offer's cheapest. '' for a seller that lists no resolutions.
 */
export function pickResolution(offer: LiveOffer | null, chosen: string): string {
  if (!offer) return ''
  const rate =
    offer.rates.find((r) => r.resolution === chosen) ??
    offer.rates.find((r) => r.resolution === offer.defaultResolution) ??
    offer.rates[0]
  return rate ? rate.resolution : ''
}

/**
 * The price to show beside a model in the list: at the resolution in use when
 * the model has it, otherwise at the resolution choosing it would switch to.
 */
export function offerPriceLabel(offer: LiveOffer, resolution: string): string {
  const rate = offer.rates.find((r) => r.resolution === resolution)
  if (rate) return rate.label
  const fallback = offer.rates.find((r) => r.resolution === pickResolution(offer, resolution))
  if (!fallback) return ''
  return fallback.resolution === '' ? fallback.label : `${fallback.label} at ${fallback.resolution}`
}

/** The sellers' offers as rows of the model menu, in the order given (cheapest first). */
export function modelOptions(offers: readonly LiveOffer[], resolution: string): MenuOption[] {
  return offers.map((offer) => ({
    value: offer.id,
    label: offer.modelName,
    // The seller is who is paid, so each model is shown with whose it is.
    description: offer.sellerName,
    aside: offerPriceLabel(offer, resolution),
  }))
}

/**
 * The price for the price cell: the quote's own total, as the quote writes
 * it. A refused quote still has one when the edit could be priced: not enough
 * in the deposit, another edit running, or simply not live yet, which is how
 * a price is in view before a wallet is connected.
 */
export function priceToShow(quote: LiveQuoteResult): string | null {
  if (quote.ok) return quote.totalLabel
  if (quote.totalLabel !== undefined) return quote.totalLabel
  return quote.total === undefined ? null : priceWithExact(quote.total)
}

export interface PrimaryInput {
  /** What the button says when it can buy, from `buyLabel`. */
  buyLabel: string
  /** False for a tool no seller can run yet, whatever the wallet does. */
  wired: boolean
  /** Why the tool cannot make a real edit, from the live store. Shown for a tool that is not wired. */
  toolReason: string | null
  /** The one thing between the studio and live, or null when live. */
  blocker: LiveBlocker | null
  quote: LiveQuoteResult
  /** From `missingDirection`: what the edit still has to be told, or null. */
  missingDirection: string | null
  /** True from the press on Generate until the store answers. */
  starting: boolean
}

export interface PrimaryButton {
  /** 'blocked' is the disabled button. */
  action: 'connect' | 'switch-network' | 'add-funds' | 'generate' | 'blocked'
  label: string
  /** The exact total, shown after the label, when the button names an edit that has a price. */
  price: string | null
  /** The line under the button: why it is blocked, or what the deposit is short of. */
  message: string | null
  /** 'problem' when the line is a refusal to fix, 'note' when it only says what is still missing. */
  tone: 'note' | 'problem'
}

/**
 * Decide what the composer's one button does. Order matters: a tool no seller
 * can run says so before anything else; then whatever stands between the
 * studio and live, each with its own way out; then what the edit itself is
 * missing; money last, so funds are only asked for an edit that could run.
 */
export function primaryButton(input: PrimaryInput): PrimaryButton {
  const label = input.buyLabel
  const blocked = (price: string | null, message: string | null, tone: PrimaryButton['tone']): PrimaryButton => ({
    action: 'blocked',
    label,
    price,
    message,
    tone,
  })

  if (!input.wired) return blocked(null, input.toolReason ?? 'This tool is not connected to the network yet.', 'note')

  const quote = input.quote
  if (quote.ok) {
    if (input.missingDirection) return blocked(quote.totalLabel, input.missingDirection, 'note')
    if (input.starting) return { action: 'blocked', label: 'Starting…', price: quote.totalLabel, message: null, tone: 'note' }
    return { action: 'generate', label, price: quote.totalLabel, message: null, tone: 'note' }
  }

  if (quote.reason === 'not-live') {
    if (input.blocker === 'no-wallet') return { action: 'connect', label: 'Connect wallet', price: null, message: null, tone: 'note' }
    if (input.blocker === 'wrong-network') {
      return {
        action: 'switch-network',
        label: 'Switch to Base',
        price: null,
        message: 'Your wallet is on another network. Real edits are paid on Base.',
        tone: 'note',
      }
    }
    // Still starting is a wait; anything else is in the way until the user deals with it.
    return blocked(null, quote.text, input.blocker === 'starting' ? 'note' : 'problem')
  }

  const price = quote.total === undefined ? null : priceWithExact(quote.total)

  if (quote.reason === 'not-enough-free') {
    if (input.missingDirection) return blocked(price, input.missingDirection, 'note')
    // Without an amount the deposit is still being read: there is nothing to add yet.
    if (quote.shortBy === undefined) return blocked(price, quote.text, 'note')
    return { action: 'add-funds', label: 'Add funds', price: null, message: quote.text, tone: 'note' }
  }

  return blocked(price, quote.text, quote.reason === 'no-range' ? 'note' : 'problem')
}

/** What the button's actions reach: the wallet's connect window, the wallet itself, the funding window, and the edit. */
export interface PrimaryPorts {
  requestConnect: () => void
  switchToBase: () => void
  /** Opens the funding window knowing how much the edit is short, in USDC base units. */
  openFunding: (shortBy?: bigint) => void
  /** Starts the edit at exactly the quote the button showed. */
  generate: (quote: LiveQuote) => void
}

/**
 * Carry out a press of the button. Only 'generate' can lead to a payment, and
 * only with the quote whose price the button showed; a blocked button does
 * nothing even if a press reaches it.
 */
export function pressPrimary(button: PrimaryButton, quote: LiveQuoteResult, ports: PrimaryPorts): void {
  switch (button.action) {
    case 'connect':
      ports.requestConnect()
      return
    case 'switch-network':
      ports.switchToBase()
      return
    case 'add-funds':
      if (!quote.ok) ports.openFunding(quote.shortBy)
      return
    case 'generate':
      if (quote.ok) ports.generate(quote)
      return
    case 'blocked':
      return
  }
}

/**
 * The request for a real edit, from the quote the user agreed to: that
 * quote's seller and resolution, so what starts is what was priced. The
 * sellers' models take words and the video (an upscaler, the video alone),
 * so no settings or painted area are sent, and a picture only for a tool
 * that is nothing without one, which is sent the first.
 */
export function editRequest(
  kind: EditKind,
  range: TimeRange,
  direction: Pick<Direction, 'prompt' | 'preset'> & Partial<Pick<Direction, 'references'>>,
  quote: LiveQuote,
): EditRequest {
  return {
    kind,
    range,
    prompt: direction.prompt,
    preset: direction.preset,
    references: needsReference(kind) ? (direction.references ?? []).slice(0, 1) : [],
    settings: [],
    mask: [],
    modelId: quote.offer.id,
    resolution: quote.resolution,
  }
}
