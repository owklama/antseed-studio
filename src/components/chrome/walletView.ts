/**
 * What the wallet button, the account popover and the funding window say, worked
 * out from the live store's facts. Pure, so every state is tested without a
 * wallet, a chain or a browser.
 */
import type { LiveAction, LiveBlocker, LiveJob, LiveState, PayFrom } from '../../live'
import { SET_IN_APP, shortAddress, type FundingPlan, type Step } from '../../network/funding'
import { amountText, exact } from '../../network/usdc'

/* ---------- the button on the bar ---------- */

/** The dot on the pill: green only while every edit is real. */
export type Dot = 'live' | 'starting' | 'attention'

export type WalletButton =
  | { kind: 'connect'; label: string }
  | {
      kind: 'account'
      address: string
      dot: Dot
      /** True when the one thing in the way is the wallet's network, which a button on the bar fixes. */
      switchToBase: boolean
      /** The tooltip: the exact free amount when live, the blocker otherwise. */
      title: string
    }

type ButtonFacts = Pick<LiveState, 'mode' | 'blocker' | 'blockerText'> & { wallet: Pick<LiveState['wallet'], 'status' | 'address'> }

export function walletButton(live: ButtonFacts, exactFree: string | null): WalletButton {
  const { wallet } = live
  if (wallet.status !== 'connected' || !wallet.address) {
    // After a reload the wallet is asked whether it is still connected; the button says so instead of offering to connect again.
    return { kind: 'connect', label: wallet.status === 'reconnecting' || wallet.status === 'connecting' ? 'Connecting…' : 'Connect wallet' }
  }
  if (live.mode === 'live') {
    return {
      kind: 'account',
      address: wallet.address,
      dot: 'live',
      switchToBase: false,
      title: exactFree ? `${exactFree} free in the deposit` : 'Reading the deposit…',
    }
  }
  return {
    kind: 'account',
    address: wallet.address,
    dot: live.blocker === 'starting' ? 'starting' : 'attention',
    switchToBase: live.blocker === 'wrong-network',
    title: live.blockerText ?? 'Not connected to the network yet.',
  }
}

/** What the user can press about a blocker: nothing for most of them. */
export function blockerAction(blocker: LiveBlocker | null): 'switch' | 'retry' | null {
  if (blocker === 'wrong-network') return 'switch'
  // Asking the relay again is also how a connection that failed to open is tried again.
  if (blocker === 'relay-unreachable' || blocker === 'client-error') return 'retry'
  return null
}

/* ---------- amounts ---------- */

const CENT = 10_000n

/** Up to the next whole cent: 159250 → 160000. A top-up must never fall short of what it is for. */
export function ceilToCent(baseUnits: bigint): bigint {
  return ((baseUnits + CENT - 1n) / CENT) * CENT
}

export interface PrefillFacts {
  /** What the deposit is short by for the thing the user tried, or null. */
  need: bigint | null
  /** Free plus held in the deposit, or null while unread. */
  deposited: bigint | null
  /** The smallest first deposit the contract takes, or null while unread. */
  minFirstDeposit: bigint | null
}

/**
 * What the amount field starts with: the need rounded up to the cent, raised
 * to the smallest first deposit while the deposit is empty. Empty when there
 * is nothing to suggest.
 */
export function prefillAmount({ need, deposited, minFirstDeposit }: PrefillFacts): string {
  const floor = deposited === 0n ? (minFirstDeposit ?? 0n) : 0n
  const wanted = need === null || need <= 0n ? 0n : ceilToCent(need)
  const amount = wanted > floor ? wanted : floor
  return amount > 0n ? amountText(amount) : ''
}

/** True once the deposit has grown by what was missing when the window opened. */
export function needCovered(need: bigint | null, freeAtOpen: bigint | null, free: bigint | null): boolean {
  if (need === null || free === null) return false
  return free >= (freeAtOpen ?? 0n) + need
}

