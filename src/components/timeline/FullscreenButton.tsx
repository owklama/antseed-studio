import { Maximize, Minimize } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IconButton } from '../../ui/Button'
import { STAGE_ID } from '../../lib/dom'

/** Puts the stage in full screen, and brings it back. Absent where the browser does not allow full screen. */
export function FullscreenButton() {
  const [allowed] = useState(() => typeof document !== 'undefined' && document.fullscreenEnabled === true)
  const [active, setActive] = useState(() => typeof document !== 'undefined' && document.fullscreenElement != null)

  // Full screen also ends from the Escape key and the browser's own controls, so follow the event, not the click.
  useEffect(() => {
    const sync = () => setActive(document.fullscreenElement !== null)
    sync()
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  if (!allowed) return null
  return (
    <IconButton
      label={active ? 'Exit full screen' : 'Full screen'}
      shape="round"
      tone="filled"
      onClick={() => {
        // A refusal (no user gesture, a blocked frame) leaves things as they were, which is the right outcome.
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
        else void document.getElementById(STAGE_ID)?.requestFullscreen().catch(() => {})
      }}
    >
      {active ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
    </IconButton>
  )
}
