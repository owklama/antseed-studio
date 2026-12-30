import { describe, expect, it } from 'vitest'
import { SHORTCUTS, type ShortcutAction } from '../chrome/shortcuts'
import { BOARD_UNITS, RESTING, boardRows, keysOf, litBy } from './keyboard'

const shortcut = (action: ShortcutAction) => SHORTCUTS.find((candidate) => candidate.action === action)!

describe('boardRows', () => {
  it('lays every row inside the drawing, left to right, without keys overlapping', () => {
    for (const row of boardRows(false)) {
      let edge = 0
      for (const key of row) {
        expect(key.x, key.id).toBeGreaterThanOrEqual(edge - 1e-9)
        edge = key.x + key.width
      }
      expect(edge).toBeLessThanOrEqual(BOARD_UNITS + 1e-9)
    }
  })

  it('fills each row to the same right edge', () => {
    const rows = boardRows(false)
    // The third row ends at the up arrow, one key short of the edge, over the down arrow.
    expect(rows.map((row) => Math.round((row.at(-1)!.x + row.at(-1)!.width) * 1000) / 1000)).toEqual([15, 15, 14, 15])
    const up = rows[2].find((key) => key.id === 'arrowup')!
    const down = rows[3].find((key) => key.id === 'arrowdown')!
    expect(up.x).toBe(down.x)
  })

  it('has each key once', () => {
    const ids = boardRows(false).flat().map((key) => key.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has every key that any shortcut uses, so a new shortcut cannot point at a key that is not drawn', () => {
    for (const mac of [true, false]) {
      const ids = new Set(boardRows(mac).flat().map((key) => key.id))
      for (const item of SHORTCUTS) {
        for (const binding of item.bindings) {
          for (const key of keysOf(binding, mac)) expect(ids.has(key.id), `${item.action}: ${key.id}`).toBe(true)
        }
      }
    }
  })

  it('prints the system\'s own modifier on its one modifier key', () => {
    const legend = (mac: boolean) => boardRows(mac).flat().find((key) => key.id === 'mod')?.legend
    expect(legend(true)).toBe('Cmd')
    expect(legend(false)).toBe('Ctrl')
  })

  it('prints letters in capitals and spells the named keys', () => {
    const legends = Object.fromEntries(boardRows(false).flat().map((key) => [key.id, key.legend]))
    expect(legends).toMatchObject({ c: 'C', z: 'Z', '[': '[', escape: 'Esc', home: 'Home', end: 'End', delete: 'Del', ' ': 'Space' })
    // Drawn as icons.
    expect(legends).toMatchObject({ arrowleft: '', arrowright: '', backspace: '' })
  })
})

describe('keysOf', () => {
  it('gives the keys in pressing order with their printed names', () => {
    expect(keysOf(shortcut('redo').bindings[0], true)).toEqual([
      { id: 'mod', name: 'Cmd' },
      { id: 'shift', name: 'Shift' },
      { id: 'z', name: 'Z' },
    ])
    expect(keysOf(shortcut('jump-back').bindings[0], false)).toEqual([
      { id: 'shift', name: 'Shift' },
      { id: 'arrowleft', name: 'Left arrow' },
    ])
    expect(keysOf(shortcut('toggle-play').bindings[0], false)).toEqual([{ id: ' ', name: 'Space' }])
  })

  it('treats the Ctrl-only binding as the modifier key where the modifier is Ctrl', () => {
    expect(keysOf(shortcut('redo').bindings[1], false)).toEqual([
      { id: 'mod', name: 'Ctrl' },
      { id: 'y', name: 'Y' },
    ])
  })
})

describe('litBy', () => {
  const keys = (action: ShortcutAction, binding = 0, mac = false) => litBy({ action, binding }, mac).keys

  it('rests on the first shortcut in the list', () => {
    expect(RESTING).toEqual({ action: SHORTCUTS[0].action, binding: 0 })
    expect(litBy(RESTING, false).keys).toEqual([' '])
  })

  it('lights the keys of the shortcut pointed at', () => {
    expect(keys('step-back')).toEqual(['arrowleft'])
    expect(keys('jump-forward')).toEqual(['shift', 'arrowright'])
    expect(keys('cut')).toEqual(['c'])
    expect(keys('undo')).toEqual(['mod', 'z'])
    expect(keys('dismiss')).toEqual(['escape'])
    expect(keys('brush-smaller')).toEqual(['['])
  })

  it('lights one alternative at a time, not both as if they were one chord', () => {
    expect(keys('remove-layer', 0)).toEqual(['delete'])
    expect(keys('remove-layer', 1)).toEqual(['backspace'])
    expect(keys('redo', 0)).toEqual(['mod', 'shift', 'z'])
    expect(keys('redo', 1)).toEqual(['mod', 'y'])
  })

  it('falls back to the first printed binding for one this system does not print', () => {
    // Ctrl+Y works on a Mac but is not printed there, and the drawing has no Ctrl key to light.
    const lit = litBy({ action: 'redo', binding: 1 }, true)
    expect(lit.binding).toBe(0)
    expect(lit.keys).toEqual(['mod', 'shift', 'z'])
    expect(litBy({ action: 'cut', binding: 7 }, false)).toMatchObject({ binding: 0, keys: ['c'] })
  })

  it('says which shortcut and binding it settled on', () => {
    expect(litBy({ action: 'remove-layer', binding: 1 }, false)).toMatchObject({
      shortcut: { action: 'remove-layer' },
      binding: 1,
    })
  })
})
