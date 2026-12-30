import { useId, useRef, type ReactNode } from 'react'
import { CtaTip } from '../../ui/CtaTip'
import type { PrimaryButton } from './composerLogic'
import { SpendButton } from '../../ui/SpendButton'
import { PANEL_FADE } from './surfaces'

interface BuyFootProps {
  /** What the button does and says, from `primaryButton`. */
  button: PrimaryButton
  /** What the store said when the last press could not start the edit. Shown in place of the button's own line. */
  error: string | null
  /** True from the press on Generate until the store answers. */
  busy: boolean
  onPress: () => void
  /** The cells above the button: the quality and the price. */
  children?: ReactNode
}

/**
 * The foot of the composer: the price and the one button that can spend, and
 * nothing else. Why the button is off, or what is wrong, is a bubble over the
 * button itself: open while the pointer is on it, and open by itself when a
 * press was refused. It
 * stays in view while the rest scrolls under it, so the price and the way to
 * pay are never out of sight.
 */
export function BuyFoot({ button, error, busy, onPress, children }: BuyFootProps) {
  const reasonId = useId()
  const message = error ?? button.message
  const problem = error !== null || (button.message !== null && button.tone === 'problem')
  // What the button offered when the pointer went down on it. Pressing the button takes focus from a time field that is
  // still being typed in, which then takes the typed time and changes the price under the pointer: that press must not
  // buy at a price that was never on the button. Undefined when no pointer press is under way (the keyboard).
  const atPointerDown = useRef<string | undefined>(undefined)
  const offer = `${button.action}|${button.price ?? ''}`

  function press() {
    const before = atPointerDown.current
    atPointerDown.current = undefined
    // The button now shows what a press would do; it takes a second press to do it.
    if (before !== undefined && before !== offer) return
    onPress()
  }
  return (
    // The panel pads its edge by 4px for focus rings; the foot covers that too, so nothing shows under it,
    // at rest (the margin) and while it sticks (the offset).
    <div className="sticky -bottom-1 z-30 -mb-1 mt-auto flex flex-col gap-2 bg-bench pt-4 pb-1">
      {/* What scrolls under the foot fades into it, while there is more below. */}
      <div aria-hidden className={`${PANEL_FADE} bottom-full bg-linear-to-t opacity-0 group-data-more-below/panel:opacity-100`} />
      {children}

      <div
        className="group/cta relative"
        onPointerDownCapture={() => {
          atPointerDown.current = offer
        }}
        onKeyDownCapture={() => {
          atPointerDown.current = undefined
        }}
      >
        <SpendButton label={button.label} price={button.price} priceLength="long" disabled={button.action === 'blocked'} busy={busy} describedBy={message ? reasonId : undefined} onPress={press} />

        {message ? (
          <CtaTip id={reasonId} open={error !== null} problem={problem}>
            <p role={error ? 'alert' : undefined} className={problem ? 'text-danger' : undefined}>
              {message}
            </p>
          </CtaTip>
        ) : null}
      </div>
    </div>
  )
}
