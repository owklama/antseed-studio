/*
  Small sums for the top bar's menus: where focus goes with the arrow keys,
  and where the detail card sits.
*/

/** The item an arrow key moves to in a column of `count` items. It stops at the ends; it does not go round. */
export function stepIndex(index: number, count: number, step: 1 | -1): number {
  if (count === 0) return -1
  // Focus was not on an item: the first one, whichever way.
  if (index < 0) return 0
  return Math.min(count - 1, Math.max(0, index + step))
}

/** The gap kept between the detail card and the window's edges. */
export const CARD_MARGIN = 16

/**
 * Where the top of the detail card goes, in window coordinates: level with
 * the row it describes, moved up as far as needed to keep the whole card in
 * the window, and never above `ceiling` (the top of the menu).
 */
export function cardTop(rowTop: number, cardHeight: number, windowHeight: number, ceiling: number): number {
  const lowest = windowHeight - CARD_MARGIN - cardHeight
  return Math.max(ceiling, Math.min(rowTop, lowest))
}
