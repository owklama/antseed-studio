import { describe, expect, it } from 'vitest'
import { audibleLevel, muteLabel, volumeIcon, volumePercent } from './volume'

describe('audibleLevel', () => {
  it('is the volume when sound is on', () => {
    expect(audibleLevel(0.6, false)).toBe(0.6)
  })

  it('is zero when muted, whatever the stored volume', () => {
    expect(audibleLevel(0.6, true)).toBe(0)
  })

  it('stays between silence and full', () => {
    expect(audibleLevel(-1, false)).toBe(0)
    expect(audibleLevel(3, false)).toBe(1)
  })
})

describe('volumeIcon', () => {
  it('crosses the speaker out at zero', () => {
    expect(volumeIcon(0)).toBe('off')
  })

  it('draws one wave under half and two from half up', () => {
    expect(volumeIcon(0.01)).toBe('low')
    expect(volumeIcon(0.49)).toBe('low')
    expect(volumeIcon(0.5)).toBe('high')
    expect(volumeIcon(1)).toBe('high')
  })
})

describe('volumePercent', () => {
  it('writes the level as a whole percentage', () => {
    expect(volumePercent(0)).toBe('0%')
    expect(volumePercent(0.42)).toBe('42%')
    expect(volumePercent(1)).toBe('100%')
  })

  it('never says zero while there is sound', () => {
    expect(volumePercent(0.004)).toBe('1%')
  })
})

describe('muteLabel', () => {
  it('names what the next press does', () => {
    expect(muteLabel(0.8)).toBe('Mute')
    expect(muteLabel(0)).toBe('Unmute')
  })
})
