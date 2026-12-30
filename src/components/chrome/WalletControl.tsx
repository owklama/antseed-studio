import { ChevronDown, X } from 'lucide-react'
import { useContext, useEffect, useId, useRef, useState } from 'react'
import { WagmiContext } from 'wagmi'
import { useShallow } from 'zustand/react/shallow'
import { usePage } from '../../app/page'
import { useUi } from '../../app/ui'
import { balanceView, liveMoneyFacts, moneyFacts, useLive } from '../../live'
import { useStudio } from '../../studio/store'
import { Button } from '../../ui/Button'
import { AccountPanel } from './AccountPanel'
import { ConnectWindow } from './ConnectWindow'
import { FundingWindow, type FundingView } from './FundingWindow'
import { RunningEdit } from './RunningEdit'
import { NOTICE_SEEN_KEY, noticeSeen, useNoticeResets } from './samplesNotice'
import { ErrorLine } from './walletParts'
import { avatarColors, payFromOffered, walletButton, type Dot } from './walletView'
import { useDismiss } from '../../ui/useDismiss'

/** The undo step the live store leaves when real edits take the samples' place (see `removeSampleEdits` in the studio store). */
const SAMPLES_REMOVED = 'Removed sample edits'
const NOTICE_SECONDS = 12
/** How often the Antseed app is looked for while the wallet menu is open. */
const APP_LOOK_SECONDS = 3

const DOTS: Record<Dot, { className: string; says: string }> = {
  live: { className: 'bg-seed', says: 'Live' },
  starting: { className: 'bg-ink-3 motion-safe:animate-pulse', says: 'Connecting to the network' },
  attention: { className: 'bg-amber-400', says: 'Not live' },
}

/**
 * The wallet's end of the top bar: the button that opens the wallet's connect
 * window, then the pill with the deposit's free amount, its popover, and the
 * funding window. Everything shown is read from the chain through `useLive`;
 * every transaction is the user's own press and their wallet's confirmation.
 */
