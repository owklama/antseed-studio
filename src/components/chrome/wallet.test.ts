import { readFileSync } from 'node:fs'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveBuyer, LiveJob, LiveState, LiveWallet } from '../../live'
import type { FundingPlan } from '../../network/funding'
import type { StudioState } from '../../studio/store'
import type { EditLayer } from '../../studio/types'

/*
  The wallet's end of the top bar, rendered to markup in each of its states.
  Server rendering reads a zustand store's initial state, so each hook is
  swapped for one that reads the current state. The live store here is the
  real one, never started: it has no wallet, no chain and no network behind
  it, so nothing in this file can prompt a wallet or send anything.
*/
vi.mock('../../studio/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../studio/store')>()
  const useStudio = Object.assign(<T>(selector: (state: StudioState) => T) => selector(actual.useStudio.getState()), actual.useStudio)
  return { ...actual, useStudio }
})

vi.mock('../../live', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../live')>()
  const useLive = Object.assign(<T>(selector: (state: LiveState) => T) => selector(actual.useLive.getState()), actual.useLive)
  return { ...actual, useLive }
})

vi.mock('../../app/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/ui')>()
  type UiState = ReturnType<typeof actual.useUi.getState>
  const useUi = Object.assign(<T>(selector: (state: UiState) => T) => selector(actual.useUi.getState()), actual.useUi)
  return { ...actual, useUi }
})

vi.mock('../../app/page', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/page')>()
  type PageState = ReturnType<typeof actual.usePage.getState>
  const usePage = Object.assign(<T>(selector: (state: PageState) => T) => selector(actual.usePage.getState()), actual.usePage)
  return { ...actual, usePage }
})

// The connect window is RainbowKit's. Its hook is a stand-in that opens nothing; the rest of the package (the live
// layer builds its wallet list from it) is the real one.
vi.mock('@rainbow-me/rainbowkit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@rainbow-me/rainbowkit')>()
  return { ...actual, useConnectModal: () => ({ openConnectModal: undefined, connectModalOpen: false }) }
})

const { useStudio } = await import('../../studio/store')
const { useLive, balanceView } = await import('../../live')
const { useUi } = await import('../../app/ui')
const { usePage } = await import('../../app/page')
const { WalletControl, Notices } = await import('./WalletControl')
const { AccountPanel } = await import('./AccountPanel')
const { FundingWindow, Done } = await import('./FundingWindow')
const { FundingSteps } = await import('./FundingSteps')
const { RunningEdit } = await import('./RunningEdit')
const { openRunningEdit } = await import('./openRunningEdit')
const { TopBar } = await import('./TopBar')
const view = await import('./walletView')

const WALLET = '0xa11c000000000000000000000000000000000b0b'
const OTHER = '0x2222000000000000000000000000000000009999'
const BUYER = '0x1111000000000000000000000000000000007777'
const TX = 'https://basescan.org/tx/0xabc'

const wallet = (patch: Partial<LiveWallet> = {}): LiveWallet => ({
  status: 'connected',
  address: WALLET,
  chainId: 8453,
  onBase: true,
  walletName: 'MetaMask',
  usdc: 5_000_000n,
  eth: 1_200_000_000_000_000n,
  allowance: 0n,
  ...patch,
})

const buyer = (patch: Partial<LiveBuyer> = {}): LiveBuyer => ({
  address: BUYER,
  free: 840_750n,
  held: 159_250n,
  operator: WALLET,
  creditLimit: 500_000_000n,
  minFirstDeposit: 1_000_000n,
  known: true,
  ...patch,
})

const job = (phase: LiveJob['phase'], layerId: string | null = 'edit_1'): LiveJob => ({
  layerId,
  phase,
  jobId: 'job_1',
  sellerName: 'A seller',
  modelName: 'A model',
  quotedUsdc: 159_250n,
  acceptedUsdc: null,
  prepared: 0,
  bytes: 0,
  sellerStatus: null,
  log: [],
  failure: null,
  startedAt: 0,
})

const pristine = useLive.getState()
const live = (patch: Partial<LiveState>) => useLive.setState(patch)
/** A wallet connected on Base with the buyer open and sellers found. */
const goLive = (patch: Partial<LiveState> = {}) => live({ mode: 'live', blocker: null, blockerText: null, wallet: wallet(), buyer: buyer(), ...patch })
/** A wallet connected, with one thing in the way of live. */
const blocked = (blocker: LiveState['blocker'], blockerText: string, patch: Partial<LiveState> = {}) =>
  live({ mode: 'demo', blocker, blockerText, wallet: wallet(), buyer: buyer(), ...patch })

const sample = { id: 'edit_demo_1' } as EditLayer
const real = { id: 'edit_1', live: { phase: 'delivered', priceUsdc: '159250' } } as EditLayer

const render = <P extends object>(component: ComponentType<P>, props?: P) => renderToStaticMarkup(createElement(component, props as P))
const control = () => render(WalletControl)
const nothing = () => {}

beforeEach(() => {
  useLive.setState(pristine)
  useStudio.setState({ layers: [], past: [], selectedLayerId: null })
  useUi.setState({ fundingOpen: false, fundingNeed: null, connectRequests: 0 })
  usePage.getState().goTo('edit')
})

