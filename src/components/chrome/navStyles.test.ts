import { describe, expect, it } from 'vitest'
import { NAV_BADGES, navWordClass } from './navStyles'

const classes = (current: boolean, open?: boolean) => navWordClass(current, open).split(' ')

describe('a word on the top bar', () => {
  it('is grey until it is pointed at', () => {
    const quiet = classes(false)
    expect(quiet).toContain('text-[#8a8a8a]')
    expect(quiet).toContain('hover:text-white')
    expect(quiet).not.toContain('text-white')
  })

  it('is white for the page being shown', () => {
    const current = classes(true)
    expect(current).toContain('text-white')
    expect(current).not.toContain('text-[#8a8a8a]')
  })

  it('turns white while its menu is open', () => {
    for (const current of [true, false]) {
      const open = classes(current, true)
      expect(open).toContain('text-white')
      expect(open).not.toContain('text-[#8a8a8a]')
    }
  })

  it('never carries two colours at once, and leaves the pill to the shared bubble', () => {
    for (const current of [true, false]) {
      for (const open of [true, false]) {
        const list = classes(current, open)
        expect(list.filter((name) => name.startsWith('text-') && name !== 'text-base')).toHaveLength(1)
        expect(list.filter((name) => name.includes('bg-'))).toEqual([])
      }
    }
  })

  it('wears no badge yet', () => {
    expect(NAV_BADGES).toEqual({})
  })
})
