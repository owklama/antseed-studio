import { Sparkle } from 'lucide-react'

interface SpendButtonProps {
  /** "Generate", "Connect wallet", "Add funds". */
  label: string
  /** The price a press pays, after the label: "0.02 USDC". Null when a press spends nothing. */
  price: string | null
  disabled?: boolean
  /** True from a press until it is answered. */
  busy?: boolean
  /** The id of the bubble that says why the button is off, or what a press will do. */
  describedBy?: string
  /** `long` is for a price that names both the dollars and the exact amount: it is set smaller, so the button keeps one line. */
  priceLength?: 'short' | 'long'
  onPress: () => void
}

/**
 * The one button on a page that spends: full width, in the accent colour, with
 * a darker lip along its bottom edge and a soft shadow under it. It is read as
 * "Generate 0.02 USDC": the price follows the label in the page, and the
 * sparkle is moved between them on screen.
 */
export function SpendButton({ label, price, disabled = false, busy = false, describedBy, priceLength = 'short', onPress }: SpendButtonProps) {
  const long = priceLength === 'long'
  return (
    <button
      type="button"
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-describedby={describedBy}
      onClick={onPress}
      className={`flex h-14 w-full items-center justify-center gap-2 rounded-ctl bg-seed ${long ? 'px-3 ' : ''}text-lg leading-6 font-semibold tracking-[-0.4px] whitespace-nowrap text-on-seed shadow-[inset_0_-3px_0_rgb(0_0_0/0.22),0_4px_12px_rgb(0_0_0/0.5)] transition-colors hover:bg-seed-bright disabled:opacity-40 disabled:hover:bg-seed`}
    >
      <span>{label}</span>
      {price ? <span className={`tnum order-3${long ? ' text-sm leading-5 tracking-normal' : ''}`}>{price}</span> : null}
      {price ? <Sparkle size={16} fill="currentColor" className={`order-2${long ? ' shrink-0' : ''}`} aria-hidden /> : null}
    </button>
  )
}