export function WalletControl() {
  const studioMoney = useStudio(useShallow(moneyFacts))
  const liveMoney = useLive(useShallow(liveMoneyFacts))
  const mode = useLive((s) => s.mode)
  const blocker = useLive((s) => s.blocker)
  const blockerText = useLive((s) => s.blockerText)
  const busy = useLive((s) => s.busy)
  const error = useLive((s) => s.error)
  const lastTx = useLive((s) => s.lastTx)
  const payFrom = useLive((s) => s.payFrom)
  const appFound = useLive((s) => s.appFound)
  const appSeen = useLive((s) => s.appSeen)
  const client = useLive((s) => s.client)
  const fundingOpen = useUi((s) => s.fundingOpen)
  // The connect window needs the wallet providers; without them (a test, a page that does not mount them) there is none to open.
  const hasWallets = useContext(WagmiContext) !== undefined

  const [open, setOpen] = useState(false)
  const [view, setView] = useState<FundingView>('add')
  const wrapRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const popoverId = useId()
  const titleId = useId()

  const { wallet, buyer } = liveMoney
  const balance = balanceView(studioMoney, liveMoney)
  const button = walletButton({ mode, blocker, blockerText, wallet }, balance.pretend ? null : balance.exactLabel)
  // A wallet that goes away takes its popover with it, so it does not spring back open when one returns.
  if (open && button.kind !== 'account') setOpen(false)
  const showPopover = open && button.kind === 'account' && !fundingOpen

  useEffect(() => {
    if (!showPopover) return
    popoverRef.current?.focus({ preventScroll: true })
    // The app may be started or stopped at any time: while the menu is open it is looked for every few seconds,
    // so its side of "Pay from" comes alive by itself, and a studio that pays from it goes live again.
    const look = async () => {
      await useLive.getState().findApp()
      const now = useLive.getState()
      if (now.payFrom === 'app' && now.appFound && now.blocker === 'client-error' && now.busy === null) void now.refreshNetwork()
    }
    void look()
    const timer = window.setInterval(() => void look(), APP_LOOK_SECONDS * 1000)
    return () => window.clearInterval(timer)
  }, [showPopover])

  useDismiss({
    open: showPopover,
    inside: [wrapRef],
    onOutsidePress: () => setOpen(false),
    onEscape: () => {
      setOpen(false)
      pillRef.current?.focus({ preventScroll: true })
    },
  })

  const openFunding = (next: FundingView) => {
    setOpen(false)
    setView(next)
    useUi.getState().openFunding()
  }
  const closeFunding = () => {
    useUi.getState().closeFunding()
    // The next opening, from any region, is for adding funds.
    setView('add')
    // Opened from the wallet menu, the button that opened it is gone with the menu: focus goes back to the pill, not to nowhere.
    requestAnimationFrame(() => {
      if (document.activeElement === null || document.activeElement === document.body) pillRef.current?.focus({ preventScroll: true })
    })
  }

  const samplesNotice = useSamplesNotice()

  return (
    <>
      <RunningEdit />

      {button.kind === 'account' && button.switchToBase ? (
        <Button variant="primary" size="md" disabled={busy !== null} onClick={() => void useLive.getState().switchToBase()}>
          {busy === 'switch-network' ? 'Confirm in your wallet…' : 'Switch to Base'}
        </Button>
      ) : null}

      <div ref={wrapRef} className="relative flex">
        {button.kind === 'connect' ? (
          <Button variant="primary" size="md" aria-haspopup="dialog" onClick={() => useUi.getState().requestConnect()}>
            {button.label}
          </Button>
        ) : (
          <button
            ref={pillRef}
            type="button"
            title={button.title}
            aria-haspopup="dialog"
            aria-expanded={showPopover}
            aria-controls={showPopover ? popoverId : undefined}
            onClick={() => setOpen((was) => !was)}
            className={`inline-flex h-10 items-center gap-2.5 rounded-full border py-1 pr-3 pl-1 text-sm whitespace-nowrap text-ink transition-colors hover:border-white/20 hover:bg-white/10 ${showPopover ? 'border-white/20 bg-white/10' : 'border-white/10 bg-white/5'}`}
          >
            {/* The wallet's own colours, with a dot on its edge for whether the studio is live. */}
            <span className="relative inline-flex size-8 shrink-0" aria-hidden="true">
              <span className="size-8 rounded-full" style={{ background: `linear-gradient(135deg, ${avatarColors(button.address).join(', ')})` }} />
              <span className={`absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-bench ${DOTS[button.dot].className}`} />
            </span>
            <span className="sr-only">{DOTS[button.dot].says}.</span>
            {/* Wide enough for "$0.00", so the pill keeps its width while the balance is read. */}
            <span className="tnum inline-block min-w-[5ch] text-center font-semibold">{balance.pretend ? '…' : (balance.label ?? '…')}</span>
            <ChevronDown size={16} className={`text-ink-3 transition-transform duration-200 ${showPopover ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        )}

        {showPopover ? (
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-labelledby={titleId}
            tabIndex={-1}
            // Right edges level with the pill's. Above the page and what floats on it (60 at most), under the top bar's menus (80).
            className="absolute top-full right-0 z-[70] mt-2 scroll-thin max-h-[calc(100dvh-4.5rem)] w-[21rem] overflow-y-auto rounded-card border border-white/5 bg-well shadow-[0_24px_64px_rgb(0_0_0/0.6)] outline-none"
          >
            <AccountPanel
              titleId={titleId}
              mode={mode}
              blocker={blocker}
              blockerText={blockerText}
              wallet={wallet}
              buyer={buyer}
              balance={balance}
              operator={useLive.getState().funding(null).operator}
              busy={busy}
              error={error}
              lastTx={lastTx}
              payFrom={payFrom}
              payFromOffered={payFromOffered(payFrom, appFound, appSeen)}
              appFound={appFound}
              payFromLocked={busy !== null || client === 'opening'}
              onPayFrom={(next) => {
                // The app's side cannot be chosen while the app is closed.
                if (next === 'app' && !appFound) return
                void useLive.getState().setPayFrom(next)
              }}
              onAddFunds={() => openFunding('add')}
              onWithdraw={() => openFunding('withdraw')}
              onNewBuyer={() => void useLive.getState().startNewBuyer()}
              onSettings={() => {
                setOpen(false)
                useUi.getState().openSettings()
              }}
              onAssets={() => {
                setOpen(false)
                usePage.getState().goTo('assets')
              }}
              onDisconnect={() => {
                setOpen(false)
                void useLive.getState().disconnect()
              }}
              onSwitch={() => void useLive.getState().switchToBase()}
              onRetry={() => void useLive.getState().refreshNetwork()}
              onDismissError={() => useLive.getState().clearError()}
            />
          </div>
        ) : (
          // The funding window shows the failure itself while it is open.
          <Notices
            error={fundingOpen ? null : error}
            samplesRemoved={samplesNotice.showing}
            onDismissError={() => useLive.getState().clearError()}
            onDismissSamples={samplesNotice.dismiss}
          />
        )}
      </div>

      <FundingWindow view={view} onView={setView} onClose={closeFunding} />
      {hasWallets ? <ConnectWindow /> : null}
    </>
  )
}

interface NoticesProps {
  error: string | null
  samplesRemoved: boolean
  onDismissError: () => void
  onDismissSamples: () => void
}

/** What the pill has to say while its popover is shut: the last failure, and (once) where the sample edits went. */
export function Notices({ error, samplesRemoved, onDismissError, onDismissSamples }: NoticesProps) {
  if (!error && !samplesRemoved) return null
  return (
    // Under the popover (70) and the menus (80), level with what else floats on the page.
    <div className="absolute top-full right-0 z-[60] mt-2 flex w-[20rem] flex-col gap-2">
      {error ? (
        <div className="rounded-ctl bg-well shadow-[0_16px_40px_rgb(0_0_0/0.5)]">
          <ErrorLine text={error} onDismiss={onDismissError} />
        </div>
      ) : null}
      {samplesRemoved ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-ctl border border-white/5 bg-well py-2 pr-1.5 pl-3 text-[0.8125rem] text-ink-2 shadow-[0_16px_40px_rgb(0_0_0/0.5)]"
        >
          <p className="min-w-0 flex-1 py-0.5">Sample edits removed. Undo brings them back.</p>
          <button
            type="button"
            aria-label="Dismiss"
            title="Dismiss"
            onClick={onDismissSamples}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-[8px] text-ink-3 hover:bg-raised hover:text-ink"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  )
}

/**
 * Says once, the first time real edits take the samples' place, that the
 * samples are gone and that undo brings them back. It shows only while that
 * is still true: while the removal is the latest undo step.
 */
function useSamplesNotice(): { showing: boolean; dismiss: () => void } {
  const removal = useStudio((s) => {
    const last = s.past.at(-1)
    return last?.label === SAMPLES_REMOVED ? last.id : null
  })
  // The one removal this notice is for. `dismissed` once it has been read or has timed out, and from the start when it was
  // shown on an earlier visit.
  const [first, setFirst] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState(noticeSeen)
  // Settings can ask for tips again: the notice then starts over, for the removal that stands now.
  const resets = useNoticeResets((s) => s.resets)
  const [resetsSeen, setResetsSeen] = useState(resets)
  if (resets !== resetsSeen) {
    setResetsSeen(resets)
    setDismissed(false)
    setFirst(removal)
  } else if (removal !== null && first === null) setFirst(removal)
  const showing = removal !== null && removal === first && !dismissed

  useEffect(() => {
    if (!showing) return
    try {
      window.localStorage.setItem(NOTICE_SEEN_KEY, '1')
    } catch {
      // Storage is off: the notice shows again on the next visit, which is harmless.
    }
    const timer = window.setTimeout(() => setDismissed(true), NOTICE_SECONDS * 1000)
    return () => window.clearTimeout(timer)
  }, [showing])

  return { showing, dismiss: () => setDismissed(true) }
}