describe('the wallet button', () => {
  it('offers to connect when no wallet is connected, and shows no balance', () => {
    const html = control()
    expect(html).toMatch(/>Connect wallet<\/button>/)
    expect(html).not.toContain('$')
    expect(html).not.toContain('Switch to Base')
  })

  it('says it is connecting while the wallet is asked whether it is still connected', () => {
    live({ wallet: wallet({ status: 'reconnecting', address: null, chainId: null, onBase: false }) })
    expect(control()).toMatch(/>Connecting…<\/button>/)
  })

  it('asks for Base when the wallet is on another network, and still shows the account', () => {
    blocked('wrong-network', 'Switch the wallet to Base.', { wallet: wallet({ chainId: 1, onBase: false }) })
    const html = control()
    expect(html).toMatch(/>Switch to Base<\/button>/)
    expect(html).toContain('aria-haspopup="dialog"')
    expect(html).toContain('title="Switch the wallet to Base."')
    expect(html).toContain('bg-amber-400')
    expect(html).not.toMatch(/>Connect wallet<\/button>/)
  })

  it('says to confirm in the wallet while the switch is being asked for', () => {
    blocked('wrong-network', 'Switch the wallet to Base.', { wallet: wallet({ chainId: 1, onBase: false }), busy: 'switch-network' })
    expect(control()).toMatch(/<button[^>]*disabled=""[^>]*>Confirm in your wallet…<\/button>/)
  })

  it('shows the wallet’s colours, the free deposit rounded down, the exact figure on hover and a green dot when live', () => {
    goLive()
    const html = control()
    expect(html).toContain('>$0.84<')
    expect(html).toContain('title="0.84075 USDC free in the deposit"')
    // The address is in the popover; the button carries the wallet's colours and no more words.
    expect(html).not.toContain('0xa11c…0b0b')
    expect(html).toContain('linear-gradient(135deg')
    expect(html).toMatch(/<span class="[^"]*rounded-full border-2 border-bench bg-seed"/)
    expect(html).toContain('Live.')
    expect(html).not.toContain('Switch to Base')
  })

  it('shows a waiting dot and why while the network is still being reached', () => {
    blocked('starting', 'Looking for sellers…')
    const html = control()
    expect(html).toContain('title="Looking for sellers…"')
    expect(html).not.toMatch(/<span class="size-2 rounded-full bg-seed"/)
    expect(html).toContain('>$0.84<')
  })

  it('shows "…" rather than a figure until the deposit has been read', () => {
    blocked('starting', 'Connecting to the network…', { buyer: buyer({ free: null, held: null, known: false }) })
    const html = control()
    expect(html).toContain('>…<')
    expect(html).not.toContain('$')
  })

  it('never shows the pretend wallet, even if the old demo state says one is connected', () => {
    useStudio.setState({ wallet: { connected: true, address: '0x7a3F9c2E41b8D06f5A1e94C7bD3028f6E5c1A9d4', balanceUsd: 12 } } as never)
    const html = control()
    expect(html).toMatch(/>Connect wallet<\/button>/)
    expect(html).not.toContain('$12')
    expect(html).not.toContain('0x7a3F')
  })

  it('works out each state from the facts alone', () => {
    const facts = (patch: Partial<LiveState>) => ({ ...pristine, wallet: wallet(), ...patch })
    expect(view.walletButton(pristine, null)).toEqual({ kind: 'connect', label: 'Connect wallet' })
    expect(view.walletButton(facts({ mode: 'live', blocker: null, blockerText: null }), null)).toMatchObject({ dot: 'live', title: 'Reading the deposit…' })
    for (const blocker of ['other-tab', 'relay-unreachable', 'client-error', 'wrong-network'] as const) {
      const state = view.walletButton(facts({ blocker, blockerText: 'Why.' }), '1.0 USDC')
      expect(state, blocker).toMatchObject({ kind: 'account', dot: 'attention', title: 'Why.', switchToBase: blocker === 'wrong-network' })
    }
    expect(view.walletButton(facts({ blocker: 'starting', blockerText: 'Looking for sellers…' }), null)).toMatchObject({ dot: 'starting' })
    expect(view.blockerAction('wrong-network')).toBe('switch')
    expect(view.blockerAction('relay-unreachable')).toBe('retry')
    expect(view.blockerAction('client-error')).toBe('retry')
    expect(view.blockerAction('other-tab')).toBeNull()
    expect(view.blockerAction('starting')).toBeNull()
    expect(view.blockerAction('no-wallet')).toBeNull()
  })
})

