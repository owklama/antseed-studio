import { ArrowUpRight, CircleHelp, Images, LogOut, Plus, Settings, Wallet, type LucideIcon } from 'lucide-react'
import { Ant } from './Ant'
import { useId, useState, type ReactNode } from 'react'
import type { BalanceView, LiveAction, LiveBlocker, LiveBuyer, LiveMode, LiveState, LiveWallet, PayFrom } from '../../live'
import { shortAddress, type FundingPlan } from '../../network/funding'
import { Button } from '../../ui/Button'
import { Segmented } from '../../ui/Segmented'
import { CopyButton, ErrorLine } from './walletParts'
import {
  DEPOSIT_DOTS,
  avatarColors,
  blockerAction,
  payFromOptions,
  canStartNewBuyer,
  depositDots,
  depositHelp,
  ethLabel, ethShort,
  freeShare,
  txName,
  usdcLabel,
  withdrawRightsLine,
} from './walletView'
import { Badge } from '../../ui/Badge'
import { BaseMark } from '../../ui/BaseMark'

export interface AccountPanelProps {
  titleId: string
  mode: LiveMode
  blocker: LiveBlocker | null
  blockerText: string | null
  wallet: LiveWallet
  buyer: LiveBuyer
  balance: BalanceView
  /** Who can take the deposit out. */
  operator: FundingPlan['operator']
  busy: LiveAction | null
  error: string | null
  lastTx: LiveState['lastTx']
  /** Which deposit pays. Left out, the studio's own. */
  payFrom?: PayFrom
  /** True when the choice of what pays is offered: the Antseed app was found on this computer, or is the one chosen. */
  payFromOffered?: boolean
  /** True while the choice cannot change: the buyer is opening, or another action is under way. */
  payFromLocked?: boolean
  /** True while the Antseed app answers on this computer. Left out, it is taken to. */
  appFound?: boolean
  onPayFrom?: (source: PayFrom) => void
  onAddFunds: () => void
  onWithdraw: () => void
  /** Leave a deposit another wallet holds for a new one of this wallet's. */
  onNewBuyer: () => void
  onAssets: () => void
  /** Opens the settings window. Left out, the menu has no such row. */
  onSettings?: () => void
  onDisconnect: () => void
  onSwitch: () => void
  onRetry: () => void
  onDismissError: () => void
}

/**
 * What is in the wallet's popover: who is connected, the deposit the studio
 * spends from with the ways in and out, then a short list of the rest. It only
 * shows facts read from the chain; nothing here is pretend. Amounts that can
 * be withdrawn are exact, never rounded.
 */