/** ETH for a details row, cut (not rounded) to five places: enough to see whether a fee can be paid. */
export function ethLabel(wei: bigint | null): string {
  if (wei === null) return '…'
  if (wei === 0n) return '0 ETH'
  const scaled = wei / 10_000_000_000_000n
  if (scaled === 0n) return 'under 0.00001 ETH'
  const fraction = (scaled % 100_000n).toString().padStart(5, '0').replace(/0+$/, '')
  return `${scaled / 100_000n}${fraction ? `.${fraction}` : ''} ETH`
}

/** ETH for a tight row: four decimal places, rounded down. The exact figure belongs in a tooltip. */
export function ethShort(wei: bigint | null): string {
  if (wei === null) return '…'
  if (wei === 0n) return '0 ETH'
  const scaled = wei / 100_000_000_000_000n
  if (scaled === 0n) return '<0.0001 ETH'
  const fraction = (scaled % 10_000n).toString().padStart(4, '0').replace(/0+$/, '')
  return `${scaled / 10_000n}${fraction ? `.${fraction}` : ''} ETH`
}

export function usdcLabel(baseUnits: bigint | null): string {
  return baseUnits === null ? '…' : exact(baseUnits)
}

/* ---------- the funding steps ---------- */

export type FundingStepId = 'set-operator' | 'approve' | 'deposit'

export interface StepView {
  id: FundingStepId
  /** The words on the step, and on its button while it is the one to press. */
  label: string
  /** One line on what the step does. */
  note: string
  state: Step['state']
  /** True for the one step whose button shows. */
  current: boolean
  /** True while the wallet is being asked to confirm this step. */
  busy: boolean
  /** Why the step cannot go yet. Null when it can, when it is done, or when the step above already says the same. */
  reason: string | null
  /** The step's transaction, once it is on the chain in this sitting. */
  link: string | null
}

export interface StepFacts {
  plan: FundingPlan
  /** The typed amount, or null when nothing valid is typed. */
  amount: bigint | null
  wallet: string | null
  busy: LiveAction | null
  links: Partial<Record<LiveAction, string>>
}

/** The three steps in order. At most one is `current`: the plan only ever leaves one ready. */
export function fundingSteps({ plan, amount, wallet, busy, links }: StepFacts): StepView[] {
  const sum = amount === null ? null : exact(amount)
  const rows: { id: FundingStepId; label: string; note: string; step: Step }[] = [
    {
      id: 'set-operator',
      label: 'Let this wallet withdraw',
      note: wallet
        ? `One time. Makes ${shortAddress(wallet)} the only wallet that can take the deposit out.`
        : 'One time. Makes your wallet the only one that can take the deposit out.',
      step: plan.setOperator,
    },
    {
      id: 'approve',
      label: sum ? `Allow ${sum}` : 'Allow the amount',
      note: 'Lets the deposit contract take exactly this much from the wallet, and no more.',
      step: plan.approve,
    },
    {
      id: 'deposit',
      label: sum ? `Deposit ${sum}` : 'Deposit the amount',
      note: 'Moves it into the deposit the studio pays sellers from.',
      step: plan.deposit,
    },
  ]
  const current = rows.find((row) => row.step.state === 'ready')?.id ?? null
  let above: string | null = null
  return rows.map(({ id, label, note, step }) => {
    const reason = step.state === 'blocked' ? step.reason : null
    const repeated = reason !== null && reason === above
    above = reason
    return {
      id,
      label,
      note,
      state: step.state,
      current: id === current,
      busy: busy === id,
      reason: repeated ? null : reason,
      link: links[id] ?? null,
    }
  })
}

/* ---------- withdrawing ---------- */

export interface WithdrawFacts {
  plan: Pick<FundingPlan, 'operator' | 'withdrawable'>
  /** The typed amount, or null when nothing valid is typed. */
  amount: bigint | null
  wallet: { address: string | null; onBase: boolean; eth: bigint | null }
  buyer: { free: bigint | null; operator: string | null }
  /** True when the deposit is the Antseed app's: only the app can name the wallet that may withdraw. */
  keyElsewhere?: boolean
}

