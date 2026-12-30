import { describe, expect, it } from 'vitest'
import { queryAssets, useLibrary } from '../library'
import { SAMPLE_SELLERS } from '../network/fixtures/generationSellers'
import { loadJob } from '../network/videoEdit'
import { GENERATION_JOB_KEYS } from '../network/videoGen'
import { createAttach } from './attach'
import { imageView, videoView } from './compose'
import type { LiveBackendDeps } from './liveBackend'
import { WAITING_FOR_WALLET } from './publicBackend'
import { delivered, json, pictureAnswer, settle, testStore, type KitOptions } from './testKit'

const accepted = json(200, { queue_id: 'job_1' }, { 'x-antseed-video-price-usdc': '150000' })

/** The app as it starts: no wallet, the public backend, and the glue's two calls. */
async function app(options: KitOptions = {}) {
  const kit = testStore({ connected: false, ...options })
  await kit.state().start()
  const { attachLive, detachLive } = createAttach(
    () => kit.store,
    () => kit.backends.open,
  )
  /** What the glue does when the wallet connects: the live store stops blocking, and the buyer is handed over. */
  const connect = (deps: LiveBackendDeps = kit.liveDeps) => {
    kit.facts.blocker = null
    kit.facts.blockerText = null
    return attachLive(deps)
  }
  const disconnect = () => {
    kit.facts.blocker = 'no-wallet'
    kit.facts.blockerText = 'Connect a wallet to make real edits.'
    return detachLive()
  }
  return { ...kit, connect, disconnect, attachLive, detachLive }
}