export function AccountPanel(props: AccountPanelProps) {
  const { mode, blocker, blockerText, wallet, buyer, balance, operator, busy, error, lastTx, payFrom = 'studio' } = props
  const action = blockerAction(blocker)
  const lit = depositDots(balance.freeUsdc, balance.heldUsdc)

  return (
    <div className="flex flex-col gap-3 p-3 text-sm text-ink-2">
      <div className="relative flex items-center gap-3 overflow-hidden rounded-card border border-seed/15 bg-linear-to-br from-seed/12 via-white/4 to-white/2 p-3 shadow-[inset_0_1px_0_rgb(61_255_162/0.12)]">
        {/* Antseed's green behind the avatar, and its ant large and faint across the far side. */}
        <span aria-hidden="true" className="pointer-events-none absolute -top-10 -left-8 size-32 rounded-full bg-seed opacity-20 blur-2xl" />
        <Ant className="pointer-events-none absolute -right-3 -bottom-7 size-28 rotate-12 text-white opacity-[0.06]" />
        <Avatar address={wallet.address} share={freeShare(balance.freeUsdc, balance.heldUsdc)} />
        <div className="relative min-w-0 flex-1">
          <h2 id={props.titleId} title={wallet.address ?? undefined} className="tnum truncate font-display text-[1.0625rem] leading-6 font-semibold tracking-[-0.01em] text-ink">
            {wallet.address ? shortAddress(wallet.address) : (wallet.walletName ?? 'Wallet')}
          </h2>
          <p className="mt-1 flex items-center gap-2 text-xs leading-4">
            {mode === 'live' ? (
              // The network's own mark and name, quietly: the ring round the avatar and the pill's dot already say it is live.
              <Badge tone="plain" size="md" className="gap-1.5 pl-1">
                <BaseMark />
                <span className="sr-only">Live on </span>Base
              </Badge>
            ) : (
              // While the buyer is opening the badge says so itself, so nothing is added to the menu and taken away again a moment later.
              <span title={blocker === 'starting' ? (blockerText ?? undefined) : undefined} className="inline-flex h-6 shrink-0 items-center">
                <Badge tone="plain" size="md">{blocker === 'starting' ? 'Connecting…' : 'Not live'}</Badge>
              </span>
            )}
            {wallet.walletName ? <span className="truncate text-ink-3">{wallet.walletName}</span> : null}
          </p>
        </div>
        {wallet.address ? (
          <span className="relative">
            <CopyButton value={wallet.address} label="Copy wallet address" />
          </span>
        ) : null}
      </div>

      {mode !== 'live' && blockerText && blocker !== 'starting' ? (
        <div role="status" className="flex items-center gap-3 rounded-ctl bg-amber-400/10 px-3 py-2.5 text-[0.8125rem] text-amber-200">
          <p className="min-w-0 flex-1">{blockerText}</p>
          {action === 'switch' ? (
            <Button size="sm" variant="primary" shape="pill" disabled={busy !== null} onClick={props.onSwitch}>
              {busy === 'switch-network' ? 'Confirm in your wallet…' : 'Switch to Base'}
            </Button>
          ) : action === 'retry' ? (
            <Button size="sm" shape="pill" disabled={busy !== null} onClick={props.onRetry}>
              Try again
            </Button>
          ) : null}
        </div>
      ) : null}

      {error ? <ErrorLine text={error} onDismiss={props.onDismissError} /> : null}

      {props.payFromOffered ? (
        <div className="flex">
          <Segmented label="Pay from" size="sm" fill value={payFrom} options={payFromOptions(props.appFound ?? true)} onChange={(next) => (props.payFromLocked ? undefined : props.onPayFrom?.(next))} />
        </div>
      ) : null}

      <section aria-label="Deposit" className="rounded-card bg-raised p-4">
        <DepositHead help={depositHelp(operator, buyer.operator, payFrom)} />
        <p className="tnum mt-1 font-display text-[1.75rem] leading-9 font-semibold tracking-[-0.02em] text-ink">{balance.exactLabel ?? '…'}</p>
        <div className="mt-3 flex justify-between" aria-hidden="true">
          {Array.from({ length: DEPOSIT_DOTS }, (_, i) => (
            <span key={i} className={`size-1.5 rounded-full ${i < lit ? 'bg-seed' : 'bg-white/10'}`} />
          ))}
        </div>
        {/* Only while something is held: an empty line says nothing. */}
        {balance.heldUsdc !== null && balance.heldUsdc > 0n ? (
          <p className="tnum mt-2.5 text-[0.8125rem] text-ink-3">
            <span className="text-ink-2">{usdcLabel(balance.heldUsdc)}</span> held for work in progress
          </p>
        ) : null}
        {/* Said only when it stands in the way: another wallet holds the right to withdraw. */}
        {operator === 'another-wallet' ? <p className="mt-2.5 text-[0.8125rem] text-amber-200">{withdrawRightsLine(operator, buyer.operator)}</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" shape="pill" className="flex-1" onClick={props.onAddFunds}>
            <Plus size={16} aria-hidden="true" />
            Add funds
          </Button>
          {/* Always there, so the row keeps its shape while a deposit is read and when it is empty. */}
          <Button shape="pill" className="flex-1 bg-white/10 enabled:hover:bg-white/15" disabled={balance.freeUsdc === null || balance.freeUsdc <= 0n} onClick={props.onWithdraw}>
            Withdraw
          </Button>
          {payFrom === 'studio' && canStartNewBuyer(operator, buyer) ? (
            // On a row of its own: three pills side by side are wider than the menu.
            <Button shape="pill" className="basis-full bg-white/10 enabled:hover:bg-white/15" disabled={busy !== null} onClick={props.onNewBuyer}>
              {busy === 'new-buyer' ? 'Switching…' : 'Use this wallet'}
            </Button>
          ) : null}
        </div>
      </section>

      <div className="flex flex-col">
        <dl className="contents">
          <ListRow icon={Wallet} label="In wallet">
            <span className={BALANCE}>{usdcLabel(wallet.usdc)}</span>
            <span title={`${ethLabel(wallet.eth)}, for network fees`} className={`${BALANCE} text-ink-2`}>
              {ethShort(wallet.eth)}
            </span>
          </ListRow>
        </dl>

        <button type="button" onClick={props.onAssets} className={MENU_ROW}>
          <Images size={16} className="shrink-0 text-ink-3" aria-hidden="true" />
          Assets
        </button>
        {props.onSettings ? (
          <button type="button" onClick={props.onSettings} className={MENU_ROW}>
            <Settings size={16} className="shrink-0 text-ink-3" aria-hidden="true" />
            Settings
          </button>
        ) : null}
        {lastTx ? (
          <a href={lastTx.url} target="_blank" rel="noreferrer" className={MENU_ROW}>
            <ArrowUpRight size={16} className="shrink-0 text-ink-3" aria-hidden="true" />
            {`Last transaction: ${txName(lastTx.action).toLowerCase()}`}
          </a>
        ) : null}
        <div className="my-1.5 border-t border-white/5" />
        <button type="button" disabled={busy !== null} onClick={props.onDisconnect} className={`${MENU_ROW} disabled:opacity-40`}>
          <LogOut size={16} className="shrink-0 text-ink-3" aria-hidden="true" />
          {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}
        </button>
      </div>
    </div>
  )
}

/** A row of the plain list that can be pressed. */
const MENU_ROW = 'flex h-8 items-center gap-2.5 rounded-[8px] px-2 text-left text-sm text-ink-2 transition-colors hover:bg-raised hover:text-ink'

/** A disc coloured from the address, inside a ring that shows how much of the deposit is free. */
function Avatar({ address, share }: { address: string | null; share: number }) {
  const [from, to] = avatarColors(address)
  const radius = 19
  const around = 2 * Math.PI * radius
  return (
    <span className="relative inline-flex size-11 shrink-0 items-center justify-center" aria-hidden="true">
      <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
        <circle cx="22" cy="22" r={radius} fill="none" strokeWidth="2.5" className="stroke-white/10" />
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={`${(around * share).toFixed(2)} ${around.toFixed(2)}`}
          className="stroke-seed"
        />
      </svg>
      <span
        className="size-8 rounded-full shadow-[inset_0_1px_1px_rgb(255_255_255/0.35),inset_0_-4px_8px_rgb(0_0_0/0.25),0_2px_8px_rgb(0_0_0/0.4)]"
        style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
      />
      <Ant className="absolute size-5.5 text-white opacity-90 drop-shadow-[0_1px_1px_rgb(0_0_0/0.4)]" />
    </span>
  )
}

/**
 * "Deposit" and its help. The help is a bubble that
 * floats under the row while the pointer or the keyboard's focus is on the
 * question mark, or the pointer is on the bubble itself. A press pins it
 * open, for touch. It is in the page only while it shows.
 */
function DepositHead({ help }: { help: string[] }) {
  const [pinned, setPinned] = useState(false)
  const [pointed, setPointed] = useState(false)
  const [focused, setFocused] = useState(false)
  const helpId = useId()
  const shown = pinned || pointed || focused
  return (
    <div className="relative flex items-center gap-1.5">
      <span className="text-[0.8125rem] text-ink-3">Deposit</span>
      {/* One box around the mark and its bubble, so the pointer can cross from one to the other without the bubble closing. */}
      <span onPointerEnter={() => setPointed(true)} onPointerLeave={() => setPointed(false)}>
        <button
          type="button"
          aria-label="About the deposit"
          aria-describedby={shown ? helpId : undefined}
          onClick={() => setPinned((was) => !was)}
          onFocus={(event) => setFocused(event.currentTarget.matches(':focus-visible'))}
          onBlur={() => {
            setFocused(false)
            setPinned(false)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !shown) return
            // Closes the bubble and leaves the popover open.
            event.stopPropagation()
            setPinned(false)
            setFocused(false)
            setPointed(false)
          }}
          className={`inline-flex size-6 items-center justify-center rounded-full transition-colors hover:bg-hover hover:text-ink ${shown ? 'text-ink' : 'text-ink-3'}`}
        >
          <CircleHelp size={14} aria-hidden="true" />
        </button>
        {shown ? (
          // The padding at the top is the gap under the row, kept inside the box the pointer is tracked in.
          <div className="absolute inset-x-0 top-full z-20 pt-2">
            <div
              id={helpId}
              role="tooltip"
              className="space-y-1.5 rounded-card border border-white/10 bg-[#26272b] px-4 py-3 text-[0.8125rem] leading-5 text-ink shadow-[0_12px_32px_rgb(0_0_0/0.55)]"
            >
              {help.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </div>
        ) : null}
      </span>
    </div>
  )
}

/** One of the wallet's own balances: a small quiet tag, so two fit beside the label without crowding the row. */
const BALANCE = 'rounded-md bg-white/6 px-1.5 py-0.5 text-xs leading-4 font-medium'

function ListRow({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex h-8 items-center gap-2.5 px-2">
      <Icon size={16} className="shrink-0 text-ink-3" aria-hidden="true" />
      <dt className="min-w-0 flex-1 truncate">{label}</dt>
      <dd className="tnum flex items-center gap-1.5 text-ink">{children}</dd>
    </div>
  )
}