describe('the account popover', () => {
  const panel = (patch: Partial<LiveState> = {}, operator: FundingPlan['operator'] = 'this-wallet') => {
    const state = { ...pristine, mode: 'live' as const, blocker: null, blockerText: null, wallet: wallet(), buyer: buyer(), ...patch }
    return render(AccountPanel, {
      titleId: 't',
      mode: state.mode,
      blocker: state.blocker,
      blockerText: state.blockerText,
      wallet: state.wallet,
      buyer: state.buyer,
      balance: balanceView({ wallet: { connected: false, address: null, balanceUsd: 0 }, spentUsd: 0, layers: [] }, state),
      operator,
      busy: state.busy,
      error: state.error,
      lastTx: state.lastTx,
      onAddFunds: nothing,
      onWithdraw: nothing,
      onNewBuyer: nothing,
      onAssets: nothing,
      onDisconnect: nothing,
      onSwitch: nothing,
      onRetry: nothing,
      onDismissError: nothing,
    })
  }

  it('shows who is connected, the deposit to the exact unit with what is held, and what the wallet holds', () => {
    const html = panel()
    expect(html).toMatch(/<h2 id="t" title="0xa11c000000000000000000000000000000000b0b"[^>]*>0xa11c…0b0b<\/h2>/)
    expect(html).toContain('MetaMask')
    expect(html).toMatch(/>Live on <\/span>Base<\/span>/)
    expect(html).toMatch(/<p class="[^"]*font-display[^"]*">0\.84075 USDC<\/p>/)
    expect(html).toMatch(/<span[^>]*>0\.15925 USDC<\/span> held for work in progress/)
    expect(html).toContain('5.0 USDC')
    expect(html).toContain('0.0012 ETH')
    // In a tight row ETH is cut to four places; the exact figure is the tooltip.
    expect(view.ethShort(1_030_000_000_000_000n)).toBe('0.001 ETH')
    expect(view.ethShort(1_234_567_000_000_000n)).toBe('0.0012 ETH')
    expect(view.ethShort(50_000_000_000n)).toBe('<0.0001 ETH')
    expect(view.ethShort(0n)).toBe('0 ETH')
    expect(view.ethShort(null)).toBe('…')
    expect(html).toContain('aria-label="Copy wallet address"')
    // Short enough to take in: one figure for the deposit, no spending address to send funds to by mistake, no notes.
    expect(html).not.toContain('$0.84')
    expect(html).not.toContain('Spending address')
    expect(html).not.toContain('0x1111…7777')
    expect(html).not.toContain('can withdraw')
    expect(html.split('0.84075 USDC').length - 1).toBe(1)
    // The help is a bubble that is in the page only while the question mark is pointed at, focused or pressed.
    expect(html).toContain('aria-label="About the deposit"')
    expect(html).not.toContain('role="tooltip"')
    expect(html).not.toContain('aria-expanded')
  })

  it('offers add funds, withdraw, assets and disconnect, with disconnect last', () => {
    const html = panel()
    expect(html).toMatch(/<button[^>]*rounded-full[^>]*><svg[^>]*>.*?<\/svg>Add funds<\/button>/)
    expect(html).toMatch(/>Withdraw<\/button>/)
    expect(html).not.toMatch(/disabled=""[^>]*>Withdraw<\/button>/)
    // Nothing free, nothing to withdraw: the button keeps its place and cannot be pressed. No line about what is held.
    const empty = panel({ buyer: buyer({ free: 0n, held: 0n }) })
    expect(empty).toMatch(/disabled=""[^>]*>Withdraw<\/button>/)
    // Nor while the deposit is still being read.
    expect(panel({ buyer: buyer({ known: false }) })).toMatch(/disabled=""[^>]*>Withdraw<\/button>/)
    expect(empty).not.toContain('held')
    expect(empty).toMatch(/<\/svg>Add funds<\/button>/)
    expect(html).toMatch(/<\/svg>Assets<\/button>/)
    expect(html).toMatch(/<\/svg>Disconnect<\/button><\/div><\/div>$/)
    expect(html).not.toContain('Last transaction')
  })

  it('links the last transaction', () => {
    const html = panel({ lastTx: { hash: '0xabc', action: 'deposit', url: TX, amount: 1_000_000n } })
    expect(html).toMatch(new RegExp(`<a href="${TX}" target="_blank" rel="noreferrer"[^>]*><svg.*?</svg>Last transaction: deposit</a>`))
  })

  it('lights the meter by the free share of the deposit', () => {
    const lit = (html: string) => html.split('rounded-full bg-seed"').length - 1 - (html.includes('size-1.5 shrink-0 rounded-full bg-seed"') ? 1 : 0)
    expect(view.DEPOSIT_DOTS).toBe(33)
    // 0.84075 free of 1.00: 27.7 of 33 dots.
    expect(view.depositDots(840_750n, 159_250n)).toBe(28)
    expect(lit(panel())).toBe(28)
    expect(view.depositDots(1_000_000n, 0n)).toBe(33)
    expect(view.depositDots(0n, 1_000_000n)).toBe(0)
    expect(view.depositDots(0n, 0n)).toBe(0)
    expect(view.depositDots(null, null)).toBe(0)
    // Never all lit while something is held, never dark while something is free.
    expect(view.depositDots(999_999n, 1n)).toBe(32)
    expect(view.depositDots(1n, 999_999n)).toBe(1)
    expect(view.freeShare(500_000n, 500_000n)).toBe(0.5)
  })

  it('draws the same avatar for the same address, and another for another', () => {
    expect(view.avatarColors(WALLET)).toEqual(view.avatarColors(WALLET))
    expect(view.avatarColors(WALLET)).not.toEqual(view.avatarColors(OTHER))
    expect(view.avatarColors(null)[0]).toMatch(/^hsl\(/)
  })

  it('keeps in the help what the deposit is, what held means and who can withdraw, in two short lines', () => {
    expect(view.depositHelp('this-wallet', WALLET)).toEqual([
      'What the studio pays sellers from. Held is the price of work a seller has not collected yet.',
      'The connected wallet is the only one that can withdraw from the deposit.',
    ])
    expect(view.depositHelp('unset', null)[1]).toBe('No wallet can withdraw from the deposit yet. Adding funds sets that up first.')
  })

  it('says in plain view who can withdraw only when another wallet stands in the way', () => {
    expect(panel()).not.toContain('can withdraw from it')
    // Not set up yet is no warning: adding funds does it, and the help says so.
    expect(panel({ buyer: buyer({ operator: null }) }, 'unset')).not.toContain('can withdraw')
    expect(panel({ buyer: buyer({ operator: OTHER }) }, 'another-wallet')).toContain(
      'Another wallet (0x2222…9999) is the only one that can withdraw from it.',
    )
  })

  it('says why the studio is not live, with the one thing to press when there is one', () => {
    const relay = panel({ mode: 'demo', blocker: 'relay-unreachable', blockerText: 'The relay did not answer.' })
    expect(relay).toContain('The relay did not answer.')
    expect(relay).toMatch(/>Try again<\/button>/)
    expect(relay).toContain('Not live')

    const client = panel({ mode: 'demo', blocker: 'client-error', blockerText: 'The connection to the network could not be opened.' })
    expect(client).toMatch(/>Try again<\/button>/)

    const network = panel({ mode: 'demo', blocker: 'wrong-network', blockerText: 'Switch the wallet to Base.' })
    expect(network).toMatch(/>Switch to Base<\/button>/)

    const tab = panel({ mode: 'demo', blocker: 'other-tab', blockerText: 'The studio is open in another tab. Close that tab, then reload this one.' })
    expect(tab).toContain('The studio is open in another tab.')
    expect(tab).not.toContain('Try again')
    expect(tab).not.toContain('Switch to Base')

    const starting = panel({ mode: 'demo', blocker: 'starting', blockerText: 'Looking for sellers…' })
    // A moment that passes by itself adds nothing to the menu: the badge says it, with the detail on hover.
    expect(starting).toMatch(/title="Looking for sellers…"[^>]*><span[^>]*>Connecting…<\/span>/)
    expect(starting).not.toContain('role="status"')
    expect(starting).not.toContain('Not live')
    expect(starting).not.toContain('Try again')
  })

  it('shows the last failure as one line that can be dismissed', () => {
    const html = panel({ error: 'Cancelled in the wallet. Nothing was sent.' })
    expect(html).toMatch(/role="alert"[^>]*>.*Cancelled in the wallet\. Nothing was sent\./)
    expect(html).toContain('aria-label="Dismiss"')
  })

  it('formats what the wallet holds without rounding up', () => {
    expect(view.ethLabel(null)).toBe('…')
    expect(view.ethLabel(0n)).toBe('0 ETH')
    expect(view.ethLabel(1n)).toBe('under 0.00001 ETH')
    expect(view.ethLabel(1_999_999_999_999_999_999n)).toBe('1.99999 ETH')
    expect(view.ethLabel(2_000_000_000_000_000_000n)).toBe('2 ETH')
    expect(view.usdcLabel(null)).toBe('…')
    expect(view.usdcLabel(840_750n)).toBe('0.84075 USDC')
  })
})

describe('the amount a need suggests', () => {
  it('rounds the need up to the cent', () => {
    expect(view.ceilToCent(159_250n)).toBe(160_000n)
    expect(view.ceilToCent(160_000n)).toBe(160_000n)
    expect(view.ceilToCent(1n)).toBe(10_000n)
    expect(view.prefillAmount({ need: 159_250n, deposited: 840_750n, minFirstDeposit: 1_000_000n })).toBe('0.16')
  })

  it('raises it to the smallest first deposit while the deposit is empty', () => {
    expect(view.prefillAmount({ need: 159_250n, deposited: 0n, minFirstDeposit: 1_000_000n })).toBe('1.00')
    expect(view.prefillAmount({ need: 2_345_678n, deposited: 0n, minFirstDeposit: 1_000_000n })).toBe('2.35')
    // With no need, an empty deposit still starts at the least the contract takes.
    expect(view.prefillAmount({ need: null, deposited: 0n, minFirstDeposit: 1_000_000n })).toBe('1.00')
  })

  it('suggests nothing when there is no need and the deposit is not empty, or not read yet', () => {
    expect(view.prefillAmount({ need: null, deposited: 840_750n, minFirstDeposit: 1_000_000n })).toBe('')
    expect(view.prefillAmount({ need: null, deposited: null, minFirstDeposit: null })).toBe('')
    expect(view.prefillAmount({ need: 159_250n, deposited: null, minFirstDeposit: 1_000_000n })).toBe('0.16')
  })

  it('counts the need as covered once the deposit has grown by it', () => {
    expect(view.needCovered(159_250n, 0n, 1_000_000n)).toBe(true)
    expect(view.needCovered(159_250n, 840_750n, 900_000n)).toBe(false)
    expect(view.needCovered(159_250n, 840_750n, 1_000_000n)).toBe(true)
    expect(view.needCovered(null, 0n, 1_000_000n)).toBe(false)
    expect(view.needCovered(159_250n, 0n, null)).toBe(false)
  })
})

describe('the funding steps', () => {
  const plan = (patch: Partial<FundingPlan>): FundingPlan => ({
    operator: 'this-wallet',
    setOperator: { state: 'done' },
    approve: { state: 'ready' },
    deposit: { state: 'blocked', reason: 'Approve the amount first' },
    withdrawable: 0n,
    ...patch,
  })
  const steps = (patch: Partial<FundingPlan>, more: Partial<Parameters<typeof view.fundingSteps>[0]> = {}) =>
    view.fundingSteps({ plan: plan(patch), amount: 1_000_000n, wallet: WALLET, busy: null, links: {}, ...more })
  const markup = (list: ReturnType<typeof steps>, locked = false) => render(FundingSteps, { steps: list, locked, onStep: nothing })
  const row = (html: string, id: string) => html.slice(html.indexOf(`data-step="${id}"`)).split('</li>')[0]

  it('names each step for what the wallet will be asked, with the exact amount', () => {
    expect(steps({}).map((step) => step.label)).toEqual(['Let this wallet withdraw', 'Allow 1.0 USDC', 'Deposit 1.0 USDC'])
    expect(steps({}, { amount: 159_250n }).map((step) => step.label).slice(1)).toEqual(['Allow 0.15925 USDC', 'Deposit 0.15925 USDC'])
    expect(steps({}, { amount: null }).map((step) => step.label).slice(1)).toEqual(['Allow the amount', 'Deposit the amount'])
    expect(steps({})[0].note).toContain('0xa11c…0b0b')
  })

  it('makes exactly one step the current action', () => {
    const first = steps({
      operator: 'unset',
      setOperator: { state: 'ready' },
      approve: { state: 'blocked', reason: 'First let this wallet withdraw, so a deposit can always come back' },
      deposit: { state: 'blocked', reason: 'First let this wallet withdraw, so a deposit can always come back' },
    })
    expect(first.map((step) => step.current)).toEqual([true, false, false])
    expect(steps({}).map((step) => step.current)).toEqual([false, true, false])
    const last = steps({ approve: { state: 'done' }, deposit: { state: 'ready' } })
    expect(last.map((step) => step.current)).toEqual([false, false, true])
    expect(last.map((step) => step.state)).toEqual(['done', 'done', 'ready'])
  })

  it('draws the current step as the one button, and the others as words', () => {
    const html = markup(steps({}))
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toMatch(/<button[^>]*>Allow 1\.0 USDC<\/button>/)
    expect(row(html, 'set-operator')).toContain('Done')
    expect(row(html, 'set-operator')).toContain('data-state="done"')
    expect(row(html, 'deposit')).toContain('data-state="blocked"')
    expect(row(html, 'deposit')).toContain('Approve the amount first')
    expect(row(html, 'deposit')).not.toContain('<button')
  })

  it('says to confirm in the wallet while a step is being asked for, and lets nothing else start', () => {
    const html = markup(steps({}, { busy: 'approve' }), true)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Confirm in your wallet…<\/button>/)
    expect(html).not.toContain('>Allow 1.0 USDC</button>')
    // Another action in flight locks the button without changing its words.
    const waiting = markup(steps({}, { busy: 'refresh' }), true)
    expect(waiting).toMatch(/<button[^>]*disabled=""[^>]*>Allow 1\.0 USDC<\/button>/)
  })

  it('shows a blocked step’s reason once, not again on the step under it', () => {
    const reason = 'This wallet holds 0.5 USDC on Base'
    const list = steps({ approve: { state: 'blocked', reason }, deposit: { state: 'blocked', reason } })
    expect(list.map((step) => step.reason)).toEqual([null, reason, null])
    expect(list.every((step) => !step.current)).toBe(true)
    const html = markup(list)
    expect(html.split(reason)).toHaveLength(2)
    expect(html).not.toContain('<button')
  })

  it('shows the reason of the first step when another wallet holds the right to withdraw', () => {
    const list = steps({
      operator: 'another-wallet',
      setOperator: { state: 'blocked', reason: 'Another wallet (0x2222…9999) is the one allowed to withdraw this buyer’s funds. Connect that wallet.' },
      approve: { state: 'blocked', reason: 'Deposits are off: the funds could only be withdrawn by another wallet' },
      deposit: { state: 'blocked', reason: 'Deposits are off: the funds could only be withdrawn by another wallet' },
    })
    expect(list.map((step) => step.reason !== null)).toEqual([true, true, false])
  })

  it('links each step that went through in this sitting', () => {
    const list = steps({ approve: { state: 'done' }, deposit: { state: 'ready' } }, { links: { 'set-operator': `${TX}1`, approve: `${TX}2` } })
    expect(list.map((step) => step.link)).toEqual([`${TX}1`, `${TX}2`, null])
    const html = markup(list)
    expect(row(html, 'approve')).toContain(`<a href="${TX}2" target="_blank" rel="noreferrer"`)
    expect(row(html, 'deposit')).not.toContain('View transaction')
  })
})

