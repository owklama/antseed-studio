import { describe, expect, it } from 'vitest'
import {
  SHORTCUTS,
  SHORTCUT_GROUPS,
  bindingKeys,
  isApplePlatform,
  matchShortcut,
  shortcutAction,
  shownBindings,
  type KeyInput,
} from './shortcuts'

function press(key: string, modifiers: Partial<Omit<KeyInput, 'key'>> = {}): KeyInput {
  return { key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...modifiers }
}

describe('shortcutAction', () => {
  it('maps the plain keys', () => {
    expect(shortcutAction(press(' '))).toBe('toggle-play')
    expect(shortcutAction(press('ArrowLeft'))).toBe('step-back')
    expect(shortcutAction(press('ArrowRight'))).toBe('step-forward')
    expect(shortcutAction(press('Home'))).toBe('go-to-start')
    expect(shortcutAction(press('End'))).toBe('go-to-end')
    expect(shortcutAction(press('c'))).toBe('cut')
    expect(shortcutAction(press('Delete'))).toBe('remove-layer')
    expect(shortcutAction(press('Backspace'))).toBe('remove-layer')
    expect(shortcutAction(press('Escape'))).toBe('dismiss')
  })

  it('maps the brush keys', () => {
    expect(shortcutAction(press('b'))).toBe('brush-paint')
    expect(shortcutAction(press('E'))).toBe('brush-erase')
    expect(shortcutAction(press('['))).toBe('brush-smaller')
    expect(shortcutAction(press(']'))).toBe('brush-larger')
    // Braces are the same keys with Shift, and Shift is not part of these.
    expect(shortcutAction(press('{', { shiftKey: true }))).toBeNull()
  })

  it('moves a whole second with Shift', () => {
    expect(shortcutAction(press('ArrowLeft', { shiftKey: true }))).toBe('jump-back')
    expect(shortcutAction(press('ArrowRight', { shiftKey: true }))).toBe('jump-forward')
  })

  it('takes Cmd or Ctrl for undo and redo', () => {
    expect(shortcutAction(press('z', { metaKey: true }))).toBe('undo')
    expect(shortcutAction(press('z', { ctrlKey: true }))).toBe('undo')
    // With Shift held the browser reports the capital letter.
    expect(shortcutAction(press('Z', { metaKey: true, shiftKey: true }))).toBe('redo')
    expect(shortcutAction(press('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo')
    expect(shortcutAction(press('y', { ctrlKey: true }))).toBe('redo')
  })

  it('reads letters the same with Caps Lock on', () => {
    expect(shortcutAction(press('C'))).toBe('cut')
  })

  it('ignores a key when a modifier outside the shortcut is held', () => {
    expect(shortcutAction(press(' ', { shiftKey: true }))).toBeNull()
    expect(shortcutAction(press('c', { metaKey: true }))).toBeNull()
    expect(shortcutAction(press('c', { ctrlKey: true }))).toBeNull()
    expect(shortcutAction(press('C', { shiftKey: true }))).toBeNull()
    expect(shortcutAction(press('ArrowLeft', { metaKey: true }))).toBeNull()
    expect(shortcutAction(press('ArrowRight', { altKey: true }))).toBeNull()
    expect(shortcutAction(press('Backspace', { metaKey: true }))).toBeNull()
    expect(shortcutAction(press('z', { metaKey: true, altKey: true }))).toBeNull()
    expect(shortcutAction(press('z', { metaKey: true, ctrlKey: true }))).toBeNull()
    expect(shortcutAction(press('y', { metaKey: true }))).toBeNull()
    expect(shortcutAction(press('y', { ctrlKey: true, shiftKey: true }))).toBeNull()
    expect(shortcutAction(press('Escape', { shiftKey: true }))).toBeNull()
  })

  it('ignores keys that are not shortcuts', () => {
    expect(shortcutAction(press('z'))).toBeNull()
    expect(shortcutAction(press('y'))).toBeNull()
    expect(shortcutAction(press('x'))).toBeNull()
    expect(shortcutAction(press('Enter'))).toBeNull()
    expect(shortcutAction(press('Shift', { shiftKey: true }))).toBeNull()
  })
})

describe('SHORTCUTS', () => {
  it('never binds the same key press to two actions', () => {
    const seen = new Set<string>()
    for (const shortcut of SHORTCUTS) {
      for (const binding of shortcut.bindings) {
        // 'primary' also accepts Ctrl, so it must not collide with a Ctrl-only binding.
        const modifiers = binding.modifier === 'primary' ? ['meta', 'ctrl'] : [binding.modifier]
        for (const modifier of modifiers) {
          const id = `${modifier}+${binding.shift ? 'shift+' : ''}${binding.key}`
          expect(seen.has(id), id).toBe(false)
          seen.add(id)
        }
      }
    }
  })

  it('sets the painting keys apart from the keys that always work', () => {
    const painting = SHORTCUTS.filter((shortcut) => shortcut.group === 'painting').map((shortcut) => shortcut.action)
    expect(painting).toEqual(['brush-paint', 'brush-erase', 'brush-smaller', 'brush-larger'])
  })

  it('names the bracket keys by their own character', () => {
    const smaller = SHORTCUTS.find((shortcut) => shortcut.action === 'brush-smaller')
    expect(bindingKeys(smaller!.bindings[0], true)).toEqual(['['])
  })

  it('gives every action at least one binding and a description', () => {
    for (const shortcut of SHORTCUTS) {
      expect(shortcut.bindings.length).toBeGreaterThan(0)
      expect(shortcut.description).not.toBe('')
    }
  })
})

describe('bindingKeys', () => {
  const redo = SHORTCUTS.find((s) => s.action === 'redo')!
  const play = SHORTCUTS.find((s) => s.action === 'toggle-play')!
  const cut = SHORTCUTS.find((s) => s.action === 'cut')!

  it('names the primary modifier for the platform', () => {
    expect(bindingKeys(redo.bindings[0], true)).toEqual(['Cmd', 'Shift', 'Z'])
    expect(bindingKeys(redo.bindings[0], false)).toEqual(['Ctrl', 'Shift', 'Z'])
    expect(bindingKeys(redo.bindings[1], true)).toEqual(['Ctrl', 'Y'])
  })

  it('names keys as printed on the keyboard', () => {
    expect(bindingKeys(play.bindings[0], false)).toEqual(['Space'])
    expect(bindingKeys(cut.bindings[0], false)).toEqual(['C'])
  })
})

describe('matchShortcut', () => {
  it('says which of a shortcut\'s bindings was pressed', () => {
    expect(matchShortcut(press('Delete'))).toMatchObject({ shortcut: { action: 'remove-layer' }, binding: 0 })
    expect(matchShortcut(press('Backspace'))).toMatchObject({ shortcut: { action: 'remove-layer' }, binding: 1 })
    expect(matchShortcut(press('z', { metaKey: true, shiftKey: true }))).toMatchObject({
      shortcut: { action: 'redo' },
      binding: 0,
    })
    expect(matchShortcut(press('y', { ctrlKey: true }))).toMatchObject({ shortcut: { action: 'redo' }, binding: 1 })
  })

  it('is null for a key that is not a shortcut', () => {
    expect(matchShortcut(press('q'))).toBeNull()
  })
})

describe('SHORTCUT_GROUPS', () => {
  it('lists playback, then editing, then painting', () => {
    expect(SHORTCUT_GROUPS.map((group) => group.title)).toEqual([
      'Playback',
      'Editing',
      'Painting in Edit with prompt',
    ])
  })

  it('has a place for every shortcut, and no empty group', () => {
    const ids = SHORTCUT_GROUPS.map((group) => group.id)
    for (const shortcut of SHORTCUTS) expect(ids, shortcut.action).toContain(shortcut.group)
    for (const id of ids) expect(SHORTCUTS.some((shortcut) => shortcut.group === id), id).toBe(true)
  })

  it('puts moving through the video under playback and changes to the project under editing', () => {
    const inGroup = (id: string) => SHORTCUTS.filter((shortcut) => shortcut.group === id).map((s) => s.action)
    expect(inGroup('playback')).toEqual([
      'toggle-play',
      'step-back',
      'step-forward',
      'jump-back',
      'jump-forward',
      'go-to-start',
      'go-to-end',
    ])
    expect(inGroup('editing')).toEqual(['cut', 'undo', 'redo', 'remove-layer', 'dismiss'])
  })

  it('keeps the note about undo with the painting keys', () => {
    expect(SHORTCUT_GROUPS.find((group) => group.id === 'painting')?.note).toBe('Undo takes back the last stroke first.')
    expect(SHORTCUT_GROUPS.filter((group) => group.note)).toHaveLength(1)
  })
})

describe('isApplePlatform', () => {
  it('knows Apple systems by the names browsers give them', () => {
    for (const platform of ['MacIntel', 'macOS', 'MacPPC', 'iPhone', 'iPad', 'iPod']) {
      expect(isApplePlatform(platform), platform).toBe(true)
    }
  })

  it('takes everything else, and not knowing, as not Apple', () => {
    for (const platform of ['Win32', 'Windows', 'Linux x86_64', 'Android', 'Chrome OS', 'darwin', '', null, undefined]) {
      expect(isApplePlatform(platform), String(platform)).toBe(false)
    }
  })
})

describe('shownBindings', () => {
  const redo = SHORTCUTS.find((shortcut) => shortcut.action === 'redo')!
  const names = (mac: boolean) => shownBindings(redo, mac).map(({ binding }) => bindingKeys(binding, mac))

  it('prints both ways to redo where the modifier is Ctrl', () => {
    expect(names(false)).toEqual([
      ['Ctrl', 'Shift', 'Z'],
      ['Ctrl', 'Y'],
    ])
  })

  it('prints only the Cmd one on a Mac, and remembers where it sits in the shortcut', () => {
    expect(names(true)).toEqual([['Cmd', 'Shift', 'Z']])
    expect(shownBindings(redo, true).map(({ index }) => index)).toEqual([0])
    expect(shownBindings(redo, false).map(({ index }) => index)).toEqual([0, 1])
  })

  it('never puts Cmd and Ctrl in one row, and never leaves a row without keys', () => {
    for (const mac of [true, false]) {
      for (const shortcut of SHORTCUTS) {
        const keys = shownBindings(shortcut, mac).flatMap(({ binding }) => bindingKeys(binding, mac))
        expect(keys.length, shortcut.action).toBeGreaterThan(0)
        expect(keys.includes('Cmd') && keys.includes('Ctrl'), shortcut.action).toBe(false)
        expect(keys.includes(mac ? 'Ctrl' : 'Cmd'), shortcut.action).toBe(false)
      }
    }
  })

  it('leaves alternatives that use no modifier alone', () => {
    const remove = SHORTCUTS.find((shortcut) => shortcut.action === 'remove-layer')!
    expect(shownBindings(remove, true)).toHaveLength(2)
  })
})
