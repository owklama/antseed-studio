/*
  Stamped on the picture like a label on a film can: heavy, capitalised and
  leaning. The box is shorter than the line of text (18px against 24px), so
  the capitals nearly fill it from edge to edge.
*/
const BASE =
  'pointer-events-none absolute flex h-[18px] items-center rounded-[2px] border border-white/5 px-1.5 font-display text-[1.25rem] leading-6 font-bold tracking-[-0.8px] whitespace-nowrap text-[#1a1a1a] uppercase italic'

// Both lift off the picture with a drop shadow; Final also glows from inside.
const FINAL = 'bg-seed shadow-[inset_0_0_12px_rgb(255_255_255/0.49),0_8px_16px_rgb(0_0_0/0.5)]'
const INPUT = 'bg-paper shadow-[0_8px_16px_rgb(0_0_0/0.5)]'

interface PictureTagProps {
  /** Which version of the picture the tag names. "Final" carries the accent: it is the result of the edits. */
  version: 'input' | 'final'
  /** Where it sits in its picture, as position classes: "top-3 right-3". */
  className: string
}

/** A small tag over a picture saying which version is on screen there. */
export function PictureTag({ version, className }: PictureTagProps) {
  return (
    <span className={`${BASE} ${version === 'final' ? FINAL : INPUT} ${className}`}>
      {version === 'final' ? 'Final' : 'Input'}
    </span>
  )
}