describe('attachLive and detachLive', () => {
  it('knows whether results come over the browser connection, as the buyer says now', async () => {
    const kit = await app()
    let overBrowser = false
    await kit.connect({ ...kit.liveDeps, browserPath: () => overBrowser })
    expect(kit.state().backend.browserPath).toBe(false)
    overBrowser = true
    expect(kit.state().backend.browserPath).toBe(true)
  })

  it('lets the pages buy once a buyer is attached', async () => {
    const kit = await app({ answers: [pictureAnswer()] })
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    expect(imageView(kit.state(), kit.facts).button.label).toBe('Connect wallet')

    await kit.connect()
    expect(kit.state().backend.connected).toBe(true)
    expect(kit.state().account).toEqual({ networkReachable: true, freeDepositUsdc: 1_000_000n })
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', price: '0.03 USDC', action: 'generate' })
    await kit.state().press('image')
    expect(kit.session.sent).toHaveLength(1)
    expect(queryAssets(useLibrary.getState().assets, { origin: 'generated', kind: 'image' })).toHaveLength(1)
  })

  it('is safe to call again: the offers are not read again, only the account, through the newest deps', async () => {
    let lists = 0
    const kit = await app({
      sellers: async () => {
        lists += 1
        return SAMPLE_SELLERS
      },
    })
    await kit.connect()
    const backend = kit.state().backend
    const afterAttach = lists
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2', count: 2 })

    await kit.attachLive({ ...kit.liveDeps, account: () => ({ networkReachable: true, freeDepositUsdc: 20_000n }) })
    await kit.attachLive({ ...kit.liveDeps, account: () => ({ networkReachable: true, freeDepositUsdc: 40_000n }) })
    expect(kit.state().backend).toBe(backend)
    expect(lists).toBe(afterAttach)
    // Nothing the user was doing is reset.
    expect(kit.state().image).toMatchObject({ prompt: 'an ant', count: 2 })
    expect(kit.state().account.freeDepositUsdc).toBe(40_000n)
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ label: 'Add funds', shortBy: 20_000n })
  })

  it('returns to not connected on detach, never to made-up results', async () => {
    const kit = await app({ answers: [pictureAnswer()] })
    await kit.connect()
    await kit.disconnect()
    await kit.detachLive()
    expect(kit.state().backend).toBe(kit.backends.open)
    expect(kit.state().backend.connected).toBe(false)
    // The real offers are still there to read.
    expect(kit.state().catalog.image.map((family) => family.name)).toContain('FLUX 2')
    expect(kit.state().account.freeDepositUsdc).toBeNull()
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    expect(imageView(kit.state(), kit.facts).button).toMatchObject({ label: 'Connect wallet', action: 'connect' })
    await kit.state().generateImages()
    expect(kit.session.sent).toEqual([])
    expect(useLibrary.getState().assets).toEqual([])
  })

  it('does nothing on a detach with nothing attached', async () => {
    const kit = await app()
    const backend = kit.state().backend
    await kit.detachLive()
    expect(kit.state().backend).toBe(backend)
  })

  it('names the blocker while the wallet is on the wrong network, and waits while the buyer opens', async () => {
    const kit = await app()
    kit.state().setVideo({ prompt: 'an ant' })
    kit.facts.blocker = 'wrong-network'
    kit.facts.blockerText = 'Switch the wallet to Base.'
    expect(videoView(kit.state(), kit.facts).button).toMatchObject({ label: 'Generate', disabled: true, action: null, message: 'Switch the wallet to Base.' })
    kit.facts.blocker = null
    kit.facts.blockerText = null
    expect(videoView(kit.state(), kit.facts).button).toMatchObject({ disabled: true, message: 'Connecting to the network…' })
    await kit.state().press('video')
    expect(kit.asked).toEqual({ connect: 0, fund: [] })
    expect(kit.session.sent).toEqual([])
  })

  it('keeps a video that is being made through a detach and picks it up on the next attach', async () => {
    const waits: (() => void)[] = []
    // Each wait between checks ends only when the test says so, or when the wait is stopped.
    const sleep = (_ms: number, signal?: AbortSignal) =>
      new Promise<void>((resolve) => {
        waits.push(resolve)
        signal?.addEventListener('abort', () => resolve(), { once: true })
      })
    const kit = await app({ answers: [accepted, json(200, { status: 'PROCESSING' }), delivered()], sleep })
    await kit.connect()
    kit.state().setVideo({ prompt: 'an ant crosses a leaf', family: 'Seedance 2.0', resolution: '480p' })
    await kit.state().press('video')
    await settle()
    expect(kit.state().entries[0]).toMatchObject({ id: 'item_1', status: 'making' })

    await kit.disconnect()
    await settle()
    expect(kit.state().backend.connected).toBe(false)
    expect(kit.state().entries[0]).toMatchObject({ id: 'item_1', status: 'held', hold: 'kept', note: WAITING_FOR_WALLET })
    expect(loadJob(kit.jobs, GENERATION_JOB_KEYS)).not.toBeNull()
    expect(kit.state().pending.job).not.toBeNull()
    // No second video can be started on top of it once a wallet is back.
    expect(kit.session.sent.filter((request) => request.path === '/api/v1/video/queue')).toHaveLength(1)

    await kit.connect()
    await settle()
    expect(kit.state().entries).toEqual([])
    expect(queryAssets(useLibrary.getState().assets, { origin: 'generated', kind: 'video' })).toMatchObject([{ model: 'Seedance 2.0', priceUsdc: '150000' }])
    expect(loadJob(kit.jobs, GENERATION_JOB_KEYS)).toBeNull()
    expect(kit.session.sent.filter((request) => request.path === '/api/v1/video/queue')).toHaveLength(1)
    expect(waits.length).toBeGreaterThan(0)
  })

  it('sends nothing through a buyer that has been taken away', async () => {
    const kit = await app({ answers: [pictureAnswer()] })
    await kit.connect()
    kit.state().setImage({ prompt: 'an ant', family: 'FLUX 2' })
    const { plan } = imageView(kit.state(), kit.facts)
    // Something still holding the old backend (a click that was being handled) reaches no seller through it.
    const old = kit.state().backend
    await kit.disconnect()
    if (!plan.offer) throw new Error('no offer')
    const outcome = await old.generateImage(plan.offer, plan.input, 30_000n)
    expect(outcome).toEqual({ kind: 'failed', reason: 'The seller could not be reached (the wallet was disconnected). Nothing was sent.', charged: 'no' })
    expect(kit.session.sent).toEqual([])
    expect(kit.reached).toEqual([])
  })
})
