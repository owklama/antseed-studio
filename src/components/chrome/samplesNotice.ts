import { create } from 'zustand'

/*
  Whether the "Sample edits removed" notice under the wallet pill has been
  shown on an earlier visit. It is shown once; Settings can ask for it, and
  the other one-time tips, to be shown again.
*/

export const NOTICE_SEEN_KEY = 'antseed-studio.samples-notice-seen'

export function noticeSeen(): boolean {
  try {
    return window.localStorage.getItem(NOTICE_SEEN_KEY) !== null
  } catch {
    return false
  }
}

/** Goes up by one each time the notice is asked for again; the notice listens and starts over. */
export const useNoticeResets = create<{ resets: number }>()(() => ({ resets: 0 }))

/** Forgets that the notice was shown, so it shows again the next time it has something to say. */
export function showNoticeAgain(): void {
  try {
    window.localStorage.removeItem(NOTICE_SEEN_KEY)
  } catch {
    // Storage is off: it was never remembered as seen.
  }
  useNoticeResets.setState((s) => ({ resets: s.resets + 1 }))
}