describe('the funding window', () => {
  const open = (need: bigint | null = null) => useUi.setState({ fundingOpen: true, fundingNeed: need })
  const funding = (which: 'add' | 'withdraw' = 'add') => render(FundingWindow, { view: which, onView: nothing, onClose: nothing })
  const typed = (html: string) => /<input[^>]*value="([^"]*)"/.exec(html)?.[1]

  it('draws nothing inside while it is shut', () => {
    goLive()
    expect(funding()).not.toContain('<input')
  })

  it('says what a need is for and starts the amount at it, rounded up to the cent', () => {
    goLive()
    open(159_250n)
    const html = funding()
    expect(html).toContain('The deposit is 0.15925 USDC short for what you just tried.')
    expect(typed(html)).toBe('0.16')
    // What the wallet holds is a figure beside the label, with a press for all of it.
    expect(html).toMatch(/<span>Balance<\/span><span[^>]*>5\.00<\/span><button[^>]*>Max<\/button>/)
  })

  it('starts an empty deposit at the smallest first deposit', () => {
    goLive({ buyer: buyer({ free: 0n, held: 0n, operator: null }) })
    open(159_250n)
    expect(typed(funding())).toBe('1.00')
  })

  it('starts with letting this wallet withdraw when no wallet can yet', () => {
    goLive({ buyer: buyer({ free: 0n, held: 0n, operator: null }) })
    open()
    const html = funding()
    expect(html.match(/<button[^>]*bg-seed[^>]*>/g)).toHaveLength(1)
    expect(html).toMatch(/>Let this wallet withdraw<\/button>/)
    expect(html).toContain('First let this wallet withdraw, so a deposit can always come back')
    expect(html).not.toContain('Only this wallet can withdraw')
  })

  it('then allows the exact amount, then deposits it', () => {
    goLive()
    open(1_000_000n)
    const allow = funding()
    expect(allow).toMatch(/>Allow 1\.0 USDC<\/button>/)
    expect(allow).not.toMatch(/>Deposit 1\.0 USDC<\/button>/)
    expect(allow).toContain('Approve the amount first')
    expect(allow).toContain('Only this wallet can withdraw')

    goLive({ wallet: wallet({ allowance: 1_000_000n }) })
    const deposit = funding()
    expect(deposit).toMatch(/>Deposit 1\.0 USDC<\/button>/)
    expect(deposit).not.toMatch(/>Allow 1\.0 USDC<\/button>/)
  })

  it('says to confirm in the wallet while the deposit is being asked for', () => {
    goLive({ wallet: wallet({ allowance: 1_000_000n }), busy: 'deposit' })
    open(1_000_000n)
    const html = funding()
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Confirm in your wallet…<\/button>/)
    expect(html).toMatch(/<input[^>]*disabled=""/)
  })

  it('returns to the step after a cancelled prompt, saying nothing was sent', () => {
    goLive({ wallet: wallet({ allowance: 1_000_000n }), error: 'Cancelled in the wallet. Nothing was sent.' })
    open(1_000_000n)
    const html = funding()
    expect(html).toContain('Cancelled in the wallet. Nothing was sent.')
    expect(html).toContain('aria-label="Dismiss"')
    expect(html).toMatch(/<button type="button" class="[^"]*bg-seed[^"]*">Deposit 1\.0 USDC<\/button>/)
  })

  it('shows why a step cannot go: more than the wallet holds, or nothing typed', () => {
    goLive({ wallet: wallet({ usdc: 500_000n }) })
    open(1_000_000n)
    expect(funding()).toContain('This wallet holds 0.5 USDC on Base')

    goLive()
    open()
    const empty = funding()
    expect(typed(empty)).toBe('')
    expect(empty.split('Enter an amount in USDC')).toHaveLength(2)
    expect(empty).not.toMatch(/<button[^>]*bg-seed[^>]*>/)
  })

  it('asks for a wallet or for Base in place of the steps', () => {
    open()
    const none = funding()
    expect(none).toContain('Connect a wallet first.')
    expect(none).toMatch(/>Connect wallet<\/button>/)
    expect(none).not.toContain('Let this wallet withdraw')

    blocked('wrong-network', 'Switch the wallet to Base.', { wallet: wallet({ chainId: 1, onBase: false }) })
    const wrong = funding()
    expect(wrong).toMatch(/>Switch to Base<\/button>/)
    expect(wrong).not.toContain('Let this wallet withdraw')
  })

  it('judges nothing until the wallet and the deposit have been read', () => {
    goLive({ wallet: wallet({ usdc: null, eth: null, allowance: null }) })
    open(1_000_000n)
    const html = funding()
    expect(html).toContain('Reading the wallet and the deposit from Base…')
    expect(html).toMatch(/>Read again<\/button>/)
    // Unread balances count as zero in the plan; none of that is said.
    expect(html).not.toContain('$0.00')
    expect(html).not.toContain('Let this wallet withdraw')
  })

  it('withdraws all that is free by default, with the exact amount and where it goes on the button', () => {
    goLive()
    open()
    const html = funding('withdraw')
    expect(typed(html)).toBe('0.84075')
    expect(html).toMatch(/>Withdraw 0\.84075 USDC to 0xa11c…0b0b<\/button>/)
    // Rounded up to the cent it would promise more than there is.
    expect(html).not.toContain('$0.85')
    expect(html).toMatch(/<span>Available<\/span><span[^>]*>0\.84075<\/span><button[^>]*>Max<\/button>/)
    expect(html).toContain('0.15925 USDC is held and cannot be withdrawn')
  })

  it('offers the same quick amounts on the way out, and only those that are free', () => {
    const quick = (html: string, amount: string) => new RegExp(`<button[^>]*>${amount.replace('.', '\\.')}</button>`).exec(html)?.[0] ?? ''
    goLive({ buyer: buyer({ free: 7_745_478n }) })
    open()
    const html = funding('withdraw')
    for (const amount of ['1.00', '5.00', '10.00', '25.00']) expect(quick(html, amount)).not.toBe('')
    expect(quick(html, '1.00')).not.toContain('disabled=""')
    expect(quick(html, '5.00')).not.toContain('disabled=""')
    // More than is free could only be refused.
    expect(quick(html, '10.00')).toContain('disabled=""')
    expect(quick(html, '25.00')).toContain('disabled=""')
  })

  it('says to confirm in the wallet while the withdrawal is being asked for', () => {
    goLive({ busy: 'withdraw' })
    open()
    expect(funding('withdraw')).toMatch(/<button[^>]*disabled=""[^>]*>Confirm in your wallet…<\/button>/)
  })

  it('keeps the withdraw button shut with the reason when this wallet may not withdraw', () => {
    goLive({ buyer: buyer({ operator: OTHER }) })
    open()
    const html = funding('withdraw')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Withdraw 0\.84075 USDC to 0xa11c…0b0b<\/button>/)
    expect(html).toContain('Another wallet (0x2222…9999) is the only one that can withdraw this deposit. Connect that wallet.')
  })

  it('checks a withdrawal before the button opens', () => {
    const facts = (patch: Partial<Parameters<typeof view.withdrawCheck>[0]> = {}) => ({
      plan: { operator: 'this-wallet' as const, withdrawable: 840_750n },
      amount: 840_750n,
      wallet: { address: WALLET, onBase: true, eth: 1n },
      buyer: { free: 840_750n, operator: WALLET },
      ...patch,
    })
    const reason = (patch: Partial<Parameters<typeof view.withdrawCheck>[0]>) => {
      const check = view.withdrawCheck(facts(patch))
      return check.ok ? null : check.reason
    }
    expect(view.withdrawCheck(facts())).toEqual({ ok: true, amount: 840_750n, wallet: WALLET })
    expect(reason({ wallet: { address: null, onBase: false, eth: null } })).toBe('Connect a wallet first.')
    expect(reason({ wallet: { address: WALLET, onBase: false, eth: 1n } })).toBe('Switch the wallet to Base.')
    expect(reason({ buyer: { free: null, operator: null } })).toBe('Reading the deposit…')
    expect(reason({ plan: { operator: 'unset', withdrawable: 0n }, buyer: { free: 840_750n, operator: null } })).toContain('No wallet has been allowed to withdraw yet.')
    // The Antseed app's deposit: the studio has no step that sets it up, so it does not point at one.
    expect(reason({ plan: { operator: 'unset', withdrawable: 0n }, buyer: { free: 840_750n, operator: null }, keyElsewhere: true })).toBe(
      'No wallet has been allowed to withdraw yet. Set this wallet as the authorized wallet in the Antseed app first.',
    )
    expect(reason({ buyer: { free: 0n, operator: WALLET }, plan: { operator: 'this-wallet', withdrawable: 0n } })).toBe('Nothing is free to withdraw.')
    expect(reason({ amount: null })).toBe('Enter an amount in USDC.')
    expect(reason({ amount: 840_751n })).toBe('Only 0.84075 USDC is free to withdraw.')
    expect(reason({ wallet: { address: WALLET, onBase: true, eth: 0n } })).toBe('This wallet has no ETH on Base to pay the network fee.')
  })

  it('labels a withdrawal exactly, never rounded', () => {
    expect(view.withdrawLabel(840_750n, WALLET)).toBe('Withdraw 0.84075 USDC to 0xa11c…0b0b')
    expect(view.withdrawLabel(1n, WALLET)).toBe('Withdraw 0.000001 USDC to 0xa11c…0b0b')
    expect(view.withdrawLabel(null, WALLET)).toBe('Withdraw')
  })

  it('shows what a deposit left behind, with its link and a way out', () => {
    const html = render(Done, {
      title: 'Deposited',
      note: 'That covers what you tried. Press its button again to go ahead: nothing was started for you.',
      facts: [
        { label: 'Amount', value: '1.00 USDC' },
        { label: 'Free in the deposit', value: '1.84075 USDC' },
      ],
      link: TX,
      again: 'Add more',
      onAgain: nothing,
      onClose: nothing,
    })
    expect(html).toContain('Deposited')
    expect(html).toMatch(/Free in the deposit<\/dt><dd[^>]*>1\.84075 USDC<\/dd>/)
    expect(html).toContain('That covers what you tried.')
    expect(html).toContain(`<a href="${TX}"`)
    expect(html).toMatch(/>Done<\/button>/)
    expect(html).toMatch(/>Add more<\/button>/)
  })
})

