import { useLive } from '../../live'
import { openRunningEdit } from './openRunningEdit'
import { jobIndicator, type JobIndicator } from './walletView'

const TONES: Record<JobIndicator['tone'], { button: string; dot: string }> = {
  working: { button: 'text-ink-2 hover:bg-raised hover:text-ink', dot: 'bg-seed motion-safe:animate-pulse' },
  paused: { button: 'text-ink-3 hover:bg-raised hover:text-ink', dot: 'bg-ink-3' },
  attention: { button: 'bg-amber-400/10 text-amber-200 hover:bg-amber-400/20', dot: 'bg-amber-400' },
}

/**
 * One line beside the wallet while a real edit is open, on every page: that
 * it is running, or that it waits on an answer. Pressing it goes to the edit,
 * where the tool panel has the details and the buttons.
 */
export function RunningEdit() {
  const phase = useLive((s) => s.job?.phase ?? null)
  const indicator = jobIndicator(phase === null ? null : { phase })
  if (!indicator) return null
  const tone = TONES[indicator.tone]
  return (
    <button
      type="button"
      title="Show this edit"
      data-tone={indicator.tone}
      onClick={openRunningEdit}
      className={`inline-flex h-9 items-center gap-2 rounded-ctl px-3 text-[0.8125rem] whitespace-nowrap transition-colors ${tone.button}`}
    >
      <span className={`size-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
      {indicator.text}
    </button>
  )
}
