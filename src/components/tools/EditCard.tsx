import { useId, type ReactNode } from 'react'
import { formatSeconds } from '../../studio/format'
import { KIND_LOOK } from '../../studio/kinds'
import { rangeLength } from '../../studio/timeline'
import type { EditKind, TimeRange } from '../../studio/types'
import { shortSeconds } from './composerLogic'
import { TimeField } from './TimeField'
import { formatFieldTime, moveEdge, sameRange } from './timeRange'

/**
 * An icon button in the card's title row: 32px with an 8px radius, lifting to
 * a wash of white. Marked important to win over the icon button's own shape
 * and hover colour.
 */
export const CARD_ACTION = 'rounded-strip! hover:bg-white/8!'

interface EditCardProps {
  kind: EditKind
  /** The tool's name. */
  title: string
  /** The seconds the edit covers. Null when none are picked yet. */
  range: TimeRange | null
  /** The icon buttons at the end of the title row. */
  actions: ReactNode
  /**
   * Given, the two ends can be typed into and the selection follows, kept
   * inside a clip of this length. Left out, they are only shown. `whole`
   * keeps both ends on whole seconds, as a real edit needs.
   */
  editable?: { clipDuration: number; whole: boolean; onChange: (range: TimeRange) => void }
}

/** Which edit this is and the seconds it covers, with its actions. */
export function EditCard({ kind, title, range, actions, editable }: EditCardProps) {
  const Icon = KIND_LOOK[kind].icon
  const hintId = useId()

  function move(edge: 'start' | 'end', seconds: number) {
    if (!range || !editable) return
    const next = moveEdge(range, edge, seconds, editable.clipDuration, editable.whole)
    if (next && !sameRange(next, range)) editable.onChange(next)
  }

  return (
    <section aria-label={editable ? 'Selection' : 'Edit'} className="flex flex-col gap-2 rounded-card bg-white/5 px-2 pt-1.5 pb-2">
      <div className="flex h-8 items-center gap-2 pl-1">
        <Icon size={16} className="shrink-0" aria-hidden />
        <p className="flex min-w-0 flex-1 items-baseline gap-2 text-sm leading-5 font-medium tracking-[0.1px]">
          <span className="truncate">{title}</span>
          {range ? (
            <span className="tnum font-normal text-ink/50">
              <span aria-hidden>{shortSeconds(rangeLength(range))}</span>
              <span className="sr-only">{formatSeconds(rangeLength(range))}</span>
            </span>
          ) : null}
        </p>
        <div className="flex shrink-0 items-center">{actions}</div>
      </div>

      {range && editable ? (
        <div className="grid grid-cols-2 gap-2">
          <TimeField
            term="Start"
            value={range.start}
            hintId={hintId}
            whole={editable.whole}
            onCommit={(seconds) => move('start', seconds)}
          />
          <TimeField
            term="End"
            value={range.end}
            hintId={hintId}
            whole={editable.whole}
            onCommit={(seconds) => move('end', seconds)}
          />
          <p id={hintId} className="sr-only">
            {editable.whole
              ? 'Minutes and seconds, like 0:07, or plain seconds. Up and down arrows move by a second, with Shift by five. A real edit starts and ends on a whole second.'
              : 'Minutes, seconds and tenths, like 0:07.5, or plain seconds. Up and down arrows nudge by a tenth of a second, with Shift by a second. Edits are whole seconds long, so the other end follows.'}
          </p>
        </div>
      ) : range ? (
        <dl className="grid grid-cols-2 gap-2">
          <TimeFact term="Start" seconds={range.start} />
          <TimeFact term="End" seconds={range.end} />
        </dl>
      ) : (
        <p className="px-1 pb-1 text-ink-2">Drag on the film strip to pick the seconds to edit.</p>
      )}
    </section>
  )
}

/** One end of an edit that is already placed: the same shape as the field, without the typing. */
function TimeFact({ term, seconds }: { term: string; seconds: number }) {
  return (
    <div className="flex h-10 items-center justify-between gap-2 rounded-[10px] bg-white/5 px-3">
      <dt className="text-sm leading-4 font-medium text-ink/50">{term}</dt>
      <dd className="tnum text-sm font-medium">{formatFieldTime(seconds)}</dd>
    </div>
  )
}
