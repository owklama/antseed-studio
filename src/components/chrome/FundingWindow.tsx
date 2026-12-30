import { Check, ReceiptText, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useUi } from '../../app/ui'
import { useLive, type LiveAction } from '../../live'
import { shortAddress } from '../../network/funding'
import { exact, parseAmount } from '../../network/usdc'
import { Button } from '../../ui/Button'
import { amountText } from '../../network/usdc'
import { Dialog } from '../../ui/Dialog'
import { Segmented } from '../../ui/Segmented'
import { FundingSteps } from './FundingSteps'
import { AmountField, ErrorLine, TxLink, Warning } from './walletParts'
import {
  canStartNewBuyer,
  fundingSteps,
  needCovered,
  prefillAmount,
  usdcLabel,
  withdrawCheck,
  withdrawLabel,
  type FundingStepId,
} from './walletView'

export type FundingView = 'add' | 'withdraw'

/** A short promise about the deposit, as a small tag under the steps. */
const ASSURANCE = 'flex h-7 items-center gap-1.5 rounded-full bg-white/4 px-2.5 text-xs leading-4 font-medium text-ink-2 ring-1 ring-white/8 ring-inset'

/** Amounts offered as one press, on the way in and on the way out. */
const QUICK = ['1.00', '5.00', '10.00', '25.00'] as const

const VIEWS: readonly { value: FundingView; label: string }[] = [
  { value: 'add', label: 'Add funds' },
  { value: 'withdraw', label: 'Withdraw' },
]

interface FundingWindowProps {
  view: FundingView
  onView: (view: FundingView) => void
  onClose: () => void
}

/**
 * The window money moves through: into the deposit in three confirmed steps,
 * and back out to the wallet in one. It opens from the wallet's popover and
 * whenever a region asks (`useUi.openFunding`), and it never sends anything
 * on its own: every transaction is one press here and one confirmation in the
 * wallet.
 */
export function FundingWindow({ view, onView, onClose }: FundingWindowProps) {
  const open = useUi((s) => s.fundingOpen)
  return (
    <Dialog open={open} onClose={onClose} title="Deposit" anchor="top">
      {/* Mounted afresh each time it opens, so the amount and the steps start from what is true now. */}
      {open ? <FundingBody view={view} onView={onView} onClose={onClose} /> : null}
    </Dialog>
  )
}

