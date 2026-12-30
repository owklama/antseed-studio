import { ArrowUpRight, Check } from 'lucide-react'
import { Button } from '../../ui/Button'
import { Warning } from './walletParts'
import type { FundingStepId, StepView } from './walletView'

interface FundingStepsProps {
  steps: readonly StepView[]
  /** True while any wallet action is in flight: no second one may start. */
  locked: boolean
  onStep: (id: FundingStepId) => void
  /** Set while the deposit belongs to another wallet and is empty: leaves it for a new one of this wallet's. */
  onNewBuyer?: () => void
  /** True while that switch is under way. */
  switching?: boolean
}

/** A word or two for each step, short enough to sit under its mark. */
const SHORT: Record<FundingStepId, string> = {
  'set-operator': 'Secure',
  approve: 'Allow',
  deposit: 'Deposit',
}

const TRACK = 'absolute top-4 h-0.5 -translate-y-1/2 transition-colors duration-500 motion-reduce:transition-none'

/**
 * The three funding steps as a row of marks, with the one in hand opened
 * under them. Only the step that can go next has a button, and its words say
 * exactly what the wallet will be asked to confirm.
 */
export function FundingSteps({ steps, locked, onStep, onNewBuyer, switching = false }: FundingStepsProps) {
  // The step the panel is about: the one to press, or else the first that is not through yet.
  const focus = steps.find((step) => step.current) ?? steps.find((step) => step.state !== 'done') ?? steps[steps.length - 1]
  const focusAt = steps.indexOf(focus)

  return (
    <div className="overflow-hidden rounded-[20px] border border-white/8 bg-white/3">
      <ol className="grid grid-cols-3 px-2 pt-4 pb-3">
        {steps.map((step, index) => {
          const before = index > 0 && steps[index - 1].state === 'done'
          const on = step === focus
          return (
            <li
              key={step.id}
              data-step={step.id}
              data-state={step.state}
              aria-current={on ? 'step' : undefined}
              // What a step in the row cannot spell out: why it waits, or what it does.
              title={on ? undefined : (step.reason ?? step.note)}
              className="relative flex flex-col items-center gap-1.5 text-center"
            >
              {/* The track runs through the marks: each half lights once the step before it is through. */}
              {index > 0 ? <span aria-hidden="true" className={`${TRACK} right-1/2 left-0 mr-5 ${before ? 'bg-seed/60' : 'bg-white/10'}`} /> : null}
              {index < steps.length - 1 ? (
                <span aria-hidden="true" className={`${TRACK} right-0 left-1/2 ml-5 ${step.state === 'done' ? 'bg-seed/60' : 'bg-white/10'}`} />
              ) : null}
              <StepMark number={index + 1} state={step.state} on={on} />
              {step.link ? (
                // A step that went through here carries its transaction on its name.
                <a
                  href={step.link}
                  target="_blank"
                  rel="noreferrer"
                  title="View transaction"
                  className="inline-flex items-center gap-0.5 text-xs leading-4 font-medium text-ink underline decoration-white/25 underline-offset-2 hover:decoration-white/60"
                >
                  {SHORT[step.id]}
                  <span className="sr-only">: Done. View transaction</span>
                  <ArrowUpRight size={12} aria-hidden="true" />
                </a>
              ) : (
                <span className={`text-xs leading-4 font-medium transition-colors duration-300 ${on || step.state === 'done' ? 'text-ink' : 'text-ink-3'}`}>
                  {SHORT[step.id]}
                  {step.state === 'done' ? <span className="sr-only">: Done</span> : null}
                </span>
              )}
            </li>
          )
        })}
      </ol>

      {/* Keyed by step, so moving on to the next one eases in rather than swapping in place. */}
      <div key={focus.id} className="animate-step-in border-t border-white/6 bg-linear-to-b from-seed/6 to-transparent px-4 pt-3.5 pb-4 motion-reduce:animate-none">
        <p className="text-center text-xs leading-4 font-medium tracking-[0.04em] text-ink-3 uppercase">
          Step {focusAt + 1} of {steps.length}
        </p>
        {focus.current ? null : <p className="mt-1 text-center text-[0.9375rem] leading-5 font-semibold tracking-[-0.01em] text-ink">{focus.label}</p>}
        <p className="mx-auto mt-1 max-w-[22rem] text-center text-[0.8125rem] leading-5 text-balance text-ink-2">{focus.note}</p>
        {focus.reason ? (
          <div className="mt-3">
            <Warning>{focus.reason}</Warning>
          </div>
        ) : null}
        {onNewBuyer && focus.id === 'set-operator' && !focus.current ? (
          <Button shape="pill" size="lg" className="mt-3 w-full bg-white/10 enabled:hover:bg-white/15" disabled={locked} onClick={onNewBuyer}>
            {switching ? 'Switching…' : 'Use this wallet instead'}
          </Button>
        ) : null}
        {focus.current ? (
          <Button
            variant="primary"
            shape="pill"
            size="lg"
            className="mt-3 w-full shadow-[inset_0_-3px_0_rgb(0_0_0/0.18),0_6px_18px_rgb(61_255_162/0.18)]"
            disabled={locked}
            onClick={() => onStep(focus.id)}
          >
            {focus.busy ? 'Confirm in your wallet…' : focus.label}
          </Button>
        ) : null}
        {focus.busy ? <p className="mt-2 text-center text-[0.8125rem] leading-5 text-ink-2">It lands on Base a few seconds after you confirm.</p> : null}
      </div>
    </div>
  )
}

function StepMark({ number, state, on }: { number: number; state: StepView['state']; on: boolean }) {
  const ring =
    'relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full transition-[background-color,box-shadow,color,border-color] duration-300 motion-reduce:transition-none'
  if (state === 'done') {
    return (
      <span className={`${ring} bg-seed text-on-seed`} aria-hidden="true">
        <Check size={16} strokeWidth={3} />
      </span>
    )
  }
  return (
    <span
      className={`tnum ${ring} font-mono text-sm font-semibold ${
        on ? 'bg-seed text-on-seed shadow-[0_0_0_4px_rgb(61_255_162/0.16)]' : 'border border-white/12 bg-[#1c1e21] text-ink-3'
      }`}
      aria-hidden="true"
    >
      {number}
    </span>
  )
}
