/*
  How the draft strip (the seconds picked for the next edit) is drawn at a
  given width. Kept apart from the component so the rules can be tested.
*/

/** The accent border around the draft. */
export const DRAFT_BORDER = 2
/** Each end's grip inside that border; with the border the accent end is 10px wide. */
export const DRAFT_GRIP = 8
/** Narrowest the draft is drawn, so its two borders never close up into a line. */
export const DRAFT_MIN_WIDTH = 8
/** Below this the two grips would touch; their dark bars are left out. */
const BARS_FROM_WIDTH = 28

/**
 * What fits between the grips: the icon, the name and the length; the icon
 * and the name (cut with an ellipsis when it runs out of room); the icon
 * alone; or nothing.
 */
export type DraftLabel = 'full' | 'name' | 'icon' | 'bare'

export function draftLabel(width: number): DraftLabel {
  if (width < 44) return 'bare'
  if (width < 80) return 'icon'
  if (width < 112) return 'name'
  return 'full'
}

/** Width of each grip: the full grip where there is room, else half of what is inside the border. */
export function draftGripWidth(width: number): number {
  return Math.max(0, Math.min(DRAFT_GRIP, (width - DRAFT_BORDER * 2) / 2))
}

export function draftGripHasBar(width: number): boolean {
  return width >= BARS_FROM_WIDTH
}

/** 2 -> "2s", 75 -> "1m 15s", 120 -> "2m". The length written after the tool's name. */
export function shortLength(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  if (whole < 60) return `${whole}s`
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`
}
