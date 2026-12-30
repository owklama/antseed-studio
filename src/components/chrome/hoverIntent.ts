/*
  When a menu that opens on hover should open and close. A pointer crossing
  the bar on its way elsewhere should not open anything, and one that slips
  off the menu for a moment should not lose it, so both wait a little.
  Kept apart from the component so the timing can be tested with a fake clock.
*/

/** How long the pointer rests on a menu's name before the menu opens. */
export const OPEN_DELAY_MS = 80
/** How long after the pointer has left the name, the menu and its card before the menu closes. */
export const CLOSE_DELAY_MS = 150

export interface HoverIntent<Id> {
  /** The pointer came onto a menu's name, or onto the open menu (`id` is then the open one). */
  enter(id: Id): void
  /** The pointer left the name or the menu. */
  leave(): void
  /** Open without waiting: a key, or a finger's press. */
  openNow(id: Id): void
  /** Close without waiting: Escape, a press outside, an item chosen. */
  closeNow(): void
  /** Drop anything still waiting. Call when the menus go away. */
  dispose(): void
}

interface Clock {
  setTimeout: (run: () => void, ms: number) => unknown
  clearTimeout: (handle: never) => void
}

/**
 * `current` reads which menu is open and `show` changes it. One timer at
 * most is ever waiting: whatever the pointer did last decides.
 */
export function createHoverIntent<Id>(
  current: () => Id | null,
  show: (id: Id | null) => void,
  clock: Clock = { setTimeout: (run, ms) => setTimeout(run, ms), clearTimeout: (handle) => clearTimeout(handle) },
): HoverIntent<Id> {
  let waiting: unknown = null

  function forget() {
    if (waiting !== null) clock.clearTimeout(waiting as never)
    waiting = null
  }
  function later(run: () => void, ms: number) {
    forget()
    waiting = clock.setTimeout(() => {
      waiting = null
      run()
    }, ms)
  }
  function set(id: Id | null) {
    if (current() !== id) show(id)
  }

  return {
    enter(id) {
      const open = current()
      if (open === id) {
        // Back on what is open: it stays.
        forget()
      } else if (open !== null) {
        // From one menu's name to the other's: swap at once, so there is no gap with nothing open.
        forget()
        set(id)
      } else {
        later(() => set(id), OPEN_DELAY_MS)
      }
    },
    leave() {
      if (current() === null) forget()
      else later(() => set(null), CLOSE_DELAY_MS)
    },
    openNow(id) {
      forget()
      set(id)
    },
    closeNow() {
      forget()
      set(null)
    },
    dispose: forget,
  }
}