export type WithdrawCheck = { ok: true; amount: bigint; wallet: string } | { ok: false; reason: string }

/** Whether the withdraw button may be pressed, or the one reason it may not. */
export function withdrawCheck({ plan, amount, wallet, buyer, keyElsewhere = false }: WithdrawFacts): WithdrawCheck {
  const no = (reason: string): WithdrawCheck => ({ ok: false, reason })
  if (!wallet.address) return no('Connect a wallet first.')
  if (!wallet.onBase) return no('Switch the wallet to Base.')
  if (buyer.free === null) return no('Reading the deposit…')
  if (plan.operator === 'unset') return no(keyElsewhere ? `No wallet has been allowed to withdraw yet. ${SET_IN_APP}.` : 'No wallet has been allowed to withdraw yet. The first step under Add funds sets that up.')
  if (plan.operator === 'another-wallet') {
    const other = buyer.operator ? ` (${shortAddress(buyer.operator)})` : ''
    return no(`Another wallet${other} is the only one that can withdraw this deposit. Connect that wallet.`)
  }
  if (buyer.free === 0n) return no('Nothing is free to withdraw.')
  if (amount === null) return no('Enter an amount in USDC.')
  if (amount > plan.withdrawable) return no(`Only ${exact(buyer.free)} is free to withdraw.`)
  if (wallet.eth === 0n) return no('This wallet has no ETH on Base to pay the network fee.')
  return { ok: true, amount, wallet: wallet.address }
}

/** The withdraw button: the exact amount and where it goes. Never rounded, since this is money leaving the deposit. */
export function withdrawLabel(amount: bigint | null, wallet: string | null): string {
  if (amount === null || !wallet) return 'Withdraw'
  return `Withdraw ${exact(amount)} to ${shortAddress(wallet)}`
}

/**
 * Whether the deposit can be left for a new one: another wallet holds the right
 * to withdraw it, and it is read and empty, so nothing is left behind.
 */
export function canStartNewBuyer(operator: FundingPlan['operator'], buyer: { known: boolean; free: bigint | null; held: bigint | null }): boolean {
  return operator === 'another-wallet' && buyer.known && buyer.free === 0n && buyer.held === 0n
}

/** Who can take the deposit out. */
export function withdrawRightsLine(operator: FundingPlan['operator'], operatorAddress: string | null): string {
  if (operator === 'this-wallet') return 'The connected wallet is the only one that can withdraw from it.'
  if (operator === 'another-wallet') {
    return `Another wallet${operatorAddress ? ` (${shortAddress(operatorAddress)})` : ''} is the only one that can withdraw from it.`
  }
  return 'No wallet can withdraw from it yet. Adding funds sets that up first.'
}

/* ---------- the account popover ---------- */

/** How many dots the deposit's meter has. */
export const DEPOSIT_DOTS = 33

/**
 * How many of the meter's dots are lit: the free share of the deposit (free
 * against held). It never reads as all free while something is held, nor as
 * nothing free while something is. Zero while the deposit is unread or empty.
 */
export function depositDots(free: bigint | null, held: bigint | null, count = DEPOSIT_DOTS): number {
  if (free === null || held === null || free <= 0n) return 0
  if (held <= 0n) return count
  const lit = Number((free * BigInt(count) * 2n + (free + held)) / ((free + held) * 2n))
  return Math.min(count - 1, Math.max(1, lit))
}

/** The free share of the deposit, 0 to 1, for the ring round the avatar. */
export function freeShare(free: bigint | null, held: bigint | null): number {
  return depositDots(free, held, 1000) / 1000
}

/** Two colours drawn from an address, the same every time, for its avatar. */
export function avatarColors(address: string | null): [string, string] {
  const hex = (address ?? '').replace(/^0x/i, '').padEnd(8, '0')
  // Antseed's greens: each wallet gets its own pair between lime and teal, so two wallets still look apart.
  const first = 120 + (parseInt(hex.slice(0, 4), 16) % 50)
  const second = 150 + (parseInt(hex.slice(4, 8), 16) % 45)
  return [`hsl(${first} 90% 62%)`, `hsl(${second} 85% 30%)`]
}

