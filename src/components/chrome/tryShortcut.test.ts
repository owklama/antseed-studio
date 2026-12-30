import { describe, expect, it, vi } from 'vitest'
import { SHORTCUTS } from './shortcuts'
import { onShortcutTried, shortcutTried } from './tryShortcut'

const PRESSED = { shortcut: SHORTCUTS[0], binding: 0 }

describe('trying a shortcut on the shortcuts page', () => {
  it('tells whoever is listening which shortcut was pressed', () => {
    const heard = vi.fn()
    const stop = onShortcutTried(heard)
    shortcutTried(PRESSED)
    expect(heard).toHaveBeenCalledExactlyOnceWith(PRESSED)
    stop()
  })

  it('stops telling a listener that has left', () => {
    const heard = vi.fn()
    onShortcutTried(heard)()
    shortcutTried(PRESSED)
    expect(heard).not.toHaveBeenCalled()
  })

  it('is harmless with nobody listening', () => {
    expect(() => shortcutTried(PRESSED)).not.toThrow()
  })
})
