import { useId, type ReactNode } from 'react'
import { CtaTip } from '../../ui/CtaTip'
import type { GenerateButton } from '../../create'
import type { MenuOption } from '../tools/FloatingMenu'
import { OptionCell, StaticCell } from '../tools/OptionCell'
import { SpendButton } from '../../ui/SpendButton'

interface ComposerHeaderProps {
  /** Set large on the picture: "Create image". */
  title: string
  line: string
  /** One of our own stills, behind the title. */
  picture: string
  /** The model row. */
  /** A short clip played over the picture, silent and looping. The picture shows until it loads, and stays for people who ask for less motion. */
  clip?: string
  children: ReactNode
}

/** The group at the top of a composer, built like the editor's: a picture with the page's name on it, and under it the model that does the work. */
export function ComposerHeader({ title, line, picture, clip, children }: ComposerHeaderProps) {
  return (
    <header className="flex shrink-0 flex-col gap-1 rounded-[20px] bg-well p-1">
      <div className="relative h-[130px] overflow-hidden rounded-ctl border border-white/5 bg-raised">
        <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
        {clip ? <video key={clip} src={clip} poster={picture} muted loop playsInline autoPlay aria-hidden="true" tabIndex={-1} className="absolute inset-0 size-full object-cover motion-reduce:hidden" /> : null}
        <div className="absolute inset-x-0 bottom-0 h-3/4 bg-linear-to-t from-black/90 via-black/55 to-transparent" />
        <div className="absolute inset-x-[9px] bottom-[9px]">
          <h1 className="truncate font-display text-[1.25rem] leading-7 font-bold tracking-[-0.01em] text-seed uppercase">{title}</h1>
          <p className="truncate text-xs leading-4 text-ink/85 [text-shadow:0_1px_2px_rgb(0_0_0/0.7)]" title={line}>
            {line}
          </p>
        </div>
      </div>
      {children}
    </header>
  )
}

interface GenerateBarProps {
  button: GenerateButton
  /** The price of the click as the price cell shows it: "0.02 USDC", "Free". Null when there is none yet. */
  price: string | null
  /** Who is paid, beside the price. */
  seller: string | null
  /**
   * The choice of who is paid, when more than one seller offers the model:
   * the menu's rows, the row in use ('' follows the cheapest), and a line when
   * the chosen seller could not be used.
   */
  sellerChoice?: { options: readonly MenuOption[]; value: string; note: string | null; onChange: (peer: string | null) => void }
  /** A caution about this seller or these settings, above the button's own message. */
  caution?: string | null
  /** Something that failed before any request left. */
  notice?: string | null
  /** Something the page did on its own: "Prompt and model copied from …". */
  said?: string | null
  /** A control under the message: clearing an unanswered request. */
  extra?: ReactNode
  onPress: () => void
}

/**
 * The foot of a composer. It stays in view while the settings scroll above it,
 * so the price and the one button that spends are never out of sight. The
 * button says what a press does: "Generate ✦ 0.02 USDC" when it spends,
 * "Connect wallet" or "Add funds" when that has to come first.
 */
export function GenerateBar({ button, price, seller, sellerChoice, caution, notice, said, extra, onPress }: GenerateBarProps) {
  const reasonId = useId()
  // A shortfall, a failure, or a risk a second press confirms is a problem; anything else is only a hint.
  const pressing = button.message && (button.tone === 'problem' || button.action === 'confirm') ? button.message : null
  const hint = button.message && !pressing ? button.message : null
  const notes = Boolean(said || sellerChoice?.note || caution || notice || button.message || extra)
  const problem = Boolean(notice || pressing)
  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-white/6 pt-3">
      {sellerChoice && sellerChoice.options.length > 0 ? (
        <div className="grid grid-cols-2">
          <OptionCell
            label="Seller"
            value={sellerChoice.value}
            options={sellerChoice.options}
            menuNote="Who is paid"
            onChange={(peer) => sellerChoice.onChange(peer === '' ? null : peer)}
            wide
          />
        </div>
      ) : null}
      <dl className="grid">
        {/* The seller is named beside the price only where the cell above does not already name it. */}
        <StaticCell term="Price" aside={seller && !(sellerChoice && sellerChoice.options.length > 0) ? `to ${seller}` : undefined} live>
          {price ?? (
            <>
              <span aria-hidden>–</span>
              <span className="sr-only">No price</span>
            </>
          )}
        </StaticCell>
      </dl>

      {/* Everything there is to say about this click is a bubble over the button: the foot itself holds only controls. */}
      <div className="group/cta relative">
        {notes ? (
          <CtaTip id={reasonId} open={Boolean(notice || extra) || button.action === 'confirm' || (button.action === 'generate' && button.tone === 'problem')} problem={problem}>
            {said ? <p role="status">{said}</p> : null}
            {sellerChoice?.note ? <p className="text-ink-2">{sellerChoice.note}</p> : null}
            {caution ? <p className="text-ink-2">{caution}</p> : null}
            {notice ? (
              <p role="alert" className="text-danger">
                {notice}
              </p>
            ) : pressing ? (
              <p className="text-danger">{pressing}</p>
            ) : hint ? (
              <p>{hint}</p>
            ) : null}
            {extra}
          </CtaTip>
        ) : null}
        <SpendButton label={button.label} price={button.price} disabled={button.disabled} describedBy={notes ? reasonId : undefined} onPress={onPress} />
      </div>
    </div>
  )
}
