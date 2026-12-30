import { useEffect } from 'react'
import { useStudio } from '../../studio/store'
import { performShortcut } from './performShortcut'
import { matchShortcut, type ShortcutAction } from './shortcuts'
import { shortcutTried } from './tryShortcut'

// A checkbox, a radio button and a range slider are inputs nobody types in: each keeps the keys that
// work it (below) and leaves the others to the room, so the room's keys are not dead after a click on one.
const TYPING =
  'input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])'
/** The actions on the arrows, Home and End: the keys that also move a slider or step through a set of choices. */
const MOVES: ReadonlySet<ShortcutAction> = new Set(['step-back', 'step-forward', 'jump-back', 'jump-forward', 'go-to-start', 'go-to-end'])
const PRESSABLE =
  'button, a[href], summary, [role="button"], [role="radio"], [role="tab"], [role="checkbox"], [role="switch"], [role="slider"]'

function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TYPING) !== null
}

/**
 * Someone moving through the room with the keyboard expects Space to press the
 * button they tabbed to and the arrows to move the slider they are on. Focus
 * left behind by a mouse click (not focus-visible) does not claim those keys,
 * so Space still plays after clicking a tool or a strip.
 */
function focusedControlKeeps(target: EventTarget | null, action: ShortcutAction): boolean {
  if (!(target instanceof Element)) return false
  // Space ticks a checkbox or a radio button however it came to be focused, so it must not also play the video.
  if (action === 'toggle-play' && target.matches('input[type="checkbox"], input[type="radio"]')) return true
  // Likewise the browser moves a range slider, or the choice among radio buttons, on these keys whatever focused it.
  if (MOVES.has(action) && target.matches('input[type="range"], input[type="radio"]')) return true
  if (!target.matches(':focus-visible')) return false
  switch (action) {
    case 'toggle-play':
      return target.matches(PRESSABLE)
    default:
      return MOVES.has(action) && target.matches('[role="slider"]')
  }
}

/** Held keys repeat. Moving and undoing may repeat; these act once per press. */
const ONCE_PER_PRESS: ReadonlySet<ShortcutAction> = new Set(['toggle-play', 'cut', 'remove-layer', 'dismiss'])

/** Wires the keyboard to the store. Mounted once by App. */
export function useShortcuts() {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // A control that already handled the key (the split divider, for one) wins.
      if (event.defaultPrevented || event.isComposing) return
      if (isTyping(event.target)) return
      // An open dialog owns the keyboard, Escape included.
      if (document.querySelector('dialog[open]')) return
      // So does an open menu while the focus is in it: a letter or an arrow there is not meant for the video behind.
      if (event.target instanceof Element && event.target.closest('[role="menu"], [role="listbox"]')) return

      const pressed = matchShortcut(event)
      if (!pressed) return
      const { action } = pressed.shortcut
      if (focusedControlKeeps(event.target, action)) return

      if (event.repeat && ONCE_PER_PRESS.has(action)) {
        event.preventDefault()
        return
      }
      // On the shortcuts page a press is only shown, not carried out. Escape is the way off the page.
      if (useStudio.getState().stageView === 'shortcuts' && action !== 'dismiss') shortcutTried(pressed)
      else if (!performShortcut(action)) return

      // Stops Space and the arrows scrolling the page, and the browser's own undo.
      event.preventDefault()
      // Firefox presses a focused button when Space is released, whatever keydown
      // did. Dropping the focus the mouse left there keeps Space from doing both.
      if (action === 'toggle-play' && event.target instanceof HTMLElement && event.target.matches(PRESSABLE)) {
        event.target.blur()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
