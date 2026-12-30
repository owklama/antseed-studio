import type { ShortcutMatch } from './shortcuts'

/*
  While the shortcuts page is up, pressing a shortcut does nothing to the
  project: the key handler passes the press here and the page lights the keys
  that were pressed. Kept out of the store because it is not state, only a
  moment: nothing needs to remember it.
*/

type Listener = (pressed: ShortcutMatch) => void

const listeners = new Set<Listener>()

/** Hear about shortcuts pressed while the page is up. Returns the way to stop hearing. */
export function onShortcutTried(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Tell whoever is listening that a shortcut's keys were pressed. */
export function shortcutTried(pressed: ShortcutMatch): void {
  for (const listener of listeners) listener(pressed)
}
