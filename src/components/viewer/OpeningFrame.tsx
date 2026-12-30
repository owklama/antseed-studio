import { formatClock } from '../../studio/format'
import { useStudio } from '../../studio/store'
import { Ant } from '../chrome/Ant'
import { STAGE_INSET } from './stageInset'

/** Stands where the picture will be while a chosen video is read in, with how far along it is. No panel of its own. */
export function OpeningFrame() {
  const opening = useStudio((s) => s.opening)
  const percent = Math.round(Math.min(1, Math.max(0, opening?.progress ?? 0)) * 100)
  const facts = [opening?.name, opening?.duration ? formatClock(opening.duration) : null].filter(Boolean).join(' · ')

  return (
    <div className="relative min-h-0 flex-1">
      <div className={STAGE_INSET} style={{ containerType: 'size' }}>
        <div
          className="flex flex-col items-center justify-center px-6 text-center"
          // The largest 16:9 box that fits, the shape most pictures will take.
          style={{ aspectRatio: '16 / 9', width: 'min(100cqw, 100cqh * 16 / 9)' }}
        >
          <Ant className="size-12 text-seed motion-safe:animate-pulse" />
          <p id="opening-label" className="mt-4 font-display text-xl leading-7 font-semibold text-ink">
            Preparing your video
          </p>
          {facts ? <p className="tnum mt-1 max-w-full truncate text-sm leading-5 text-ink-2">{facts}</p> : null}

          <div className="mt-6 flex w-full max-w-[22rem] items-center gap-3">
            <div
              role="progressbar"
              aria-labelledby="opening-label"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10"
            >
              <div
                className="h-full rounded-full bg-linear-to-r from-seed to-seed-bright shadow-[0_0_12px_rgb(61_255_162/0.7)] transition-[width] duration-200"
                style={{ width: `${percent}%` }}
              />
            </div>
            <span aria-hidden="true" className="tnum w-10 text-right text-sm leading-5 font-medium text-ink">
              {percent}%
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
