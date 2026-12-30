import { ArrowRight } from 'lucide-react'
import './home.css'
import { useLive } from '../../live'
import { runFundingAction } from './actions'
import { FUNDING_LABELS, fundingAction, networkNote } from './facts'

/**
 * How the studio is paid for, in one card: no plan, a deposit, and the next
 * thing to do about it. The button is the one step still missing: a wallet,
 * then funds, then nothing but editing.
 */
export function PaymentCard() {
  // One plain value per read: a selector that built an object would look new on every render.
  const connected = useLive((s) => s.wallet.status === 'connected' && s.wallet.address !== null)
  const known = useLive((s) => s.buyer.known)
  const free = useLive((s) => s.buyer.free)
  const status = useLive((s) => s.network.status)

  const action = fundingAction({ connected, known, free })
  const note = networkNote(status)

  return (
    // The one card on the page in the brand's own green, with Antseed's ant on the far side.
    <section
      aria-labelledby="home-payment-title"
      className="relative isolate flex min-h-52 flex-col overflow-hidden rounded-[20px] bg-seed bg-[radial-gradient(120%_150%_at_0%_0%,#8dffc8,transparent_55%),linear-gradient(135deg,#3dffa2,#12c477)] p-6 text-on-seed shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-4px_0_rgb(0_0_0/0.12)]"
    >
      {/* Antseed's own ant, as on its site, standing at the card's far side in a pool of light. */}
      <div className="home-hero -z-10" aria-hidden="true">
        <span className="home-hero-light" />
        <img src={`${import.meta.env.BASE_URL}brand/ant-incognito.webp`} alt="" width={256} height={426} className="home-hero-ant" />
      </div>
      <h2 id="home-payment-title" className="max-w-[22rem] font-display text-[2rem] leading-9 font-bold tracking-[-0.03em] uppercase">
        Pay per second. No subscription.
      </h2>
      <p className="mt-2 max-w-[22rem] text-sm leading-5 font-medium text-on-seed/70">Straight to the seller, in USDC on Base.</p>
      <div className="mt-auto flex items-center gap-3 pt-5">
        <button
          type="button"
          onClick={() => runFundingAction(action)}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-on-seed pr-4 pl-5 text-[0.9375rem] leading-5 font-semibold whitespace-nowrap text-seed shadow-[0_6px_18px_rgb(4_20_12/0.3)] transition-colors hover:bg-black focus-visible:outline-on-seed"
        >
          {FUNDING_LABELS[action]}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
        {/* Room is kept for the note, so the button does not move if the network cannot be reached. */}
        <p className="flex min-h-9 min-w-0 items-center text-[0.8125rem] leading-5" aria-live="polite">
          {note ? <span className="truncate px-3.5 text-on-seed/60">{note}</span> : null}
        </p>
      </div>
    </section>
  )
}