function FundingBody({ view, onView, onClose }: FundingWindowProps) {
  const wallet = useLive((s) => s.wallet)
  const buyer = useLive((s) => s.buyer)
  const busy = useLive((s) => s.busy)
  const error = useLive((s) => s.error)
  const lastTx = useLive((s) => s.lastTx)
  const payFrom = useLive((s) => s.payFrom)
  // An error belongs to the action it came from: it is not carried to the other tab, or to the next opening of the window.
  useEffect(() => useLive.getState().clearError(), [view])

  // What was true when the window opened: a transaction newer than `tx` was made here, and `free` is what a need is measured from.
  const [atOpen, setAtOpen] = useState(() => {
    const live = useLive.getState()
    return { free: live.buyer.free, tx: live.lastTx?.hash ?? null }
  })
  const [links, setLinks] = useState<Partial<Record<LiveAction, string>>>({})
  // Null until the user types (or presses a step): until then the field follows the suggestion.
  const [typedIn, setTypedIn] = useState<string | null>(null)
  const [typedOut, setTypedOut] = useState<string | null>(null)
  // What was free when the window opened, for as long as it stays open: what has been added since counts towards the need.
  const [freeAtFirst] = useState(atOpen.free)

  // Each transaction made while the window is open keeps its link, beside the step it was for.
  if (lastTx && lastTx.hash !== atOpen.tx && links[lastTx.action] !== lastTx.url) setLinks({ ...links, [lastTx.action]: lastTx.url })

  const live = useLive.getState()
  const free = buyer.known ? buyer.free : null
  const connected = wallet.status === 'connected' && wallet.address !== null
  const sending = busy === 'set-operator' || busy === 'approve' || busy === 'deposit' || busy === 'withdraw'
  const madeHere = busy === null && lastTx !== null && lastTx.hash !== atOpen.tx ? lastTx : null
  const asked = useUi((s) => s.fundingNeed)
  // What is still missing of what was asked for, after anything added in this sitting; null once it is covered.
  const added = free !== null && freeAtFirst !== null && free > freeAtFirst ? free - freeAtFirst : 0n
  const need = asked === null || asked <= added ? null : asked - added

  /** Start over for another deposit or withdrawal in the same sitting. */
  const again = () => {
    setAtOpen({ free, tx: lastTx?.hash ?? null })
    setLinks({})
    setTypedIn(null)
    setTypedOut(null)
  }

  const gate = !connected ? (
    <Gate text="Connect a wallet first." action="Connect wallet" onAction={() => useUi.getState().requestConnect()} />
  ) : !wallet.onBase ? (
    <Gate
      text="The wallet is on another network. The deposit is on Base."
      action={busy === 'switch-network' ? 'Confirm in your wallet…' : 'Switch to Base'}
      disabled={busy !== null}
      onAction={() => void live.switchToBase()}
    />
  ) : wallet.usdc === null || wallet.eth === null || free === null ? (
    // Until the chain has been read, the steps would judge the amount against balances of zero.
    <Gate quiet text="Reading the wallet and the deposit from Base…" action="Read again" disabled={busy !== null} onAction={() => void live.refresh()} />
  ) : null

  let body
  if (view === 'add') {
    const deposited = free !== null && buyer.held !== null ? free + buyer.held : null
    const text = typedIn ?? prefillAmount({ need, deposited, minFirstDeposit: buyer.minFirstDeposit })
    const amount = parseAmount(text)
    const plan = live.funding(amount)
    const steps = fundingSteps({ plan, amount, wallet: wallet.address, busy, links })
    const run = (id: FundingStepId) => {
      if (id === 'set-operator') return void live.setOperator()
      if (amount === null) return
      // From here the amount is what the wallet was asked for; it stops following the suggestion.
      setTypedIn(text)
      void (id === 'approve' ? live.approve(amount) : live.deposit(amount))
    }
    const holds = wallet.usdc
    const hint =
      // Only for what cannot become an amount: "0" and "0." on the way to "0.50" are not mistakes, and a line that came and went with each key would shake the window.
      amount === null && !/^\d{0,9}(\.\d{0,6})?$/.test(text.trim())
        ? 'Type an amount such as 1 or 2.50.'
        : need !== null && amount !== null && amount < need
          ? `This is less than the ${exact(need)} that is missing.`
          : null

    body =
      madeHere?.action === 'deposit' ? (
        <Done
          title="Deposited"
          note={
            asked === null
              ? undefined
              : needCovered(asked, freeAtFirst, free)
                ? 'That covers what you tried. Press its button again to go ahead: nothing was started for you.'
                : 'That is still less than what you tried needs.'
          }
          facts={[...(madeHere.amount === null ? [] : [{ label: 'Amount', value: exact(madeHere.amount) }]), { label: 'Free in the deposit', value: usdcLabel(free) }]}
          link={madeHere.url}
          again="Add more"
          onAgain={again}
          onClose={onClose}
        />
      ) : (
        <>
          {need !== null ? (
            <Warning>The deposit is {exact(need)} short for what you just tried.</Warning>
          ) : null}
          <AmountField
            label="Amount to add"
            value={text}
            onChange={setTypedIn}
            hint={hint}
            disabled={sending}
            quick={QUICK}
            balance={
              connected
                ? { label: 'Balance', amount: holds === null ? null : amountText(holds), onMax: holds !== null && holds > 0n ? () => setTypedIn(amountText(holds)) : undefined }
                : undefined
            }
          />
          {gate ?? (
            <FundingSteps
              steps={steps}
              locked={busy !== null}
              onStep={run}
              onNewBuyer={canStartNewBuyer(plan.operator, buyer) ? () => void live.startNewBuyer() : undefined}
              switching={busy === 'new-buyer'}
            />
          )}
          <ul className="flex flex-wrap justify-center gap-1.5">
            <li className={ASSURANCE}>
              <ReceiptText size={13} className="text-seed" aria-hidden="true" />
              Exact price per job
            </li>
            {plan.operator === 'this-wallet' ? (
              <li className={ASSURANCE}>
                <ShieldCheck size={13} className="text-seed" aria-hidden="true" />
                Only this wallet can withdraw
              </li>
            ) : null}
          </ul>
        </>
      )
  } else {
    const text = typedOut ?? (free !== null && free > 0n ? amountText(free) : '')
    const amount = parseAmount(text)
    const check = withdrawCheck({ plan: live.funding(null), amount, wallet, buyer: { free, operator: buyer.operator }, keyElsewhere: payFrom === 'app' })
    const run = () => {
      if (!check.ok) return
      setTypedOut(text)
      void live.withdraw(check.amount)
    }

    body =
      madeHere?.action === 'withdraw' ? (
        <Done
          title="Withdrawn"
          facts={[
            ...(madeHere.amount === null ? [] : [{ label: 'Amount', value: exact(madeHere.amount) }]),
            ...(wallet.address ? [{ label: 'To', value: shortAddress(wallet.address) }] : []),
            { label: 'Free in the deposit', value: usdcLabel(free) },
          ]}
          link={madeHere.url}
          again="Withdraw more"
          onAgain={again}
          onClose={onClose}
        />
      ) : (
        <>
          <AmountField
            label="Amount to withdraw"
            value={text}
            onChange={setTypedOut}
            hint={null}
            disabled={sending}
            quick={QUICK}
            // An amount above what is free could only be refused, so it is not offered.
            quickOff={(quick) => free === null || (parseAmount(quick) ?? 0n) > free}
            balance={{ label: 'Available', amount: free === null ? null : amountText(free), onMax: free !== null && free > 0n ? () => setTypedOut(amountText(free)) : undefined }}
          />
          {buyer.held !== null && buyer.held > 0n ? (
            <p className="tnum mx-auto max-w-[24rem] text-center text-xs leading-4 text-balance text-ink-3">
              {exact(buyer.held)} is held and cannot be withdrawn: it is the price of work the seller has not collected yet.
            </p>
          ) : null}
          {gate ?? (
            <>
              <Button variant="primary" shape="pill" size="lg" className="w-full shadow-[inset_0_-3px_0_rgb(0_0_0/0.18),0_6px_18px_rgb(61_255_162/0.18)]" disabled={!check.ok || busy !== null} onClick={run}>
                {busy === 'withdraw' ? 'Confirm in your wallet…' : withdrawLabel(amount, wallet.address)}
              </Button>
              {check.ok ? null : <Warning>{check.reason}</Warning>}
              {links.withdraw ? <TxLink href={links.withdraw}>View transaction</TxLink> : null}
            </>
          )}
        </>
      )
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      <Segmented label="Add funds or withdraw" value={view} options={VIEWS} onChange={onView} size="sm" fill disabled={sending} />
      {error ? <ErrorLine text={error} onDismiss={() => useLive.getState().clearError()} /> : null}
      {body}
    </div>
  )
}

