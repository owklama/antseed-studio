import { describe, expect, it } from 'vitest'
import { FORMULA, placeAction, plainPrompt, promptParts } from './formula'

describe('the example formula', () => {
  it('has nine steps, each typed or done by hand, never both', () => {
    expect(FORMULA).toHaveLength(9)
    for (const step of FORMULA) {
      expect(step.prompt === null).not.toBe(step.doing === null)
    }
  })

  it('cuts a prompt at its marks and types it without them', () => {
    expect(promptParts('A [[low, 20mm]] shot. [[Awe]].')).toEqual([
      { text: 'A ', marked: false },
      { text: 'low, 20mm', marked: true },
      { text: ' shot. ', marked: false },
      { text: 'Awe', marked: true },
      { text: '.', marked: false },
    ])
    expect(plainPrompt('A [[low, 20mm]] shot. [[Awe]].')).toBe('A low, 20mm shot. Awe.')
    for (const step of FORMULA) if (step.prompt) expect(plainPrompt(step.prompt)).not.toMatch(/\[\[|\]\]/)
  })

  it('promises nothing the studio does not do: no free generations, no price it cannot know', () => {
    const words = FORMULA.map((step) => `${step.prompt ?? ''} ${step.doing ?? ''}`).join(' ')
    expect(words).not.toMatch(/\$\d|cents|free/i)
  })

  it('names the button by where the step is done', () => {
    expect(placeAction('image', true)).toBe('Try it on the Image page')
    expect(placeAction('video', true)).toBe('Use this prompt here')
    expect(placeAction('studio', false)).toBe('Open Studio')
    expect(placeAction('assets', false)).toBe('Open Assets')
  })
})