/**
 * What the help beside "Deposit" says: what the deposit is, what held means,
 * who can take it out, and not to send funds to the spending address.
 */
export function depositHelp(operator: FundingPlan['operator'], operatorAddress: string | null, payFrom: PayFrom = 'studio'): string[] {
  return [
    payFrom === 'app'
      ? 'The deposit of the Antseed app on this computer. The app pays sellers from it; the studio holds no key for it. Held is the price of work a seller has not collected yet.'
      : 'What the studio pays sellers from. Held is the price of work a seller has not collected yet.',
    withdrawRightsLine(operator, operatorAddress).replace('from it', 'from the deposit'),
  ]
}

export interface PayFromOption {
  value: PayFrom
  label: string
  disabled?: boolean
  title?: string
}

/** What each side of the choice says on hover. */
export const STUDIO_BALANCE_TITLE = 'Pay from the deposit kept in this browser'
export const APP_TITLE = 'Pay from your Antseed app balance while the app is open'
/** What the app's side says on hover while the app is closed. */
export const APP_CLOSED_TITLE = 'Open the Antseed app to pay from its balance'

/**
 * The two deposits that can pay, as the popover names them. While the app is
 * not running its side says so in its own words and cannot be picked; it
 * comes back by itself when the app is opened.
 */
export function payFromOptions(appFound: boolean): PayFromOption[] {
  return [
    { value: 'studio', label: 'Studio balance', title: STUDIO_BALANCE_TITLE },
    appFound ? { value: 'app', label: 'Antseed app', title: APP_TITLE } : { value: 'app', label: 'Antseed app closed', disabled: true, title: APP_CLOSED_TITLE },
  ]
}

/**
 * Whether the popover shows the choice of what pays: where the app can be
 * reached, is the one chosen, or has been found on this computer before. So
 * somebody who pays from the app does not lose sight of the choice on a day
 * the app is closed, and a studio that has never seen the app shows nothing.
 */
export function payFromOffered(payFrom: PayFrom, appFound: boolean, appSeen = false): boolean {
  return appFound || appSeen || payFrom === 'app'
}

/* ---------- transactions ---------- */

const TX_NAMES: Partial<Record<LiveAction, string>> = {
  'set-operator': 'Withdrawal rights',
  approve: 'Allowance',
  deposit: 'Deposit',
  withdraw: 'Withdrawal',
}

/** "Deposit", "Withdrawal": what a transaction was, for its link. */
export function txName(action: LiveAction): string {
  return TX_NAMES[action] ?? 'Transaction'
}

/* ---------- the running edit ---------- */

export interface JobIndicator {
  text: string
  /** `attention` when the user has to answer something before any new edit can start. */
  tone: 'working' | 'paused' | 'attention'
}

const JOB_TEXT: Partial<Record<LiveJob['phase'], JobIndicator>> = {
  preparing: { text: 'Editing · preparing the cut', tone: 'working' },
  uploading: { text: 'Editing · sending to the seller', tone: 'working' },
  queued: { text: 'Editing · in the seller’s queue', tone: 'working' },
  processing: { text: 'Editing · the seller is working', tone: 'working' },
  downloading: { text: 'Editing · downloading the result', tone: 'working' },
  kept: { text: 'Edit paused', tone: 'paused' },
  'price-check': { text: 'Price changed · answer needed', tone: 'attention' },
  'no-answer': { text: 'No answer from the seller', tone: 'attention' },
}

/** The words beside the pill while an edit is open. Nothing once it has ended: the timeline shows how. */
export function jobIndicator(job: Pick<LiveJob, 'phase'> | null): JobIndicator | null {
  return job ? (JOB_TEXT[job.phase] ?? null) : null
}
