/*
  The stage toolbar is one size down from the rest of the room: controls 32px
  tall with 8px corners. The shared Button's small size rounds to 10px and
  pads differently, so these few are written out here.
*/

// The word of a tab sits in a span with 4px each side (TAB_WORD), which is also its distance from the icon.
const TAB =
  'inline-flex h-8 shrink-0 items-center rounded-[8px] px-2 py-1 text-xs leading-4 font-medium whitespace-nowrap transition-colors'

/** The tab for what the stage is showing: white on a lifted surface. */
export const TAB_CURRENT = `${TAB} bg-raised text-white`

/** Any other tab: words only, at half strength. */
export const TAB_QUIET = `${TAB} text-white/50 hover:text-white`

export const TAB_WORD = 'px-1'

const ACTION =
  'inline-flex h-8 shrink-0 items-center rounded-[8px] px-3 py-1.5 text-sm leading-4 font-medium whitespace-nowrap transition-colors disabled:opacity-40'

export const EDITS_BUTTON = `${ACTION} tnum gap-1.5 bg-raised text-ink hover:bg-hover`

// White with soft black text (#1a1a1a, a touch lighter than the room's on-paper) and a faint drop.
export const EXPORT_BUTTON = `${ACTION} gap-2 bg-paper text-[#1a1a1a] shadow-[0_2px_4px_rgb(0_0_0/0.1)] hover:bg-ink`