describe('the running edit', () => {
  const indicator = (phase: LiveJob['phase'] | null) => {
    live({ job: phase === null ? null : job(phase) })
    return render(RunningEdit)
  }

  it('is not drawn without an edit, or once it has ended', () => {
    expect(indicator(null)).toBe('')
    expect(indicator('delivered')).toBe('')
    expect(indicator('failed')).toBe('')
  })

  it('says the edit is running, in each phase of the work', () => {
    expect(indicator('preparing')).toContain('Editing · preparing the cut')
    expect(indicator('uploading')).toContain('Editing · sending to the seller')
    expect(indicator('queued')).toContain('Editing · in the seller’s queue')
    expect(indicator('processing')).toContain('Editing · the seller is working')
    expect(indicator('downloading')).toContain('Editing · downloading the result')
    for (const phase of ['preparing', 'uploading', 'queued', 'processing', 'downloading'] as const) {
      expect(indicator(phase), phase).toContain('data-tone="working"')
    }
  })

  it('is quiet for a paused edit and asks for attention when an answer is needed', () => {
    expect(indicator('kept')).toContain('Edit paused')
    expect(indicator('kept')).toContain('data-tone="paused"')
    expect(indicator('price-check')).toContain('Price changed · answer needed')
    expect(indicator('price-check')).toContain('data-tone="attention"')
    expect(indicator('no-answer')).toContain('No answer from the seller')
    expect(indicator('no-answer')).toContain('data-tone="attention"')
  })

  it('sits beside the wallet in the bar', () => {
    goLive({ job: job('processing') })
    const html = control()
    expect(html.indexOf('Editing · the seller is working')).toBeGreaterThan(-1)
    expect(html.indexOf('Editing · the seller is working')).toBeLessThan(html.indexOf('aria-haspopup="dialog"'))
  })

  it('goes to the editor and selects the edit’s strip when pressed', () => {
    useStudio.setState({ layers: [real] })
    usePage.getState().goTo('image')
    live({ job: job('processing', 'edit_1') })
    openRunningEdit()
    expect(usePage.getState().page).toBe('edit')
    expect(useStudio.getState().selectedLayerId).toBe('edit_1')
  })

  it('still goes to the editor for an edit whose strip is unknown', () => {
    usePage.getState().goTo('assets')
    live({ job: job('no-answer', null) })
    openRunningEdit()
    expect(usePage.getState().page).toBe('edit')
    expect(useStudio.getState().selectedLayerId).toBeNull()
  })
})

