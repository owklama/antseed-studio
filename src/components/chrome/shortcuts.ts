/*
  The keyboard, in one table. The handler matches key presses against these
  bindings and the shortcuts page prints the same bindings, so the two
  cannot drift apart.
*/

export type ShortcutAction =
  | 'toggle-play'
  | 'step-back'
  | 'step-forward'
  | 'jump-back'
  | 'jump-forward'
  | 'go-to-start'
  | 'go-to-end'
  | 'cut'
  | 'undo'
  | 'redo'
  | 'remove-layer'
  | 'dismiss'
  | 'brush-paint'
  | 'brush-erase'
  | 'brush-smaller'
  | 'brush-larger'

/** How far the arrow keys move the playhead, in seconds. */
export const STEP_SECONDS = 0.1
/** How far they move it with Shift held. */
export const JUMP_SECONDS = 1
/** How much the bracket keys change the brush, as a fraction of the picture's width. */
export const BRUSH_STEP = 0.02

/**
 * 'primary' is Cmd on a Mac and Ctrl elsewhere; either one is accepted.
 * 'ctrl' is the Ctrl key only, for Ctrl+Y.
 */
type Modifier = 'none' | 'primary' | 'ctrl'

export interface Binding {
  /** `KeyboardEvent.key`, lower-cased. */
  key: string
  modifier: Modifier
  shift: boolean
}

/** Where a shortcut is listed. 'painting' ones work only while a mask is being painted; the rest whenever the editor shows. */
export type ShortcutGroup = 'playback' | 'editing' | 'painting'

/** The groups in the order they are listed, each with the name it is listed under. */
export const SHORTCUT_GROUPS: readonly { id: ShortcutGroup; title: string; note?: string }[] = [
  { id: 'playback', title: 'Playback' },
  { id: 'editing', title: 'Editing' },
  { id: 'painting', title: 'Painting in Edit with prompt', note: 'Undo takes back the last stroke first.' },
]

export interface Shortcut {
  action: ShortcutAction
  group: ShortcutGroup
  description: string
  /** Any one of these triggers the action. */
  bindings: Binding[]
}

/** The parts of a KeyboardEvent the mapping reads. */
export interface KeyInput {
  key: string
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

function plain(key: string): Binding {
  return { key, modifier: 'none', shift: false }
}

export const SHORTCUTS: readonly Shortcut[] = [
  { action: 'toggle-play', group: 'playback', description: 'Play or pause', bindings: [plain(' ')] },
  { action: 'step-back', group: 'playback', description: `Move back ${STEP_SECONDS} seconds`, bindings: [plain('arrowleft')] },
  { action: 'step-forward', group: 'playback', description: `Move forward ${STEP_SECONDS} seconds`, bindings: [plain('arrowright')] },
  {
    action: 'jump-back', group: 'playback',
    description: `Move back ${JUMP_SECONDS} second`,
    bindings: [{ key: 'arrowleft', modifier: 'none', shift: true }],
  },
  {
    action: 'jump-forward', group: 'playback',
    description: `Move forward ${JUMP_SECONDS} second`,
    bindings: [{ key: 'arrowright', modifier: 'none', shift: true }],
  },
  { action: 'go-to-start', group: 'playback', description: 'Go to the start', bindings: [plain('home')] },
  { action: 'go-to-end', group: 'playback', description: 'Go to the end', bindings: [plain('end')] },
  { action: 'cut', group: 'editing', description: 'Cut at the playhead', bindings: [plain('c')] },
  { action: 'undo', group: 'editing', description: 'Undo', bindings: [{ key: 'z', modifier: 'primary', shift: false }] },
  {
    action: 'redo', group: 'editing',
    description: 'Redo',
    bindings: [
      { key: 'z', modifier: 'primary', shift: true },
      { key: 'y', modifier: 'ctrl', shift: false },
    ],
  },
  { action: 'remove-layer', group: 'editing', description: 'Remove the selected edit', bindings: [plain('delete'), plain('backspace')] },
  {
    action: 'dismiss', group: 'editing',
    description: 'Close what is open, or clear the selection',
    bindings: [plain('escape')],
  },
  { action: 'brush-paint', group: 'painting', description: 'Paint', bindings: [plain('b')] },
  { action: 'brush-erase', group: 'painting', description: 'Erase', bindings: [plain('e')] },
  { action: 'brush-smaller', group: 'painting', description: 'Make the brush smaller', bindings: [plain('[')] },
  { action: 'brush-larger', group: 'painting', description: 'Make the brush larger', bindings: [plain(']')] },
]

function matches(binding: Binding, input: KeyInput): boolean {
  // Alt is part of no shortcut; with it held the key belongs to the browser or the system.
  if (input.altKey) return false
  if (input.key.toLowerCase() !== binding.key) return false
  if (input.shiftKey !== binding.shift) return false
  switch (binding.modifier) {
    case 'none':
      return !input.ctrlKey && !input.metaKey
    case 'primary':
      return input.ctrlKey !== input.metaKey
    case 'ctrl':
      return input.ctrlKey && !input.metaKey
  }
}

/** A shortcut and which of its bindings a key press matched: an index into `shortcut.bindings`. */
export interface ShortcutMatch {
  shortcut: Shortcut
  binding: number
}

/** The shortcut a key press belongs to, or null when it is not a shortcut. */
export function matchShortcut(input: KeyInput): ShortcutMatch | null {
  for (const shortcut of SHORTCUTS) {
    const binding = shortcut.bindings.findIndex((candidate) => matches(candidate, input))
    if (binding !== -1) return { shortcut, binding }
  }
  return null
}

/** The action a key press asks for, or null when it is not a shortcut. */
export function shortcutAction(input: KeyInput): ShortcutAction | null {
  return matchShortcut(input)?.shortcut.action ?? null
}

/**
 * True on Apple systems, where the primary modifier is Cmd. Takes the
 * platform as the browser names it ("MacIntel", "macOS", "iPhone", "Win32").
 * Unknown or missing counts as not Apple, which is also what the server renders.
 */
export function isApplePlatform(platform: string | null | undefined): boolean {
  return typeof platform === 'string' && /mac|iphone|ipad|ipod/i.test(platform)
}

/**
 * The bindings to print for a shortcut on this system, each with its index in
 * `shortcut.bindings`. Every binding works everywhere; this only leaves out
 * the Ctrl-only ones on a Mac, where the same row already shows Cmd and the
 * two together would read as a choice the person has to make.
 */
export function shownBindings(shortcut: Shortcut, mac: boolean): { binding: Binding; index: number }[] {
  return shortcut.bindings
    .map((binding, index) => ({ binding, index }))
    .filter(({ binding }) => !(mac && binding.modifier === 'ctrl'))
}

const KEY_NAMES: Record<string, string> = {
  ' ': 'Space',
  arrowleft: 'Left arrow',
  arrowright: 'Right arrow',
  home: 'Home',
  end: 'End',
  delete: 'Delete',
  backspace: 'Backspace',
  escape: 'Escape',
}

/** The keys of a binding as they are printed on a keyboard, in pressing order. */
export function bindingKeys(binding: Binding, mac: boolean): string[] {
  const keys: string[] = []
  if (binding.modifier === 'primary') keys.push(mac ? 'Cmd' : 'Ctrl')
  if (binding.modifier === 'ctrl') keys.push('Ctrl')
  if (binding.shift) keys.push('Shift')
  keys.push(KEY_NAMES[binding.key] ?? binding.key.toUpperCase())
  return keys
}
