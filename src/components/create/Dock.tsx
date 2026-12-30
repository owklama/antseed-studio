import { CircleAlert, Info, Sparkle, Store } from 'lucide-react'
import { useId, useRef, type ReactNode } from 'react'
import type { GenerateButton } from '../../create'
import type { MenuOption } from '../tools/FloatingMenu'
import { CHIP, OptionCell } from '../tools/OptionCell'
import { Tip } from '../../ui/Tip'
import { edgeFade, useScrollEdges } from '../../ui/useScrollEdges'

/** One line in the strip above the prompt: what the button will do, or what went wrong. */
function Word({ tone, role, id, children }: { tone: 'ink' | 'quiet' | 'danger'; role?: 'status' | 'alert'; id?: string; children: ReactNode }) {
  const colour = tone === 'danger' ? 'text-danger' : tone === 'ink' ? 'text-ink' : 'text-ink-2'
  return (
    <p id={id} role={role} className={`text-sm leading-5 ${tone === 'danger' ? 'font-medium' : ''} ${colour}`}>
      {children}
    </p>
  )
}

/** Who is paid, as a chip: a menu where more than one seller has the model, a name where one does, nothing where none. */
export function SellerChip({ options, value, name, onChange }: { options: readonly MenuOption[]; value: string; name: string | null; onChange: (peer: string | null) => void }) {
  if (options.length > 0) {
    return (
      <OptionCell
        variant="chip"
        icon={<Store size={15} className="shrink-0" aria-hidden />}
        label="Seller"
        wide
        value={value}
        options={options}
        menuNote="Who is paid"
        onChange={(peer) => onChange(peer === '' ? null : peer)}
      />
    )
  }
  if (name === null) return null
  return (
    <Tip label="Seller">
    <span className={`${CHIP} text-ink-2 hover:bg-white/5`}>
      <Store size={15} className="shrink-0" aria-hidden />
      <span className="sr-only">Paid to</span>
      <span className="max-w-40 truncate">{name}</span>
    </span>
    </Tip>
  )
}

interface DockProps {
  button: GenerateButton
  /** The price of the click: "0.02 USDC", "Free". Shown as a chip while the button itself cannot carry it. */
  price: string | null
  /** What the prompt is for, read out: "Describe the picture". */
  label: string
  placeholder: string
  prompt: string
  onPrompt: (prompt: string) => void
  /** Put the caret in the prompt: the bar was opened from its folded line, to type in. */
  autoFocus?: boolean
  /** Something the page did on its own: "Prompt and model copied from …". */
  said?: string | null
  /** A line when the chosen seller could not be used. */
  sellerNote?: string | null
  /** A caution about this seller or these settings. */
  caution?: string | null
  /** Something that failed before any request left. */
  notice?: string | null
  /** A control under the messages: clearing an unanswered request. */
  extra?: ReactNode
  /** Beside the prompt, before it: the frames a video starts from. */
  lead?: ReactNode
  /** The model and the settings, each a chip. */
  children: ReactNode
  onPress: () => void
}

/**
 * The composer of a create page: a bar that floats over the wall at the foot
 * of the page. A strip of messages when there is something to say; the prompt;
 * under it the model and the settings the seller takes, each a chip whose
 * menu opens upward; at the end the one button that spends, with its exact
 * price on it.
 */
export function Dock({ button, price, label, placeholder, prompt, onPrompt, autoFocus = false, said, sellerNote, caution, notice, extra, lead, children, onPress }: DockProps) {
  const promptId = useId()
  const reasonId = useId()
  const settingsRef = useRef<HTMLDivElement>(null)
  const settingsEdges = useScrollEdges(settingsRef)
  const problem = Boolean(notice) || (Boolean(button.message) && button.tone === 'problem')
  const words = said || sellerNote || caution || notice || button.message || extra

  return (
    <div className="rounded-[20px] bg-[#1c1e21] p-1 shadow-[0_24px_60px_rgb(0_0_0/0.65)]">
      {words ? (
        // A strip like a notice pinned to the bar: a small tile with a sign on it, then the words.
        <div className={`flex items-center gap-3 rounded-t-2xl px-3 py-3 ${problem ? 'bg-linear-to-r from-danger/12 to-transparent' : ''}`}>
          <span aria-hidden className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] ${problem ? 'bg-danger/15 text-danger' : 'bg-white/6 text-ink-2'}`}>
            {problem ? <CircleAlert size={18} /> : <Info size={18} />}
          </span>
          <div className="flex min-h-10 min-w-0 flex-col justify-center gap-0.5">
          {said ? (
            <Word tone="ink" role="status">
              {said}
            </Word>
          ) : null}
          {sellerNote ? <Word tone="quiet">{sellerNote}</Word> : null}
          {caution ? <Word tone="quiet">{caution}</Word> : null}
          {notice ? (
            <Word tone="danger" role="alert">
              {notice}
            </Word>
          ) : button.message ? (
            <Word tone={button.tone === 'problem' ? 'danger' : 'quiet'} id={reasonId}>
              {button.message}
            </Word>
          ) : null}
            {extra ? <div className="-ml-1">{extra}</div> : null}
          </div>
        </div>
      ) : null}

      <div className="flex items-end gap-3 rounded-2xl bg-[#27292c] p-3">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex items-start gap-3">
            {lead}
            <label htmlFor={promptId} className="sr-only">
              {label}
            </label>
            <textarea
              id={promptId}
              value={prompt}
              onChange={(event) => onPrompt(event.target.value)}
              onKeyDown={(event) => {
                // Enter sends, as the button would; Shift+Enter starts a new line.
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  // A held key repeats: it must not count as the second press that confirms a send.
                  if (!button.disabled && !event.repeat) onPress()
                }
              }}
              placeholder={placeholder}
              rows={2}
              autoFocus={autoFocus}
              className="scroll-thin block max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-1 pt-1 text-[0.9375rem] leading-5 outline-none [field-sizing:content] placeholder:text-ink-3"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {/* The settings scroll sideways when a model has many, fading at an end with more behind it; the price stays in view at the end. The padding gives focus rings room; the negative margin keeps the chips in line. */}
            <div ref={settingsRef} className="scroll-none -m-1 flex min-w-0 items-center gap-1.5 overflow-x-auto p-1" style={{ maskImage: edgeFade(settingsEdges) }}>
              {children}
            </div>
            {/* The price of the click is on show before the button can carry it: with no wallet yet, or funds short. */}
            {!button.price && price ? (
              <span title="What one click costs" className={`${CHIP} tnum text-ink-2 hover:bg-white/5`}>
                <span className="sr-only">Price</span>
                {price}
              </span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          disabled={button.disabled}
          aria-describedby={!notice && button.message ? reasonId : undefined}
          onClick={onPress}
          // A darker lip along the bottom edge and a soft shadow under it: the one button that spends.
          className="flex h-20 w-30 shrink-0 flex-col items-center justify-center gap-0.5 rounded-ctl bg-seed px-2 text-center font-display text-on-seed shadow-[inset_0_-4px_0_rgb(0_0_0/0.22),3px_7px_5px_rgb(0_0_0/0.25),10px_34px_24px_rgb(0_0_0/0.15)] transition-colors hover:bg-seed-bright disabled:opacity-40 disabled:hover:bg-seed"
        >
          <span className="text-xs leading-4 font-bold uppercase">{button.label}</span>
          {button.price ? (
            <span className="tnum flex items-center gap-1 text-xs leading-4 font-bold">
              <Sparkle size={10} fill="currentColor" aria-hidden />
              {button.price}
            </span>
          ) : null}
        </button>
      </div>
    </div>
  )
}