describe('the top bar', () => {
  it('has no sample project marker, even with sample edits on the timeline', () => {
    useStudio.setState({ layers: [sample] })
    const html = render(TopBar)
    expect(html).not.toContain('Sample project')
    expect(html).not.toContain('Demo mode')
    expect(html).toContain('>Connect wallet</button>')
  })
})

describe('the notices under the wallet', () => {
  const removal = { id: 'step_9', label: 'Removed sample edits', at: 0, before: {} }

  it('says once where the sample edits went, while undo would still bring them back', () => {
    goLive()
    useStudio.setState({ past: [removal] } as never)
    expect(control()).toContain('Sample edits removed. Undo brings them back.')

    // Another step on top: undo would no longer bring the samples back.
    useStudio.setState({ past: [removal, { ...removal, id: 'step_10', label: 'Relight' }] } as never)
    expect(control()).not.toContain('Sample edits removed.')

    useStudio.setState({ past: [] })
    expect(control()).not.toContain('Sample edits removed.')
  })

  it('shows a failure under the pill while the popover is shut, and leaves it to the funding window while that is open', () => {
    goLive({ error: 'The balances could not be read from Base: timeout' })
    expect(control()).toMatch(/role="alert"[^>]*>.*The balances could not be read from Base: timeout/)

    useUi.setState({ fundingOpen: true })
    expect(control().split('The balances could not be read from Base: timeout')).toHaveLength(2)
  })

  it('draws nothing when there is nothing to say', () => {
    expect(render(Notices, { error: null, samplesRemoved: false, onDismissError: nothing, onDismissSamples: nothing })).toBe('')
  })
})

