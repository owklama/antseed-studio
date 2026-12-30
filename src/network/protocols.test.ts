import { describe, expect, it } from 'vitest'
import { VIDEO_PROTOCOLS, VIDEO_PROTOCOL_TRAITS, isVideoProtocol } from './protocols.ts'

describe('video protocols', () => {
  it('knows a protocol by its name, and nothing else', () => {
    expect(VIDEO_PROTOCOLS).toEqual(['venice-video', 'fal-video'])
    expect(isVideoProtocol('fal-video')).toBe(true)
    expect(isVideoProtocol('openai-images')).toBe(false)
    expect(isVideoProtocol('toString')).toBe(false)
    expect(isVideoProtocol(null)).toBe(false)
  })

  it('gives every protocol a create path, a retrieve path and a first reference video field', () => {
    for (const protocol of VIDEO_PROTOCOLS) {
      const traits = VIDEO_PROTOCOL_TRAITS[protocol]
      expect(traits.createPath).toMatch(/^\/.+\/queue$/)
      expect(traits.retrievePath).toMatch(/^\/.+\/retrieve$/)
      expect(traits.referenceVideoFields.length).toBeGreaterThan(0)
    }
  })

  it('spells a length as each upstream takes it', () => {
    expect(VIDEO_PROTOCOL_TRAITS['venice-video'].editDuration(5)).toBe('5s')
    expect(VIDEO_PROTOCOL_TRAITS['venice-video'].createDuration(5)).toBe('5s')
    expect(VIDEO_PROTOCOL_TRAITS['fal-video'].editDuration(5)).toBe(5)
    expect(VIDEO_PROTOCOL_TRAITS['fal-video'].createDuration(5)).toBe('5')
  })
})
