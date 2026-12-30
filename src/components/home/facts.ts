/*
  What the home page says, worked out from what is known and from nothing
  else: which button the payment card shows, what it says about the network,
  which six models it lists and what it prints on each. Pure, so the choices
  are tested without a page.
*/
import type { ModelFamily, ModelKind } from '../../network/modelFamilies'

/** The one thing the payment card's button does. */
export type FundingAction = 'connect' | 'fund' | 'edit'

export interface FundingFacts {
  /** A real wallet is connected. */
  connected: boolean
  /** The deposit has been read from the chain at least once. */
  known: boolean
  /** Deposit free to spend, in USDC base units; null until read. */
  free: bigint | null
}

/**
 * What stands between this person and a first edit: a wallet, then a deposit,
 * then nothing. While the deposit is still being read it is not called empty:
 * "Add funds" is only said of a deposit known to hold nothing.
 */
export function fundingAction({ connected, known, free }: FundingFacts): FundingAction {
  if (!connected) return 'connect'
  if (known && free === 0n) return 'fund'
  return 'edit'
}

export const FUNDING_LABELS: Record<FundingAction, string> = {
  connect: 'Connect wallet',
  fund: 'Add funds',
  edit: 'Start editing',
}

/**
 * The word about the network on the payment card: only that it could not be
 * reached. Nothing while it is being asked, and nothing once it has answered.
 */
export function networkNote(status: 'idle' | 'checking' | 'ready' | 'error'): string | null {
  return status === 'error' ? 'Network not reachable' : null
}

/** How many families of each kind the home page lists. */
export const FAMILIES_PER_KIND = 3

/**
 * The models on the home page: the most offered video families, then the
 * most offered image families. `families` comes most offered first (see
 * `collapseFamilies`), so this only takes from the front of each kind.
 */
export function pickFamilies(families: readonly ModelFamily[], perKind = FAMILIES_PER_KIND): ModelFamily[] {
  const first = (kind: ModelKind) => families.filter((family) => family.kind === kind).slice(0, perKind)
  return [...first('video'), ...first('image')]
}

/**
 * The badge on a model's card, or null. Facts only: "Free" when the network
 * has a usable offer at no charge for it (the caller says which families do),
 * otherwise the largest picture it makes. Never a word of praise.
 */
export function familyBadge(family: ModelFamily, freeFamilies: ReadonlySet<string> = NO_FAMILIES): string | null {
  if (freeFamilies.has(family.name)) return 'Free'
  return family.topResolution
}

const NO_FAMILIES: ReadonlySet<string> = new Set()

/**
 * One short line of fact for a model's card. The words that matter most come
 * first, because the card cuts the line off where it runs out of room.
 */
export function familyFact(family: ModelFamily): string {
  if (family.kind === 'image') return family.fromImage ? 'Image · from text · edits yours' : 'Image · from text'
  const from = family.fromText && family.fromImage ? 'text or image' : family.fromImage ? 'image' : 'text'
  return family.maxSeconds === null ? `Video · ${from}` : `Video · up to ${family.maxSeconds}s · ${from}`
}

/** What a tool's card says about making real edits with it. */
export type ToolBadge = 'live' | 'no-seller' | 'soon'

export interface ToolFacts {
  /** The tool is connected to the network at all (it is on the live allow-list). */
  wired: boolean
  /** It can make a real edit right now. */
  available: boolean
  /** The studio is in live mode, so "not available" means the network has no offer, not that no wallet is connected. */
  live: boolean
}

/**
 * "Live" for a tool that makes real edits over the network, "Soon" for one
 * that does not yet. A connected tool stays "Live" before a wallet connects:
 * what is missing then is the wallet, not the tool. Once live, a connected
 * tool with no seller offering it says so.
 */
export function toolBadge({ wired, available, live }: ToolFacts): ToolBadge {
  if (!wired) return 'soon'
  if (live && !available) return 'no-seller'
  return 'live'
}

export const TOOL_BADGE_WORDS: Record<ToolBadge, string> = { live: 'Live', 'no-seller': 'No seller now', soon: 'Soon' }