describe('what replaced the demo wallet', () => {
  const MINE = [
    'WalletControl.tsx',
    'AccountPanel.tsx',
    'FundingWindow.tsx',
    'FundingSteps.tsx',
    'RunningEdit.tsx',
    'openRunningEdit.ts',
    'TopBar.tsx',
    'walletParts.tsx',
    'walletView.ts',
  ]
  const source = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

  it('never touches the pretend wallet, its balance or its actions', () => {
    for (const name of MINE) {
      const text = source(name)
      for (const word of ['connectWallet', 'disconnectWallet', 'addFunds', 'addEdit', 'DEMO_BALANCE_USD', 'balanceUsd', 'spentUsd', 'DemoWallet', 'formatUsd']) {
        expect(text.includes(word), `${name} mentions ${word}`).toBe(false)
      }
    }
  })

  it('reads the account from the live store, never from the page’s wallet object', () => {
    for (const name of MINE) expect(source(name).includes('window.ethereum'), name).toBe(false)
  })

  it('spells the brand Antseed', () => {
    for (const name of MINE) expect(source(name).includes('AntSeed'), name).toBe(false)
  })

  it('says nothing about demo funds anywhere in the bar', () => {
    goLive()
    const html = render(TopBar)
    for (const words of ['demo wallet', 'demo funds', 'pretend', 'Demo mode']) expect(html.includes(words), words).toBe(false)
  })
})

