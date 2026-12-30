import { useRef } from 'react'
import { useStudio } from '../../studio/store'
import { Button } from '../../ui/Button'

/** Our own stills, fanned out above the heading, as on the Image page: decoration only. */
const COLLAGE: readonly { src: string; className: string }[] = [
  { src: '/demo/frames/08.jpg', className: 'z-10 -mr-4 h-32 w-28 -rotate-[9deg] rounded-2xl' },
  { src: '/demo/frames/06.jpg', className: 'z-0 -mr-4 h-32 w-32 rotate-[4deg] rounded-2xl' },
  { src: '/demo/frames/03.jpg', className: 'z-20 -mr-3 size-30 rounded-full' },
  { src: '/demo/home/image.jpg', className: 'z-10 h-32 w-32 rotate-[5deg] rounded-2xl' },
]

interface EmptyStateProps {
  /** A file is being dragged over the viewer. */
  dragging: boolean
  /** Why the last file did not open, in words for the user. */
  error: string | null
  onChoose: (file: File | undefined) => void
}

/**
 * The stage with no video on it, which is what is left after the user removes
 * theirs: what the room is for, the two ways to bring a video in, and the way
 * back to the sample project.
 */
export function EmptyState({ dragging, error, onChoose }: EmptyStateProps) {
  const loadDemo = useStudio((s) => s.loadDemo)
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    // A size container: on a short stage the stills, then the sentence, step aside so both ways in stay on screen.
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-6 [container-type:size]">
      {/* A soft light behind the stills, so they do not sit on flat black. */}
      <div aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 h-[22rem] w-[44rem] -translate-x-1/2 -translate-y-[65%] rounded-full bg-seed/8 blur-[110px]" />
      <div className="relative flex w-full max-w-[40rem] flex-col items-center text-center">
        <div aria-hidden="true" className="mb-6 flex items-center justify-center [@container_(max-height:29rem)]:hidden">
          {COLLAGE.map((still) => (
            <img key={still.src} src={still.src} alt="" className={`relative border-[3px] border-white/25 object-cover shadow-[0_24px_60px_rgb(0_0_0/0.6)] ${still.className}`} />
          ))}
        </div>
        <h1 aria-label="Cut, relight and recast your video." className="font-display text-[2.25rem] leading-[1.08] font-bold tracking-[-0.02em] uppercase">
          Cut, relight and recast
          <span className="block text-seed">your video</span>
        </h1>
        <p className="mt-3 text-base leading-6 text-ink-2 [@container_(max-height:19rem)]:hidden">
          Pick a few seconds, choose an edit, and see the price from each seller before you pay.
        </p>

        <Button variant="light" size="md" className="mt-6" onClick={() => inputRef.current?.click()}>
          Choose video
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="video/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0]
            // Cleared so choosing the same file again after an error still fires a change.
            event.target.value = ''
            onChoose(file)
          }}
        />

        <p className={dragging ? 'mt-3 text-[0.8125rem] font-medium text-seed' : 'mt-3 text-[0.8125rem] text-ink-3'} aria-live="polite">
          {dragging ? 'Drop the video to open it' : 'Or drop a video file here.'}
        </p>
        <Button variant="ghost" size="sm" className="mt-1" onClick={loadDemo}>
          Try the sample video
        </Button>
        {error ? (
          <p role="alert" className="mt-2 font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  )
}
