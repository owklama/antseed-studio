import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LIGHT,
  FIXED_LIGHTS,
  fixedLightAt,
  lightFromPoint,
  lightLabel,
  lightPoint,
  lightPrompt,
  lightWords,
  nudgeLight,
  wrapAzimuth,
} from './lightDirection'

const at = (azimuth: number, elevation: number) => ({ azimuth, elevation })

describe('lightWords', () => {
  it('names the six fixed positions as their chips do', () => {
    for (const fixed of FIXED_LIGHTS) expect(lightWords(fixed.light)).toBe(fixed.label)
  })

  it('names the positions in between', () => {
    expect(lightWords(DEFAULT_LIGHT)).toBe('Top right, in front')
    expect(lightWords(at(-45, 35))).toBe('Top left, in front')
    expect(lightWords(at(135, -40))).toBe('Bottom right, behind')
    expect(lightWords(at(-90, 40))).toBe('Top left')
    expect(lightWords(at(0, 45))).toBe('Top, in front')
    expect(lightWords(at(180, -45))).toBe('Bottom, behind')
    expect(lightWords(at(-135, 0))).toBe('Left, behind')
  })

  it('says only top or bottom near the poles, wherever the light is around the subject', () => {
    expect(lightWords(at(120, 75))).toBe('Top')
    expect(lightWords(at(-30, -80))).toBe('Bottom')
  })

  it('reads an azimuth that has gone around more than once', () => {
    expect(lightWords(at(405, 35))).toBe('Top right, in front')
    expect(lightWords(at(-270, 0))).toBe('Right')
  })
})

describe('lightLabel', () => {
  it('names the edit by where its light comes from', () => {
    expect(lightLabel(DEFAULT_LIGHT)).toBe('Light from the top right')
    expect(lightLabel(at(0, 0))).toBe('Light from the front')
    expect(lightLabel(at(180, 0))).toBe('Light from behind')
    expect(lightLabel(at(0, 90))).toBe('Light from above')
    expect(lightLabel(at(0, -90))).toBe('Light from below')
    expect(lightLabel(at(-90, 0))).toBe('Light from the left')
    expect(lightLabel(at(135, 40))).toBe('Light from behind, top right')
  })
})

describe('lightPrompt', () => {
  it('writes the direction as a sentence for the model', () => {
    expect(lightPrompt(DEFAULT_LIGHT)).toBe(
      'Relight the scene with the main light above and to the right, in front of the subject.',
    )
    expect(lightPrompt(at(90, 0))).toBe('Relight the scene with the main light to the right of the subject.')
    expect(lightPrompt(at(0, 0))).toBe('Relight the scene with the main light in front of the subject, at eye level.')
    expect(lightPrompt(at(180, 0))).toBe('Relight the scene with the main light behind the subject, at eye level.')
    expect(lightPrompt(at(0, 90))).toBe('Relight the scene with the main light directly above the subject.')
    expect(lightPrompt(at(-135, -40))).toBe(
      'Relight the scene with the main light below and to the left, behind the subject.',
    )
  })
})

describe('fixedLightAt', () => {
  it('finds each fixed position', () => {
    for (const fixed of FIXED_LIGHTS) expect(fixedLightAt(fixed.light)).toBe(fixed.id)
  })

  it('finds the poles whatever the azimuth, and the back from either side', () => {
    expect(fixedLightAt(at(75, 90))).toBe('top')
    expect(fixedLightAt(at(-120, -90))).toBe('bottom')
    expect(fixedLightAt(at(-180, 0))).toBe('back')
  })

  it('is on none of them anywhere else', () => {
    expect(fixedLightAt(DEFAULT_LIGHT)).toBeNull()
    expect(fixedLightAt(at(90, 15))).toBeNull()
  })
})

describe('nudgeLight', () => {
  it('wraps around the subject', () => {
    expect(nudgeLight(at(170, 0), 15, 0)).toEqual(at(-175, 0))
    expect(nudgeLight(at(-170, 0), -15, 0)).toEqual(at(175, 0))
  })

  it('stops at the poles', () => {
    expect(nudgeLight(at(0, 80), 0, 15)).toEqual(at(0, 90))
    expect(nudgeLight(at(0, -85), 0, -15)).toEqual(at(0, -90))
  })
})

describe('wrapAzimuth', () => {
  it('keeps angles above -180 and up to 180', () => {
    expect(wrapAzimuth(0)).toBe(0)
    expect(wrapAzimuth(180)).toBe(180)
    expect(wrapAzimuth(-180)).toBe(180)
    expect(wrapAzimuth(190)).toBe(-170)
    expect(wrapAzimuth(-540)).toBe(180)
  })
})

describe('lightPoint and lightFromPoint', () => {
  it('puts the fixed positions where the eye expects them', () => {
    const point = (azimuth: number, elevation: number) => {
      const { x, y, front } = lightPoint(at(azimuth, elevation))
      return { x: Math.round(x * 100) / 100 + 0, y: Math.round(y * 100) / 100 + 0, front }
    }
    expect(point(0, 0)).toEqual({ x: 0, y: 0, front: true })
    expect(point(90, 0)).toEqual({ x: 1, y: 0, front: true })
    expect(point(-90, 0)).toEqual({ x: -1, y: 0, front: true })
    expect(point(0, 90)).toEqual({ x: 0, y: -1, front: true })
    expect(point(180, 0)).toEqual({ x: 0, y: 0, front: false })
    expect(point(135, 0).front).toBe(false)
  })

  it('reads a picked point back as the light that is drawn there', () => {
    for (const light of [at(45, 35), at(-60, -20), at(0, 0), at(30, 60)]) {
      const { x, y } = lightPoint(light)
      expect(lightFromPoint(x, y, false)).toEqual(light)
    }
  })

  it('keeps a light that is behind the subject behind it', () => {
    const light = at(135, 30)
    const { x, y } = lightPoint(light)
    expect(lightFromPoint(x, y, true)).toEqual(light)
    expect(lightFromPoint(0, 0, true)).toEqual(at(180, 0))
  })

  it('lands a point outside the sphere on its rim', () => {
    expect(lightFromPoint(3, 0, false)).toEqual(at(90, 0))
    expect(lightFromPoint(0, -5, false)).toEqual(at(0, 90))
  })
})
