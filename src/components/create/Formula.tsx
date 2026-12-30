import { ArrowLeft, ArrowRight, Check, Copy, Hand, Keyboard, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { usePage } from '../../app/page'
import { FORMULA, placeAction, plainPrompt, promptParts, useCreate, type FormulaStep } from '../../create'
import { useCopied } from '../../ui/useCopied'

const FRAME = 'size-full object-cover'
const TAG = 'tnum rounded-md bg-black/60 px-1.5 py-0.5 text-2xs leading-4 font-medium backdrop-blur'
const STRIP = ['/demo/frames/01.jpg', '/demo/formula/set.jpg', '/demo/formula/shot.jpg', '/demo/frames/06.jpg', '/demo/frames/07.jpg', '/demo/frames/08.jpg', '/demo/frames/09.jpg', '/demo/frames/10.jpg']
/** The picture each step leaves behind, for the recap. */
const MADE = ['/demo/formula/sheet.jpg', '/demo/formula/crew.jpg', '/demo/formula/set.jpg', '/demo/formula/props.jpg', '/demo/formula/shot.jpg', '/demo/frames/10.jpg', '/demo/frames/07.jpg', '/demo/frames/08.jpg', '/demo/frames/09.jpg']

/** A row of small shots under a large one, the one at `chosen` ringed. */
function Shots({ large, chosen, numbered = false }: { large: string; chosen: number; numbered?: boolean }) {
  return (
    <div className="flex size-full flex-col gap-3 p-4">
      <img src={large} alt="" className="min-h-0 flex-1 rounded-xl object-cover" />
      <div className="flex shrink-0 gap-1.5">
        {STRIP.map((src, index) => (
          <div key={src} className="min-w-0 flex-1">
            <img src={src} alt="" className={`aspect-video w-full rounded-md object-cover ${index === chosen ? 'ring-2 ring-seed' : 'opacity-70'}`} />
            {numbered ? <p className="tnum mt-1 text-center text-2xs text-ink-3">{index + 1}</p> : null}
          </div>
        ))}
      </div>
    </div>
  )
}

/** The scene beside a step: our own stills, arranged to show what the step makes. Decoration, not a result. */
function Scene({ index }: { index: number }) {
  if (index <= 4) return <img src={MADE[index]} alt="" className={FRAME} />
  if (index === 5) return <Shots large="/demo/formula/shot.jpg" chosen={2} numbered />
  if (index === 6) {
    return (
      <div className="relative size-full">
        <img src="/demo/formula/shot.jpg" alt="" className={FRAME} />
        <span className={`absolute top-3 left-3 ${TAG}`}>First frame</span>
        <div className="absolute inset-x-4 bottom-4">
          <div className="relative h-1 rounded-full bg-white/25">
            <div className="h-full w-1/2 rounded-full bg-seed" />
            <span className="absolute -top-7 left-1/2 -translate-x-1/2 rounded-md bg-seed px-1.5 py-0.5 text-2xs leading-4 font-semibold text-on-seed">Doors slam</span>
          </div>
          <div className="tnum mt-1.5 flex justify-between text-2xs text-ink-2">
            <span>0s</span>
            <span>1s</span>
            <span>2s</span>
            <span>3s</span>
            <span>4s</span>
          </div>
        </div>
      </div>
    )
  }
  if (index === 7) return <Shots large="/demo/frames/06.jpg" chosen={3} />
  return (
    <div className="relative size-full">
      <img src="/demo/frames/09.jpg" alt="" className={FRAME} />
      {/* The left half as a soft draft, the right half sharp. */}
      <img src="/demo/frames/09.jpg" alt="" className={`absolute inset-0 blur-[2px] [clip-path:inset(0_50%_0_0)] ${FRAME}`} />
      <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/90" />
      <span className={`absolute top-3 left-3 ${TAG}`}>Draft</span>
      <span className={`absolute top-3 right-3 ${TAG} bg-seed text-on-seed`}>Upscaled</span>
    </div>
  )
}

/** The top of a step's card: what the words below are, with a mark for it, and a key for the lit words when there are any. */
function WordsHead({ typed }: { typed: boolean }) {
  const Mark = typed ? Keyboard : Hand
  return (
    <div className="flex items-center gap-3 border-b border-white/8 px-5 py-3.5">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-seed/15 text-seed">
        <Mark size={16} />
      </span>
      <p className="text-base leading-6 font-semibold tracking-[-0.2px] text-ink">{typed ? 'You type' : 'You do'}</p>
      {typed ? <p className="ml-auto rounded-md bg-seed/18 px-2 py-1 text-xs leading-4 font-medium text-seed">Words that carry the look</p> : null}
    </div>
  )
}

/** The words of a step: what to type, with the words that carry the look lit, or what to do by hand. */
function Words({ step }: { step: FormulaStep }) {
  const [copied, copy] = useCopied()
  if (step.prompt === null) {
    return (
      <div className="overflow-hidden rounded-2xl bg-white/5">
        <WordsHead typed={false} />
        <p className="p-5 text-[0.9375rem] leading-6 text-ink">{step.doing}</p>
      </div>
    )
  }
  const prompt = step.prompt
  return (
    <div className="overflow-hidden rounded-2xl bg-white/5">
      <WordsHead typed />
      <div className="p-5">
        <p className="text-[0.9375rem] leading-6 text-ink-2">
          {promptParts(prompt).map((part, at) =>
            part.marked ? (
              <mark key={at} className="rounded-sm bg-seed/18 px-0.5 text-seed">
                {part.text}
              </mark>
            ) : (
              part.text
            ),
          )}
        </p>
        <button
          type="button"
          onClick={() => copy(plainPrompt(prompt))}
          className="mt-4 inline-flex h-9 items-center gap-2 rounded-ctl bg-white/12 px-3.5 text-sm font-medium text-ink transition-colors hover:bg-white/18"
        >
          {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
          {copied ? 'Copied' : 'Copy prompt'}
        </button>
      </div>
    </div>
  )
}

function Shell({ label, at, onClose, children }: { label: string; at: number; onClose: () => void; children: ReactNode }) {
  return (
    <section aria-label="Example: a video in nine steps" className="mx-auto flex min-h-full max-w-[79rem] flex-col px-8 pt-6 pb-8">
      <header className="flex shrink-0 items-center gap-4">
        <p className="tnum w-24 shrink-0 text-sm leading-5 font-medium text-seed" aria-live="polite">
          {label}
        </p>
        <div aria-hidden className="flex flex-1 gap-1.5">
          {FORMULA.map((step, index) => (
            <span key={step.makes} className={`h-1 flex-1 rounded-full ${index <= at ? 'bg-seed' : 'bg-white/10'}`} />
          ))}
        </div>
        <button
          type="button"
          aria-label="Close the example"
          title="Close the example"
          onClick={onClose}
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/8 text-ink-2 transition-colors hover:bg-white/15 hover:text-ink"
        >
          <X size={16} aria-hidden />
        </button>
      </header>
      {children}
    </section>
  )
}

// The way on stays in view in a window too short for the whole step: it holds to the foot of the stage and the step scrolls under it.
const FOOT =
  "sticky bottom-0 z-10 -mb-8 flex shrink-0 items-center gap-3 bg-panel pt-4 pb-8 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-linear-to-t before:from-panel before:to-transparent before:content-['']"
const QUIET = 'inline-flex h-11 items-center gap-2 rounded-ctl bg-white/8 px-4 text-sm font-medium transition-colors hover:bg-white/12 disabled:opacity-30 disabled:hover:bg-white/8'
const MAIN = 'inline-flex h-11 items-center gap-2 rounded-ctl bg-seed px-5 text-sm font-semibold text-on-seed transition-colors hover:bg-seed-bright'

/**
 * The example flow on the Video page's stage: the nine steps behind the
 * studio's example film, one at a time, then all of them on one page. Each
 * step says what to type and why, and offers to take its prompt to the page
 * where that step is done. Nothing here sends a request or spends anything.
 */
export function Formula({ at, onStep, onClose }: { at: number; onStep: (at: number) => void; onClose: () => void }) {
  const last = FORMULA.length

  if (at >= last) {
    return (
      <Shell label="Recap" at={last - 1} onClose={onClose}>
        <div className="flex flex-1 flex-col justify-center py-8">
          <h3 className="text-center font-display text-4xl leading-10 font-bold tracking-[-1.2px] uppercase">
            The whole path. <span className="text-[#828282]">Keep it.</span>
          </h3>
          <ol className="mx-auto mt-8 grid w-full max-w-4xl grid-cols-3 gap-4">
            {FORMULA.map((step, index) => (
              <li key={step.makes}>
                <button type="button" onClick={() => onStep(index)} className="group flex w-full flex-col gap-2 rounded-2xl bg-white/5 p-2.5 text-left transition-colors hover:bg-white/8">
                  <span className="relative block aspect-video overflow-hidden rounded-xl">
                    <img src={MADE[index]} alt="" className={FRAME} />
                    <span className="tnum absolute top-2 left-2 flex size-6 items-center justify-center rounded-full bg-seed font-mono text-xs font-semibold text-on-seed">{index + 1}</span>
                  </span>
                  <span className="px-1 pb-0.5 text-sm leading-5 font-medium">{step.makes}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <footer className={`${FOOT} justify-between`}>
          <button type="button" onClick={() => onStep(last - 1)} className={QUIET}>
            <ArrowLeft size={16} aria-hidden />
            Back
          </button>
          <button
            type="button"
            onClick={() => {
              useCreate.getState().setImage({ prompt: plainPrompt(FORMULA[0].prompt ?? '') })
              usePage.getState().goTo('image')
            }}
            className={MAIN}
          >
            Start with step 1
            <ArrowRight size={16} aria-hidden />
          </button>
        </footer>
      </Shell>
    )
  }

  const step = FORMULA[at]
  const act = () => {
    if (step.place === 'image') {
      if (step.prompt) useCreate.getState().setImage({ prompt: plainPrompt(step.prompt) })
      usePage.getState().goTo('image')
    } else if (step.place === 'video') {
      if (step.prompt) useCreate.getState().setVideo({ prompt: plainPrompt(step.prompt) })
      onClose()
    } else usePage.getState().goTo(step.place === 'studio' ? 'edit' : 'assets')
  }

  return (
    <Shell label={`Step ${at + 1} of ${last}`} at={at} onClose={onClose}>
      <div className="grid flex-1 grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-center gap-10 py-8">
        {/* Every step is laid out in the same cell and only the current one shows, so the cell is as tall as the longest step and nothing moves between steps. */}
        <div className="grid">
          {FORMULA.map((each, index) => (
            <div key={each.makes} aria-hidden={index !== at} className={`col-start-1 row-start-1 flex flex-col gap-5 ${index === at ? '' : 'invisible'}`}>
              <h3 className="font-display text-4xl leading-10 font-bold tracking-[-1.2px] uppercase">
                {each.title[0]}
                <span className="block text-[#828282]">{each.title[1]}</span>
              </h3>
              <Words step={each} />
            </div>
          ))}
        </div>
        <div aria-hidden className="aspect-[16/10] overflow-hidden rounded-[20px] bg-white/5">
          <Scene index={at} />
        </div>
      </div>
      <footer className={FOOT}>
        <button type="button" disabled={at === 0} onClick={() => onStep(at - 1)} className={QUIET}>
          <ArrowLeft size={16} aria-hidden />
          Back
        </button>
        <button type="button" onClick={act} className={`${QUIET} ml-auto`}>
          {placeAction(step.place, step.prompt !== null)}
        </button>
        <button type="button" onClick={() => onStep(at + 1)} className={`${MAIN} min-w-28 justify-center`}>
          {at === last - 1 ? 'Recap' : 'Next'}
          <ArrowRight size={16} aria-hidden />
        </button>
      </footer>
    </Shell>
  )
}
