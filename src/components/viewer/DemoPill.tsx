import { RefreshCw } from 'lucide-react'
import { useRef } from 'react'
import { GLASS } from './glass'

interface DemoPillProps {
  /** Open the chosen file in place of the demo. */
  onUpload: (file: File | undefined) => void
}

/**
 * Floats over the foot of the picture while the sample project is open, where
 * the view switch otherwise is: says the video is a sample and offers to swap
 * it for the user's own. No confirmation, since the sample's edits are nobody's work.
 */
export function DemoPill({ onUpload }: DemoPillProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div
      // 40px: the 32px button with 4px around it; the words start 16px in.
      className={`absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full py-1 pr-1 pl-4 ${GLASS}`}
      // The picture underneath toggles play when clicked. This also catches the file input's own click.
      onClick={(event) => event.stopPropagation()}
    >
      <span className="text-sm leading-4 font-medium whitespace-nowrap text-white/50">Sample video</span>
      <button
        type="button"
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-seed px-3 py-1.5 text-sm leading-4 font-medium whitespace-nowrap text-on-seed transition-colors hover:bg-seed-bright"
        onClick={() => inputRef.current?.click()}
      >
        <RefreshCw size={16} aria-hidden="true" />
        Upload yours
      </button>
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
          onUpload(file)
        }}
      />
    </div>
  )
}