interface GateProps {
  text: string
  action: string
  /** A quiet gate is only waiting; the other kind needs the user to do something first. */
  quiet?: boolean
  disabled?: boolean
  onAction: () => void
}

/** What stands in for the steps while they cannot be judged: no wallet, another network, or balances not read yet. */
function Gate({ text, action, quiet = false, disabled = false, onAction }: GateProps) {
  return (
    <div
      role="status"
      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.8125rem] ${quiet ? 'bg-white/5 text-ink-2' : 'bg-linear-to-b from-amber-300/12 to-amber-300/6 font-medium text-amber-100 ring-1 ring-amber-300/20 ring-inset'}`}
    >
      <p className="min-w-0 flex-1">{text}</p>
      <Button size="sm" variant={quiet ? 'ghost' : 'primary'} disabled={disabled} onClick={onAction}>
        {action}
      </Button>
    </div>
  )
}

interface DoneProps {
  title: string
  /** One sentence under the title, only when the result needs saying more than its figures do. */
  note?: string
  /** What the transaction moved and left, one row each: the label at the left, the figure at the right. */
  facts: readonly { label: string; value: string }[]
  link: string
  again: string
  onAgain: () => void
  onClose: () => void
}

/** One row of the receipt: every row the same height, on the same two edges. */
const ROW = 'flex h-11 items-center justify-between gap-4 border-t border-white/8'

/** What a deposit or a withdrawal left behind, once it is on the chain: a receipt, and the two ways on under it at equal width. */
export function Done({ title, note, facts, link, again, onAgain, onClose }: DoneProps) {
  return (
    <div role="status" className="flex flex-col gap-4">
      <div className="rounded-[20px] border border-seed/15 bg-linear-to-b from-seed/10 to-transparent px-5 pt-8 pb-1">
        <div className="flex flex-col items-center text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-seed text-on-seed shadow-[0_0_0_8px_rgb(61_255_162/0.14)]" aria-hidden="true">
            <Check size={26} strokeWidth={3} />
          </span>
          <p className="mt-6 font-display text-2xl leading-8 font-semibold text-ink">{title}</p>
          {note ? <p className="mt-1 max-w-[22rem] text-balance text-ink-2">{note}</p> : null}
        </div>
        <dl className="mt-6">
          {facts.map((fact) => (
            <div key={fact.label} className={ROW}>
              <dt className="shrink-0 text-ink-2">{fact.label}</dt>
              <dd className="tnum min-w-0 truncate font-medium text-ink">{fact.value}</dd>
            </div>
          ))}
          <div className={ROW}>
            <dt className="shrink-0 text-ink-2">Transaction</dt>
            <dd>
              <TxLink href={link}>View</TxLink>
            </dd>
          </div>
        </dl>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button className="h-11 w-full" onClick={onAgain}>
          {again}
        </Button>
        <Button variant="primary" className="h-11 w-full" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  )
}