describe('leaving a deposit another wallet holds', () => {
  it('is offered only for an empty deposit that is read and belongs to another wallet', () => {
    const empty = { known: true, free: 0n, held: 0n }
    expect(view.canStartNewBuyer('another-wallet', empty)).toBe(true)
    expect(view.canStartNewBuyer('this-wallet', empty)).toBe(false)
    expect(view.canStartNewBuyer('unset', empty)).toBe(false)
    expect(view.canStartNewBuyer('another-wallet', { ...empty, free: 1n })).toBe(false)
    expect(view.canStartNewBuyer('another-wallet', { ...empty, held: 1n })).toBe(false)
    expect(view.canStartNewBuyer('another-wallet', { known: false, free: 0n, held: 0n })).toBe(false)
  })

  it('puts the way out in the popover only then', () => {
    const OTHER_WALLET = '0x2222222222222222222222222222222222229999'
    const shown = (free: bigint) => {
      const state = { ...pristine, mode: 'live' as const, wallet: wallet(), buyer: buyer({ operator: OTHER_WALLET, free, held: 0n }) }
      return render(AccountPanel, {
        titleId: 't',
        mode: state.mode,
        blocker: null,
        blockerText: null,
        wallet: state.wallet,
        buyer: state.buyer,
        balance: balanceView({ wallet: { connected: false, address: null, balanceUsd: 0 }, spentUsd: 0, layers: [] }, state),
        operator: 'another-wallet',
        busy: null,
        error: null,
        lastTx: null,
        onAddFunds: nothing,
        onWithdraw: nothing,
        onNewBuyer: nothing,
        onAssets: nothing,
        onDisconnect: nothing,
        onSwitch: nothing,
        onRetry: nothing,
        onDismissError: nothing,
      })
    }
    expect(shown(0n)).toContain('Use this wallet')
    expect(shown(5n)).not.toContain('Use this wallet')
  })
})

describe('the choice of what pays', () => {
  it('is offered only where the Antseed app was found, or is already the one chosen', () => {
    expect(view.payFromOffered('studio', false)).toBe(false)
    expect(view.payFromOffered('studio', true)).toBe(true)
    expect(view.payFromOffered('app', false)).toBe(true)
  })

  it('stays in view with the app closed once the app has been found on this computer', () => {
    expect(view.payFromOffered('studio', false, true)).toBe(true)
    expect(view.payFromOffered('studio', false, false)).toBe(false)
  })

  it('names the two deposits, the studio balance first', () => {
    expect(view.payFromOptions(true)).toEqual([
      { value: 'studio', label: 'Studio balance', title: view.STUDIO_BALANCE_TITLE },
      { value: 'app', label: 'Antseed app', title: view.APP_TITLE },
    ])
  })

  it("says the app is closed on the app's own side, which cannot be picked until it is open", () => {
    expect(view.payFromOptions(false)[1]).toEqual({ value: 'app', label: 'Antseed app closed', disabled: true, title: view.APP_CLOSED_TITLE })
    expect(view.payFromOptions(false)[0]).toEqual({ value: 'studio', label: 'Studio balance', title: view.STUDIO_BALANCE_TITLE })
  })

  it("says whose deposit it is in the deposit's help", () => {
    expect(view.depositHelp('this-wallet', null, 'app')[0]).toContain('The deposit of the Antseed app on this computer')
    expect(view.depositHelp('this-wallet', null)[0]).toContain('What the studio pays sellers from')
  })
})
