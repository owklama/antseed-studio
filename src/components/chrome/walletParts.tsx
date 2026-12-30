import { ArrowUpRight, Check, Copy, TriangleAlert, Wallet, X } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useCopied } from '../../ui/useCopied'

/** Copies a value and says so for a moment. For the two addresses, which are too long to retype. */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, copy] = useCopied()

  const Icon = copied ? Check : Copy
  return (
    <button
      type="button"
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label}
      onClick={() => {
        // A page that may not write to the clipboard leaves the address selectable instead.
        copy(value)
      }}
      className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-white/8 transition-colors hover:bg-white/14 ${copied ? 'text-seed' : 'text-ink-2 hover:text-ink'}`}
    >
      <Icon size={14} aria-hidden="true" />
    </button>
  )
}

/** A link to a transaction on the block explorer. Opens beside the studio, never over it. */
export function TxLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-[0.8125rem] text-ink-2 underline decoration-white/20 underline-offset-2 hover:text-ink"
    >
      {children}
      <ArrowUpRight size={13} aria-hidden="true" />
    </a>
  )
}

/** The last thing that went wrong, as one line that can be put away. */
export function ErrorLine({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-ctl bg-danger/10 py-2 pr-1.5 pl-3 text-[0.8125rem] text-danger">
      <p className="min-w-0 flex-1 py-0.5 break-words">{text}</p>
      <button
        type="button"
        aria-label="Dismiss"
        title="Dismiss"
        onClick={onDismiss}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-[8px] hover:bg-danger/15"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  )
}

interface AmountFieldProps {
  label: string
  value: string
  onChange: (text: string) => void
  /** One line under the field, only when something is wrong with what was typed. */
  hint: string | null
  disabled?: boolean
  /** Amounts offered as one press: "1.00", "5.00". */
  quick?: readonly string[]
  /** True for a quick amount that cannot be chosen now: it stays in its place, dimmed. */
  quickOff?: (amount: string) => boolean
  /** What there is to draw on, shown beside the label, with a press that types all of it. */
  balance?: { label: string; amount: string | null; onMax?: () => void }
}

/** A typed amount of USDC. Text, not a number input: the amount is parsed to whole base units, never through a float. */
export function AmountField({ label, value, onChange, hint, disabled = false, quick, quickOff, balance }: AmountFieldProps) {
  const id = useId()
  const hintId = useId()
  return (
    <div className="rounded-[20px] border border-white/8 bg-linear-to-b from-white/6 to-white/2 px-5 pt-4 pb-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.05)] transition-colors focus-within:border-seed/40">
      <div className="flex h-6 items-center justify-between gap-3">
        <label htmlFor={id} className="text-xs leading-4 font-medium tracking-[0.04em] text-ink-3 uppercase">
          {label}
        </label>
        {balance ? (
          <p className="flex items-center gap-1.5 text-xs leading-4 text-ink-3">
            <Wallet size={13} aria-hidden="true" />
            <span>{balance.label}</span>
            <span className="tnum font-medium text-ink">{balance.amount ?? '–'}</span>
            {balance.onMax && balance.amount ? (
              <button
                type="button"
                disabled={disabled}
                onClick={balance.onMax}
                className="ml-0.5 rounded-md bg-white/8 px-1.5 py-0.5 text-[0.6875rem] leading-4 font-semibold tracking-[0.04em] text-seed uppercase ring-1 ring-white/10 transition-colors ring-inset enabled:hover:bg-white/14 disabled:opacity-40"
              >
                Max
              </button>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder="0.00"
          value={value}
          disabled={disabled}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) => onChange(event.target.value)}
          className="tnum min-w-0 flex-1 bg-transparent font-display text-[2.5rem] leading-[3rem] font-semibold tracking-[-0.02em] text-ink caret-seed outline-none placeholder:text-ink-3 disabled:opacity-60"
        />
        <span className="inline-flex h-8 shrink-0 items-center gap-1.5 self-center rounded-full bg-white/8 pr-3 pl-1.5 text-sm font-medium text-ink">
          <img src={`${import.meta.env.BASE_URL}brand/usdc.svg`} alt="" className="size-5" />
          USDC
        </span>
      </div>
      {quick && quick.length > 0 ? (
        <div className="mt-3 flex gap-1.5">
          {quick.map((amount) => (
            <button
              key={amount}
              type="button"
              disabled={disabled || quickOff?.(amount) === true}
              aria-pressed={value === amount}
              onClick={() => onChange(amount)}
              className="tnum h-8 flex-1 rounded-lg bg-white/6 text-[0.8125rem] font-medium text-ink-2 transition-colors enabled:hover:bg-white/10 enabled:hover:text-ink disabled:opacity-40 aria-pressed:bg-white/14 aria-pressed:text-seed"
            >
              {amount}
            </button>
          ))}
        </div>
      ) : null}
      {hint ? (
        <p id={hintId} className="tnum mt-3 text-center text-[0.8125rem] leading-5 font-medium text-amber-200">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Why something cannot go yet: one line in a tinted card, with a mark before
 * it. Amber, because it is a thing to put right and not a failure.
 */
export function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="tnum flex items-center justify-center gap-2 rounded-xl bg-linear-to-b from-amber-300/12 to-amber-300/6 px-3 py-2.5 text-center text-[0.8125rem] leading-5 font-medium text-amber-100 shadow-[inset_0_1px_0_rgb(255_255_255/0.05)] ring-1 ring-amber-300/20 ring-inset">
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-300/20 text-amber-300" aria-hidden="true">
        <TriangleAlert size={12} strokeWidth={2.5} />
      </span>
      <span className="min-w-0 text-balance">{children}</span>
    </p>
  )
}
