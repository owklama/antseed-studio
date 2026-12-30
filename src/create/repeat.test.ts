import { describe, expect, it } from 'vitest'
import { imageView, requestMark, videoView } from './compose'
import { MADE_KEY } from './store'
import { delivered, json, memoryStore, pictureAnswer, settle, testStore, type KitOptions } from './testKit'

const accepted = () => json(200, { queue_id: 'job_1' }, { 'x-antseed-video-price-usdc': '150000' })

async function ready(options: KitOptions = {}) {
  const kit = testStore(options)
  await kit.state().start()
  return kit
}

describe('a request already paid for', () => {
  it('names a request by what the model is given', () => {
    expect(requestMark(['image', 'FLUX 2', 'an ant'])).toBe(requestMark(['image', 'FLUX 2', 'an ant']))
    expect(requestMark(['image', 'FLUX 2', 'an ant'])).not.toBe(requestMark(['image', 'FLUX 2', 'an ant.']))
    expect(requestMark(['image', 'FLUX 2', 'an ant'])).not.toBe(requestMark(['video', 'FLUX 2', 'an ant']))
  })

  it('asks once more before the same picture is paid for again, then lets more of it be made unasked', async () => {
    const kit = await ready({ answers: [pictureAnswer(), pictureAnswer(), pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', action: 'generate', message: null })
    await kit.state().press('image')
    expect(kit.session.sent).toHaveLength(1)

    const asks = imageView(kit.state(), kit.facts).button
    expect(asks).toMatchObject({ label: 'Generate', action: 'confirm' })
    expect(asks.message).toContain('You already made this')
    await kit.state().press('image')
    expect(kit.session.sent).toHaveLength(1)
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ label: 'Make another', action: 'generate' })
    await kit.state().press('image')
    expect(kit.session.sent).toHaveLength(2)

    // More of the same picture is the usual way to work: agreed to once in a visit.
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', action: 'generate', message: null })
    await kit.state().press('image')
    expect(kit.session.sent).toHaveLength(3)
  })

  it('does not take other words, another size or another model for a repeat', async () => {
    const kit = await ready({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    await kit.state().press('image')
    expect(imageView(kit.state(), kit.facts).button.action).toBe('confirm')
    for (const change of [{ prompt: 'a beetle' }, { size: '896x1152' }, { family: 'Z-Image Turbo' }]) {
      kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2', size: '', ...change })
      expect(imageView(kit.state(), kit.facts).button.message ?? '').not.toContain('You already made this')
    }
  })

  it('remembers across a reload, and a picture that was not made is not remembered', async () => {
    const prefs = memoryStore()
    const refusing = await ready({ prefs, answers: [json(500, { error: { message: 'no' } })] })
    refusing.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    await refusing.state().press('image')
    expect(prefs.getItem(MADE_KEY)).toBeNull()
    expect(imageView(refusing.state(), refusing.facts).button.action).toBe('generate')

    const first = await ready({ prefs, answers: [pictureAnswer()] })
    first.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    await first.state().press('image')
    expect(Object.keys(JSON.parse(prefs.getItem(MADE_KEY)!) as object)).toHaveLength(1)

    const reloaded = await ready({ prefs, answers: [pictureAnswer()] })
    reloaded.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    expect(imageView(reloaded.state(), reloaded.facts).button.action).toBe('confirm')
  })

  it('starts with nothing remembered when what was stored cannot be read', async () => {
    const prefs = memoryStore()
    prefs.setItem(MADE_KEY, '[not json')
    const kit = await ready({ prefs })
    expect(kit.state().made).toEqual({})
  })

  it('asks every time before the same video is paid for again', async () => {
    const kit = await ready({ answers: [accepted(), delivered(), accepted(), delivered()] })
    kit.state().setVideo({ prompt: 'an ant crosses a leaf', family: 'Seedance 2.0', resolution: '480p' })
    expect(videoView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', action: 'generate' })
    await kit.state().press('video')
    await settle()
    expect(kit.session.sent.filter((request) => request.path === '/api/v1/video/queue')).toHaveLength(1)

    const creates = () => kit.session.sent.filter((request) => request.path === '/api/v1/video/queue').length
    for (const sentBefore of [1, 2]) {
      const asks = videoView(kit.state(), kit.facts).button
      expect(asks).toMatchObject({ label: 'Generate', action: 'confirm' })
      expect(asks.message).toContain('You already made this')
      await kit.state().press('video')
      expect(creates()).toBe(sentBefore)
      expect(videoView(kit.state(), kit.facts).button).toMatchObject({ label: 'Make another', action: 'generate' })
      if (sentBefore === 2) break
      await kit.state().press('video')
      await settle()
      expect(creates()).toBe(2)
    }
    // Another length is another request.
    kit.state().setVideo({ seconds: 10 })
    expect(videoView(kit.state(), kit.facts).button.message ?? '').not.toContain('You already made this')
  })
})

describe('the draft offer on the Video page', () => {
  it('names the cheapest length and resolution of the model in use, and is gone once they are chosen', async () => {
    const kit = await ready()
    kit.state().setVideo({ prompt: 'an ant crosses a leaf', family: 'Seedance 2.0', seconds: 10, resolution: '720p' })
    const { plan } = videoView(kit.state(), kit.facts)
    expect(plan.draft).not.toBeNull()
    expect(plan.draft!.usdc).toBeLessThan(plan.priceUsdc!)
    expect(plan.draft!.label).toBe(`${plan.draft!.seconds} s at ${plan.draft!.resolution}`)

    kit.state().setVideo({ seconds: plan.draft!.seconds, resolution: plan.draft!.resolution })
    const after = videoView(kit.state(), kit.facts).plan
    expect(after.priceUsdc).toBe(plan.draft!.usdc)
    expect(after.draft).toBeNull()
  })
})
