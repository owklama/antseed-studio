export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** Whether the person has asked their system for less motion. Read as a movement would start, so a change is picked up. */
export function prefersReducedMotion(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches
}
