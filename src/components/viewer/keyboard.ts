import {
  SHORTCUTS,
  bindingKeys,
  shownBindings,
  type Binding,
  type Shortcut,
  type ShortcutAction,
} from '../chrome/shortcuts'

/*
  The keyboard drawn on the shortcuts page: where its keys sit, and which of
  them belong to a shortcut. The drawing is compact, not a real layout: it
  holds the letter rows and every key a shortcut uses, close to where a hand
  expects them.
*/

/** One key of the drawing. Positions are in key widths from the left edge of its row. */
export interface BoardKey {
  /**
   * `KeyboardEvent.key`, lower-cased, as bindings name keys. Two keys are not
   * named that way: 'shift', and 'mod' for the one modifier the drawing has
   * (Cmd on a Mac, Ctrl elsewhere).
   */
  id: string
  /** What is printed on it. Arrows and Backspace are drawn as icons, so theirs is empty. */
  legend: string
  x: number
  width: number
}

/** The width of the drawing, in key widths. Every row is laid out within it. */
export const BOARD_UNITS = 15

/** A key as [id, legend, width], or a number for that much empty space. A bare letter is a key one wide. */
type Spec = string | number | [id: string, legend: string, width?: number]

function lay(specs: readonly Spec[]): BoardKey[] {
  const keys: BoardKey[] = []
  let x = 0
  for (const spec of specs) {
    if (typeof spec === 'number') {
      x += spec
      continue
    }
    const [id, legend, width = 1] = typeof spec === 'string' ? [spec, spec.toUpperCase()] : spec
    keys.push({ id, legend, x, width })
    x += width
  }
  return keys
}

const letters = (row: string): string[] => row.split('')

/** The rows of the drawing, top to bottom, for this system's modifier key. */
export function boardRows(mac: boolean): BoardKey[][] {
  return [
    lay([['escape', 'Esc', 1.5], ...letters('qwertyuiop'), '[', ']', ['backspace', '', 1.5]]),
    // Home, End and Delete take the place of the keys right of L, where the drawing has room for them.
    lay([1.75, ...letters('asdfghjkl'), 0.25, ['home', 'Home', 4 / 3], ['end', 'End', 4 / 3], ['delete', 'Del', 4 / 3]]),
    lay([['shift', 'Shift', 2.25], ...letters('zxcvbnm'), ',', '.', '/', 0.75, ['arrowup', '']]),
    lay([['mod', mac ? 'Cmd' : 'Ctrl', 2.25], [' ', 'Space', 9.25], 0.5, ['arrowleft', ''], ['arrowdown', ''], ['arrowright', '']]),
  ]
}

/** A key of a binding: where it is on the drawing, and its name as printed on a keyboard. */
export interface BindingKey {
  id: string
  name: string
}

/** The keys of a binding in pressing order: the modifier, Shift, then the key itself. */
export function keysOf(binding: Binding, mac: boolean): BindingKey[] {
  const ids = [...(binding.modifier === 'none' ? [] : ['mod']), ...(binding.shift ? ['shift'] : []), binding.key]
  const names = bindingKeys(binding, mac)
  return ids.map((id, index) => ({ id, name: names[index] }))
}

/** A shortcut to light up, and which of its bindings: an index into `shortcut.bindings`. */
export interface Highlight {
  action: ShortcutAction
  binding: number
}

/** What the page rests on with nothing pointed at: the first shortcut in the list. */
export const RESTING: Highlight = { action: SHORTCUTS[0].action, binding: 0 }

export interface Lit {
  shortcut: Shortcut
  /** Index into `shortcut.bindings` of the binding whose keys are lit. */
  binding: number
  /** Ids of the drawing's keys to light. */
  keys: string[]
}

/**
 * The shortcut and keys a highlight lights on this system. A binding that is
 * not printed here (Ctrl+Y on a Mac) falls back to the shortcut's first
 * printed one, so what lights up is always something the page shows.
 */
export function litBy(highlight: Highlight, mac: boolean): Lit {
  const shortcut = SHORTCUTS.find((candidate) => candidate.action === highlight.action) ?? SHORTCUTS[0]
  const shown = shownBindings(shortcut, mac)
  const chosen = shown.find(({ index }) => index === highlight.binding) ?? shown[0]
  return { shortcut, binding: chosen.index, keys: keysOf(chosen.binding, mac).map((key) => key.id) }
}
