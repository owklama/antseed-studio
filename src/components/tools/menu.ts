/*
  The pure parts of the floating option menu: which option the keyboard moves
  to, and where the menu goes on screen.
*/

/**
 * The option a key moves to from the one at `index`, in a list of `count`.
 * Null when the key does not move. The ends do not wrap: holding an arrow
 * stops at the first or last option.
 */
export function moveIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null
  switch (key) {
    case 'ArrowDown':
      return Math.min(count - 1, index + 1)
    case 'ArrowUp':
      return Math.max(0, index < 0 ? 0 : index - 1)
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}

interface Size {
  width: number
  height: number
}

/** Space between the column and the menu, and between the menu and the window's edges. */
export const MENU_GAP_PX = 8

/**
 * Where a menu goes: beside the column, its top level with the control that
 * opened it. Near the bottom of the window it slides up until it fits, and in
 * a narrow window it slides left, so it is never cut off.
 */
export function placeMenu(
  anchorTop: number,
  columnRight: number,
  menu: Size,
  viewport: Size,
  gap = MENU_GAP_PX,
): { left: number; top: number } {
  const left = Math.max(gap, Math.min(columnRight + gap, viewport.width - gap - menu.width))
  const top = Math.max(gap, Math.min(anchorTop, viewport.height - gap - menu.height))
  return { left, top }
}

/**
 * Where a menu goes when it opens upward from a control near the bottom of
 * the window: its bottom edge just above the control, its left edge level
 * with the control's, slid back inside the window where it would not fit.
 */
export function placeAbove(anchor: { left: number; top: number }, menu: Size, viewport: Size, gap = MENU_GAP_PX): { left: number; top: number } {
  const left = Math.max(gap, Math.min(anchor.left, viewport.width - gap - menu.width))
  const top = Math.max(gap, anchor.top - gap - menu.height)
  return { left, top }
}

/**
 * Put a floating menu where it belongs for the control that opened it:
 * `beside` the settings column the control sits in, level with the control, or
 * `above` a control at the foot of the window. The column is the nearest
 * `aside`; its right edge is used, not the control's, so a control in the left
 * half of a row still opens its menu clear of the whole column. The position
 * is written straight to the element, before it is painted and never through
 * React, so a re-render cannot move it.
 */
export function positionMenu(menu: HTMLElement, anchor: HTMLElement, side: 'beside' | 'above'): void {
  const column = anchor.closest('aside')
  const columnRight = column
    ? column.getBoundingClientRect().right - parseFloat(getComputedStyle(column).paddingRight || '0')
    : anchor.getBoundingClientRect().right
  const size = { width: menu.offsetWidth, height: menu.offsetHeight }
  const viewport = { width: window.innerWidth, height: window.innerHeight }
  const { left, top } = side === 'above' ? placeAbove(anchor.getBoundingClientRect(), size, viewport) : placeMenu(anchor.getBoundingClientRect().top, columnRight, size, viewport)
  menu.style.left = `${left}px`
  menu.style.top = `${top}px`
}
