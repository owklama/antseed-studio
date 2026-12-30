import { ArrowRight, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useStudio } from '../../studio/store'
import { edgeFade, useScrollEdges } from '../../ui/useScrollEdges'
import { CURRENT_RIM, QUIET_RIM, RIM_MASK, seed } from './rim'
import { useReducedMotion } from './useReducedMotion'
import { WalkthroughPreview } from './WalkthroughPreview'

const STEPS = [
  { title: 'Open a video', text: 'It opens in this browser tab. Only the seconds you edit are sent to a seller.' },
  {
    title: 'Add edits to a selection',
    text: 'Pick the seconds, choose a tool, see the exact price first. Connect a wallet to make real edits.',
  },
  { title: 'Compare and download', text: 'Check the result against the original, then download your edits.' },
]

/** How long the walkthrough rests on a step before it moves on by itself. */
const STEP_MS = 7000

/** The step after this one, going round to the first after the last. */
function nextStep(step: number): number {
  return (step + 1) % STEPS.length
}

// Lit from inside, and pooling under the disc of the step the walkthrough is on.
const CURRENT_GLOW = `inset 0 0 16px ${seed(15)}, 0 28px 28px ${seed(10)}`

/**
 * "How it works", taking over the stage: the room in miniature at the left,
 * three steps at the right. The drawing changes with the step, so each step
 * can be seen as well as read. It moves through the steps by itself until the
 * person picks one.
 */
export function Walkthrough() {
  const setStageView = useStudio((s) => s.setStageView)
  const reducedMotion = useReducedMotion()
  const [step, setStep] = useState(0)
  /** Once a step has been picked by hand the walkthrough stops moving by itself. */
  const [touring, setTouring] = useState(true)
  const last = step === STEPS.length - 1
  // The steps scroll on a short stage: an end with more behind it fades out.
  const stepsRef = useRef<HTMLDivElement>(null)
  const fade = edgeFade(useScrollEdges(stepsRef, 'y'), 'y')

  useEffect(() => {
    if (!touring || reducedMotion) return
    const timer = setTimeout(() => setStep(nextStep), STEP_MS)
    return () => clearTimeout(timer)
  }, [step, touring, reducedMotion])

  function pick(index: number) {
    setTouring(false)
    setStep(index)
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_clamp(20rem,39%,24.25rem)] px-3 pt-3 pb-6">
      <WalkthroughPreview step={step} />

      {/* The left padding is room for the current step's glow, which the scroll edge would otherwise cut. */}
      <div
        ref={stepsRef}
        className="scroll-none flex min-h-0 flex-col overflow-y-auto pr-3 pl-[2.8125rem]"
        style={{ maskImage: fade, WebkitMaskImage: fade }}
      >
        {/* Auto margins centre the block and, unlike centring the column, leave it reachable if it has to scroll. */}
        <div className="my-auto flex flex-col items-start gap-[2.625rem] py-8">
          <h1 className="font-display text-[2rem] leading-9 font-bold tracking-[-1.2px] text-paper uppercase">
            How it works
          </h1>

          <ol className="flex flex-col gap-10">
            {STEPS.map((item, index) => {
              const current = index === step
              return (
                <li key={item.title}>
                  <button
                    type="button"
                    aria-current={current ? 'step' : undefined}
                    onClick={() => pick(index)}
                    className="group flex w-full items-center gap-5 rounded-strip text-left outline-offset-4"
                  >
                    <span
                      className={`relative flex size-[3.125rem] shrink-0 items-center justify-center rounded-full font-display text-2xl leading-7 font-bold tracking-[-1.2px] transition-[background-color,box-shadow,color] duration-200 ease-out ${
                        current ? 'bg-seed/25 text-seed' : 'bg-white/10 text-[#626262] group-hover:bg-white/14 group-hover:text-ink-2'
                      }`}
                      style={current ? { boxShadow: CURRENT_GLOW } : undefined}
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full"
                        style={{ ...RIM_MASK, backgroundImage: current ? CURRENT_RIM : QUIET_RIM }}
                      />
                      <span
                        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
                          current ? 'scale-[1.16]' : ''
                        }`}
                      >
                        {index + 1}
                      </span>
                    </span>
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="font-display text-2xl leading-7 font-bold tracking-[-1.2px] text-paper uppercase">
                        {item.title}
                      </span>
                      <span className="text-sm leading-5 font-medium tracking-[0.1px] text-[#828282]">{item.text}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>

          <button
            type="button"
            onClick={() => (last ? setStageView('edit') : pick(step + 1))}
            className="inline-flex h-10 items-center rounded-[10px] bg-seed px-4 text-sm leading-4 font-medium text-on-seed transition-colors hover:bg-seed-bright"
          >
            {last ? <Sparkles size={20} aria-hidden="true" /> : null}
            <span className="px-1.5">{last ? 'Start editing' : 'Next'}</span>
            {last ? null : <ArrowRight size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </div>
  )
}
