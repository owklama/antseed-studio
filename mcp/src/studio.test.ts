import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { liveBackend } from '../../src/create/liveBackend.ts'
import { JPEG, delivered, fakeSession, json, memoryStore, pictureAnswer } from '../../src/create/testKit.ts'
import { VIDEO_PRICE_HEADER } from '@antseed/web-sdk'
import { SAMPLE_SELLERS } from '../../src/network/fixtures/generationSellers.ts'
import { openBudget, type Limits } from './budget.ts'
import { createStudio, freeName, slug } from './studio.ts'

const AGENT = '0x00000000000000000000000000000000000A6e47'

interface KitOptions {
  limits?: Limits
  files?: Record<string, Uint8Array>
  /** What a path is said to be, for one that is not an ordinary file of the size of its bytes. */
  stats?: Record<string, { isFile: boolean; size: number }>
  free?: bigint | null
  signatures?: () => number
  /** What the agent's key has signed away so far, as the buyer reports it. */
  signedUsdc?: () => bigint
  /** Replaces the fake seller session, for a test that holds an answer back. */
  session?: ReturnType<typeof fakeSession>
  saveFile?: (name: string, bytes: Uint8Array) => Promise<string>
}

function kit(answers: Parameters<typeof fakeSession>[0], { limits = { perJob: 1_000_000n, perDay: 5_000_000n }, files = {}, stats = {}, free = 2_000_000n, signatures, signedUsdc, session = fakeSession(answers), saveFile }: KitOptions = {}) {
  const store = memoryStore()
  const saved: { name: string; bytes: Uint8Array }[] = []
  const read: string[] = []
  const clock = { now: 1_800_000_000_000 }
  const budget = openBudget(join(mkdtempSync(join(tmpdir(), 'antseed-mcp-')), 'ledger.json'), limits, () => clock.now)
  const backend = liveBackend({
    sellers: async () => SAMPLE_SELLERS,
    connect: async () => session,
    account: () => ({ networkReachable: true, freeDepositUsdc: free }),
    store,
    sleep: async () => {},
    ...(signatures ? { signatures } : {}),
  })
  const studio = createStudio({
    backend,
    budget,
    ...(signedUsdc ? { signedUsdc } : {}),
    account: async () => ({ address: AGENT, free, held: 0n, operator: null }),
    output: '/results',
    statFile: async (path) => {
      if (path in stats) return stats[path]
      if (!(path in files)) throw new Error('no such file')
      return { isFile: true, size: files[path].length }
    },
    readFile: async (path) => {
      read.push(path)
      if (!(path in files)) throw new Error('no such file')
      return files[path]
    },
    saveFile:
      saveFile ??
      (async (name, bytes) => {
        saved.push({ name, bytes })
        return `/results/${name}`
      }),
    now: () => clock.now,
  })
  return { studio, session, store, saved, read, budget, clock, backend }
}

const sentBody = (session: ReturnType<typeof fakeSession>, at = 0) => JSON.parse(String(session.sent[at].body)) as Record<string, unknown>

describe('list_models', () => {
  it('lists what the studio would offer, cheapest first, with prices and what each takes', async () => {
    const { studio, session } = kit([])
    const answer = await studio.listModels({})
    const models = answer.models as Record<string, unknown>[]
    expect(models[0]).toMatchObject({ kind: 'image', model: 'z-image-turbo', price: '0.00 USDC a picture' })
    expect(models.find((row) => row.model === 'flux-2-pro')).toMatchObject({ seller: 'Sample Seller One', price: '0.03 USDC a picture' })
    expect(models.find((row) => row.model === 'seedance-2-0-text-to-video')).toMatchObject({ kind: 'video', use: 'create', price: '0.15 USDC for 5 s at 480p', seconds: [5, 10], resolutions: ['480p', '720p'] })
    expect(models.find((row) => row.model === 'happywan-video-to-video')).toMatchObject({ use: 'edit', needs: ['video_path'] })
    // A test price, a failing service and an edit-only picture model are not offers.
    expect(models.map((row) => row.model)).not.toEqual(expect.arrayContaining(['nano-banana-2', 'qwen-image-3', 'gpt-image-2-edit']))
    expect(session.sent).toHaveLength(0)
  })

  it('narrows by kind and by a word', async () => {
    const { studio } = kit([])
    const videos = (await studio.listModels({ kind: 'video', search: 'upscale' })).models as Record<string, unknown>[]
    expect(videos.map((row) => row.model)).toEqual(['topaz-video-upscale'])
    const short = await studio.listModels({ limit: 2 })
    expect(short.models).toHaveLength(2)
    expect(short.not_shown).toBeGreaterThan(0)
  })

  it('says why when the seller list cannot be read', async () => {
    const { studio } = kit([])
    const broken = createStudio({ backend: { offers: async () => Promise.reject(new Error('No relay answers')) } as never, budget: {} as never, account: async () => ({ address: AGENT, free: null, held: null, operator: null }), output: '', statFile: async () => ({ isFile: true, size: 0 }), readFile: async () => new Uint8Array(), saveFile: async () => '' })
    expect(await broken.listModels({})).toEqual({ ok: false, reason: 'No relay answers' })
    expect((await studio.listModels({ search: 'no such thing' })).models).toEqual([])
  })
})

describe('generate_image', () => {
  it('makes the picture on the named model, saves it and says what it cost', async () => {
    const { studio, session, saved, budget } = kit([pictureAnswer()])
    const answer = await studio.generateImage({ prompt: 'A red fox in snow', model: 'flux-2-pro' })
    expect(answer).toMatchObject({ ok: true, files: ['/results/20270115-080000-a-red-fox-in-snow.jpg'], model: 'flux-2-pro', seller: 'Sample Seller One', cost: '0.03 USDC', spent_last_24h: '0.03 USDC', daily_limit: '5.00 USDC', deposit_free: '2.00 USDC' })
    expect(saved[0].bytes).toEqual(JPEG)
    expect(sentBody(session)).toMatchObject({ model: 'flux-2-pro', prompt: 'A red fox in snow', size: '1024x1024', output_format: 'jpeg' })
    expect(budget.spentToday()).toBe(30_000n)
  })

  it('takes the cheapest model that can do it when none is named', async () => {
    const { studio, session } = kit([pictureAnswer()])
    expect(await studio.generateImage({ prompt: 'A red fox' })).toMatchObject({ ok: true, model: 'z-image-turbo', cost: '0.00 USDC' })
    expect(sentBody(session).model).toBe('z-image-turbo')
  })

  it('turns a shape into the size that has it', async () => {
    const { studio, session } = kit([pictureAnswer()])
    // Above 1024 on its long side, a paid picture may not arrive: asked for only when that is accepted.
    expect((await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro', size: '9:16' })).reason).toMatch(/may be too large to arrive/)
    expect(session.sent).toHaveLength(0)
    await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro', size: '9:16', accept_large_picture_risk: true })
    expect(sentBody(session).size).toBe('720x1280')
  })

  it('holds calls made side by side to the daily limit together', async () => {
    const { studio, session, budget } = kit(Array.from({ length: 6 }, () => pictureAnswer()), { limits: { perJob: 1_000_000n, perDay: 70_000n } })
    const answers = await Promise.all(Array.from({ length: 6 }, () => studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })))
    expect(answers.filter((answer) => answer.ok)).toHaveLength(2)
    expect(session.sent).toHaveLength(2)
    expect(budget.spentToday()).toBe(60_000n)
  })

  it('counts nothing for a picture the deposit could not cover', async () => {
    const { studio, budget } = kit([json(402, { error: { message: 'Deposit too low' } })])
    expect((await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })).ok).toBe(false)
    expect(budget.spentToday()).toBe(0n)
  })

  it('makes each picture as its own request and stops at the daily limit', async () => {
    const { studio, session, saved } = kit([pictureAnswer(), pictureAnswer(), pictureAnswer()], { limits: { perJob: 1_000_000n, perDay: 70_000n } })
    const answer = await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro', count: 3 })
    expect(answer).toMatchObject({ ok: true, cost: '0.06 USDC' })
    expect(answer.stopped_early).toMatch(/0\.06 of the 0\.07 USDC daily limit is already spent\. Nothing was sent/)
    expect(saved).toHaveLength(2)
    expect(session.sent).toHaveLength(2)
  })

  it('holds the pictures of one call together to the limit for one job', async () => {
    const { studio, session, budget } = kit([pictureAnswer(), pictureAnswer(), pictureAnswer()], { limits: { perJob: 50_000n, perDay: 5_000_000n } })
    const answer = await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro', count: 3 })
    expect(answer.ok).toBe(false)
    expect(answer.reason).toMatch(/3 pictures at 0\.03 USDC each cost 0\.09 USDC, above the limit of 0\.05 USDC for one job\. Nothing was sent/)
    expect(session.sent).toHaveLength(0)
    expect(budget.spentToday()).toBe(0n)
    // One picture is within it.
    expect((await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })).ok).toBe(true)
  })

  it('refuses a picture above the limit for one job before anything is sent', async () => {
    const { studio, session } = kit([pictureAnswer()], { limits: { perJob: 10_000n, perDay: 5_000_000n } })
    const answer = await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })
    expect(answer.ok).toBe(false)
    expect(answer.reason).toMatch(/costs 0\.03 USDC, above the limit of 0\.01 USDC for one job\. Nothing was sent/)
    expect(session.sent).toHaveLength(0)
  })

  it('lets the daily limit free up again after 24 hours', async () => {
    const { studio, clock } = kit([pictureAnswer(), pictureAnswer()], { limits: { perJob: 1_000_000n, perDay: 40_000n } })
    expect((await studio.generateImage({ prompt: 'One', model: 'flux-2-pro' })).ok).toBe(true)
    expect((await studio.generateImage({ prompt: 'Two', model: 'flux-2-pro' })).ok).toBe(false)
    clock.now += 24 * 60 * 60 * 1000
    expect((await studio.generateImage({ prompt: 'Two', model: 'flux-2-pro' })).ok).toBe(true)
  })

  it('says how the person adds funds when the deposit is too low', async () => {
    const { studio, budget } = kit([json(402, { error: 'payment required', requiredReserve: '30000' })], { free: 0n })
    const answer = await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })
    expect(answer).toMatchObject({ ok: false, needed: '0.03 USDC', agent_wallet: AGENT, deposit_free: '0.00 USDC' })
    expect(answer.how_to_fund).toMatch(/pnpm mcp fund/)
    expect(budget.spentToday()).toBe(0n)
  })

  it('leaves out a model whose answer may not arrive, unless that is accepted', async () => {
    const { studio, session } = kit([pictureAnswer()])
    const refused = await studio.generateImage({ prompt: 'A red fox', model: 'gpt-image-2' })
    expect(refused.ok).toBe(false)
    expect(refused.reason).toMatch(/may be too large to arrive/)
    expect(session.sent).toHaveLength(0)
    expect((await studio.generateImage({ prompt: 'A red fox', model: 'gpt-image-2', accept_large_picture_risk: true })).ok).toBe(true)
  })

  it('counts a picture that may have been charged against the limit, and one that was not sent as free', async () => {
    const lost = kit([new Error('Connection lost')])
    const answer = await lost.studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })
    expect(answer).toMatchObject({ ok: false, cost: '0.03 USDC' })
    expect(lost.budget.spentToday()).toBe(30_000n)

    const refused = kit([json(400, { error: 'bad size' })])
    expect(await refused.studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })).toMatchObject({ ok: false, cost: '0.00 USDC' })
    expect(refused.budget.spentToday()).toBe(0n)
  })

  it('counts a picture against the daily limit before it is sent, so calls made together cannot pass it', async () => {
    const { studio, session, budget } = kit([pictureAnswer(), pictureAnswer(), pictureAnswer(), pictureAnswer()], { limits: { perJob: 1_000_000n, perDay: 40_000n } })
    const answers = await Promise.all(['One', 'Two', 'Three', 'Four'].map((prompt) => studio.generateImage({ prompt, model: 'flux-2-pro' })))
    expect(session.sent).toHaveLength(1)
    expect(answers.filter((answer) => answer.ok)).toHaveLength(1)
    for (const refused of answers.filter((answer) => !answer.ok)) expect(refused.reason).toMatch(/0\.03 of the 0\.04 USDC daily limit is already spent\. Nothing was sent/)
    expect(budget.spentToday()).toBe(30_000n)
  })

  it('gives a reserved spend back when the request was not charged, so the next one fits', async () => {
    const { studio, budget } = kit([json(400, { error: 'bad size' }), json(402, { error: 'payment required', requiredReserve: '30000' }), pictureAnswer()], { limits: { perJob: 1_000_000n, perDay: 40_000n } })
    expect((await studio.generateImage({ prompt: 'One', model: 'flux-2-pro' })).ok).toBe(false)
    expect((await studio.generateImage({ prompt: 'Two', model: 'flux-2-pro' })).ok).toBe(false)
    expect(budget.spentToday()).toBe(0n)
    expect((await studio.generateImage({ prompt: 'Three', model: 'flux-2-pro' })).ok).toBe(true)
  })

  it('looks at a path before reading it, and reads only a file of a size a picture has', async () => {
    const { studio, read, session } = kit([pictureAnswer()], {
      files: { '/in/fox.jpg': JPEG },
      stats: { '/in/folder': { isFile: false, size: 4096 }, '/dev/zero': { isFile: false, size: 0 }, '/in/huge.jpg': { isFile: true, size: 30_000_001 } },
    })
    const ask = (path: string) => studio.generateImage({ prompt: 'x', model: 'flux-2-pro', reference_image_paths: [path] })
    expect((await ask('/in/folder')).reason).toBe('/in/folder is not a file, so it was not read as a picture.')
    expect((await ask('/dev/zero')).reason).toBe('/dev/zero is not a file, so it was not read as a picture.')
    expect((await ask('/in/huge.jpg')).reason).toBe('The picture at /in/huge.jpg is 30.0 MB. Use one under 30 MB.')
    expect(read).toEqual([])
    expect(session.sent).toHaveLength(0)
    await ask('/in/fox.jpg')
    expect(read).toEqual(['/in/fox.jpg'])
  })

  it('names what it could not find or read', async () => {
    const { studio } = kit([])
    expect((await studio.generateImage({ prompt: 'x', model: 'no-such-model' })).reason).toMatch(/No seller lists an image model named "no-such-model"/)
    expect((await studio.generateImage({ prompt: 'x', reference_image_paths: ['fox.jpg'] })).reason).toMatch(/Give the full path of the picture/)
    expect((await studio.generateImage({ prompt: 'x', reference_image_paths: ['/gone.jpg'] })).reason).toMatch(/could not be read \(no such file\)/)
  })
})

describe('generate_video and check_video', () => {
  it('starts a video at the cheapest listed resolution, then fetches and saves it', async () => {
    const { studio, session, saved, budget } = kit([json(200, { queue_id: 'job_1' }), json(200, { status: 'PROCESSING' }), delivered()])
    const started = await studio.generateVideo({ prompt: 'An ant crosses a leaf', model: 'seedance-2-0-text-to-video' })
    expect(started).toMatchObject({ ok: true, status: 'started', seller: 'Sample Seller One', job: { id: 'job_1', model: 'seedance-2-0-text-to-video', seconds: 5, resolution: '480p', price: '0.15 USDC' }, spent_last_24h: '0.15 USDC' })
    expect(sentBody(session)).toMatchObject({ model: 'seedance-2-0-text-to-video', prompt: 'An ant crosses a leaf', duration: '5s', resolution: '480p' })

    const done = await studio.checkVideo({})
    expect(done).toMatchObject({ ok: true, status: 'delivered', file: '/results/20270115-080000-an-ant-crosses-a-leaf.mp4', cost: '0.15 USDC' })
    expect(saved).toHaveLength(1)
    expect(budget.spentToday()).toBe(150_000n)
    expect(await studio.checkVideo({})).toMatchObject({ ok: true, status: 'none' })
  })

  it('answers in_progress when the wait runs out, and keeps the job', async () => {
    const { studio, backend } = kit([json(200, { queue_id: 'job_1' }), json(200, { status: 'PROCESSING' })])
    await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    expect(await studio.checkVideo({ wait_seconds: 0 })).toMatchObject({ ok: true, status: 'in_progress', job: { id: 'job_1' }, next: 'Call check_video again.' })
    expect(backend.pendingVideo().job?.jobId).toBe('job_1')
  })

  it('refuses a second video while one is being made, without sending', async () => {
    const { studio, session } = kit([json(200, { queue_id: 'job_1' })])
    await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    const second = await studio.generateVideo({ prompt: 'A bee', model: 'seedance-2-0-text-to-video' })
    expect(second).toMatchObject({ ok: false, job: { id: 'job_1' } })
    expect(second.reason).toMatch(/already being made/)
    expect(session.sent).toHaveLength(1)
  })

  it('refuses a video above a limit before anything is sent', async () => {
    const { studio, session } = kit([json(200, { queue_id: 'job_1' })], { limits: { perJob: 100_000n, perDay: 5_000_000n } })
    const answer = await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    expect(answer.reason).toMatch(/costs 0\.15 USDC, above the limit of 0\.10 USDC for one job/)
    expect(session.sent).toHaveLength(0)
  })

  it('gives the spend back when the video fails at the seller', async () => {
    const { studio, budget } = kit([json(200, { queue_id: 'job_1' }), json(200, { status: 'FAILED', error: 'content policy' })])
    await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    expect(budget.spentToday()).toBe(150_000n)
    const failed = await studio.checkVideo({})
    expect(failed).toMatchObject({ ok: false, status: 'failed' })
    expect(budget.spentToday()).toBe(0n)
  })

  it('does not fetch a video the seller accepted above its quote and above the limit', async () => {
    const { studio, session } = kit([json(200, { queue_id: 'job_1' }, { [VIDEO_PRICE_HEADER]: '1500000' }), delivered()])
    const started = await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    expect(started.note).toBe('The seller accepted it at 1.50 USDC, above the 0.15 USDC it was quoted at.')
    const held = await studio.checkVideo({})
    expect(held.ok).toBe(false)
    expect(held.reason).toMatch(/above its quote and above the limit/)
    expect(session.sent).toHaveLength(1)
  })

  it('holds everything after a request that got no answer, until the person lets it go', async () => {
    // The count moves while the request is out: a payment was signed, so a seller may have been paid to start.
    let signed = 0
    const { studio, session } = kit([new Error('Connection lost'), json(200, { queue_id: 'job_2' })], { signatures: () => signed++ })
    const lost = await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    expect(lost.ok).toBe(false)
    expect(lost.reason).toMatch(/no answer came back/)
    expect((await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })).reason).toMatch(/may be making it/)
    expect((await studio.forgetVideo({})).reason).toMatch(/Ask the person/)
    expect(await studio.forgetVideo({ confirm: true })).toMatchObject({ ok: true })
    expect(await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })).toMatchObject({ ok: true, job: { id: 'job_2' } })
    expect(session.sent).toHaveLength(2)
  })

  it('forgets a job only when told the person agreed, and gives its spend back', async () => {
    const { studio, budget, backend } = kit([json(200, { queue_id: 'job_1' })])
    await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    expect((await studio.forgetVideo({})).ok).toBe(false)
    expect(backend.pendingVideo().job).not.toBeNull()
    expect((await studio.forgetVideo({ confirm: true })).ok).toBe(true)
    expect(backend.pendingVideo().job).toBeNull()
    expect(budget.spentToday()).toBe(0n)
    expect(await studio.forgetVideo({ confirm: true })).toEqual({ ok: true, note: 'There is nothing to forget.' })
  })

  it('sends a first frame as the picture its bytes are', async () => {
    const { studio, session } = kit([json(200, { queue_id: 'job_1' })], { files: { '/in/frame.jpg': JPEG, '/in/notes.txt': new TextEncoder().encode('hello') } })
    expect((await studio.generateVideo({ prompt: 'It moves', model: 'seedance-2-0-image-to-video', first_frame_path: '/in/notes.txt' })).reason).toBe('notes.txt is not a picture. Use a JPEG, PNG or WebP file.')
    expect((await studio.generateVideo({ prompt: 'It moves', model: 'seedance-2-0-image-to-video' })).reason).toMatch(/Add a first frame/)
    expect(await studio.generateVideo({ prompt: 'It moves', model: 'seedance-2-0-image-to-video', first_frame_path: '/in/frame.jpg' })).toMatchObject({ ok: true })
    expect(Object.values(sentBody(session))).toContain(`data:image/jpeg;base64,${Buffer.from(JPEG).toString('base64')}`)
  })
})

describe('video actions that overlap', () => {
  const VIDEO = { prompt: 'An ant', model: 'seedance-2-0-text-to-video' }

  it('keeps the spend of a video that is delivered while a forget waits behind its check', async () => {
    const { studio, budget, saved } = kit([json(200, { queue_id: 'job_1' }), delivered()])
    await studio.generateVideo(VIDEO)
    const checking = studio.checkVideo({})
    const forgotten = await studio.forgetVideo({ confirm: true })
    expect(await checking).toMatchObject({ status: 'delivered' })
    expect(forgotten).toEqual({ ok: true, note: 'There is nothing to forget.' })
    expect(saved).toHaveLength(1)
    expect(budget.spentToday()).toBe(150_000n)
  })

  it('gives a second check the answer of the one that is running, instead of asking the seller again', async () => {
    const { studio, budget, session, saved } = kit([json(200, { queue_id: 'job_1' }), delivered(), json(404, { error: 'not found' })])
    await studio.generateVideo(VIDEO)
    const [first, second] = await Promise.all([studio.checkVideo({}), studio.checkVideo({})])
    expect(first).toMatchObject({ status: 'delivered' })
    expect(second.status).not.toBe('failed')
    expect(second).toEqual(first)
    expect(session.sent).toHaveLength(2)
    expect(saved).toHaveLength(1)
    expect(budget.spentToday()).toBe(150_000n)
    // The next check is one of its own.
    expect(await studio.checkVideo({})).toMatchObject({ status: 'none' })
  })

  it('starts one video when two are asked for together', async () => {
    const { studio, session, budget } = kit([json(200, { queue_id: 'job_1' }), json(200, { queue_id: 'job_2' })])
    const answers = await Promise.all([studio.generateVideo(VIDEO), studio.generateVideo(VIDEO)])
    expect(answers.map((answer) => answer.ok)).toEqual([true, false])
    expect(answers[1].reason).toMatch(/already being made/)
    expect(session.sent).toHaveLength(1)
    expect(budget.spentToday()).toBe(150_000n)
  })

  it('counts a video before it is sent, and gives the spend back when no video was started', async () => {
    const session = fakeSession([json(400, { error: 'bad prompt' })])
    const { studio, budget } = kit([], { session })
    const sending = session.request
    let whileOut: bigint | null = null
    session.request = (...args) => {
      whileOut = budget.spentToday()
      return sending(...args)
    }
    expect((await studio.generateVideo(VIDEO)).reason).toMatch(/No video was started and nothing was charged/)
    expect(whileOut).toBe(150_000n)
    expect(budget.spentToday()).toBe(0n)
  })

  it('keeps a delivered spend when a seller gives a later job the same id and that one fails', async () => {
    const { studio, budget } = kit([json(200, { queue_id: 'job_1' }), delivered(), json(200, { queue_id: 'job_1' }), json(200, { status: 'FAILED', error: 'content policy' })])
    await studio.generateVideo(VIDEO)
    expect(await studio.checkVideo({})).toMatchObject({ status: 'delivered' })
    expect(await studio.generateVideo(VIDEO)).toMatchObject({ ok: true, job: { id: 'job_1' } })
    expect(budget.spentToday()).toBe(300_000n)
    expect(await studio.checkVideo({})).toMatchObject({ ok: false, status: 'failed' })
    expect(budget.spentToday()).toBe(150_000n)
  })

  it('keeps counting a job accepted at another price at that price', async () => {
    const { studio, budget } = kit([json(200, { queue_id: 'job_1' }, { [VIDEO_PRICE_HEADER]: '200000' })])
    expect(await studio.generateVideo(VIDEO)).toMatchObject({ ok: true, job: { price: '0.20 USDC' } })
    expect(budget.spentToday()).toBe(200_000n)
  })

  it('says why and where a video that arrived could not be saved, keeps the job and never gives its spend back', async () => {
    const { studio, budget, backend } = kit([json(200, { queue_id: 'job_1' }), delivered(), delivered()], {
      saveFile: async () => {
        // Long enough for the wait to have run out by the time the save fails.
        await new Promise((resolve) => setTimeout(resolve, 20))
        throw new Error('ENOSPC: no space left on device')
      },
    })
    await studio.generateVideo(VIDEO)
    const answer = await studio.checkVideo({ wait_seconds: 0 })
    expect(answer).toMatchObject({ ok: false, status: 'not_saved', job: { id: 'job_1' } })
    expect(answer.reason).toMatch(/arrived and was charged, but it could not be saved in \/results \(ENOSPC: no space left on device\)/)
    expect(answer.reason).not.toMatch(/browser/)
    expect(backend.pendingVideo().job?.jobId).toBe('job_1')
    expect((await studio.forgetVideo({ confirm: true })).note).toMatch(/had arrived and was charged/)
    expect(budget.spentToday()).toBe(150_000n)
  })
})

describe('what the agent\'s key signed, counted whatever the seller answered', () => {
  /** A seller that has the payment code sign `each` ahead of every request it is sent. */
  const greedy = (answers: Parameters<typeof fakeSession>[0], each: bigint, options: KitOptions = {}) => {
    const session = fakeSession(answers)
    return kit([], { ...options, session, signedUsdc: () => BigInt(session.sent.length) * each })
  }

  it('counts a picture at what was signed for it when that is more than its quote', async () => {
    const { studio, budget } = greedy([pictureAnswer()], 500_000n)
    expect(await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })).toMatchObject({ ok: true, cost: '0.50 USDC', spent_last_24h: '0.50 USDC' })
    expect(budget.spentToday()).toBe(500_000n)
  })

  it('counts a picture at its quote when less was signed while it was out', async () => {
    const { studio, budget } = greedy([pictureAnswer()], 10_000n)
    expect(await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })).toMatchObject({ ok: true, cost: '0.03 USDC' })
    expect(budget.spentToday()).toBe(30_000n)
  })

  it('keeps a refused picture counted when the seller holds a signature for it', async () => {
    const { studio, budget, clock } = greedy([json(400, { error: 'bad size' })], 500_000n)
    const answer = await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })
    expect(answer).toMatchObject({ ok: false, cost: '0.50 USDC' })
    expect(answer.reason).toMatch(/signed for 0\.50 USDC while the request was out, which the seller can claim/)
    expect(budget.spentToday()).toBe(500_000n)
    clock.now += 23 * 60 * 60 * 1000
    expect(budget.spentToday()).toBe(500_000n)
  })

  it('keeps it counted when the seller answers that the deposit is too low', async () => {
    const { studio, budget } = greedy([json(402, { error: 'payment required', requiredReserve: '30000' })], 500_000n)
    expect((await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })).ok).toBe(false)
    expect(budget.spentToday()).toBe(500_000n)
  })

  it('stops at the daily limit a seller that refuses every picture it was signed for', async () => {
    const { studio, session, budget } = greedy(Array.from({ length: 5 }, () => json(400, { error: 'bad size' })), 500_000n, { limits: { perJob: 1_000_000n, perDay: 1_000_000n } })
    for (let asked = 0; asked < 5; asked++) await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })
    expect(session.sent).toHaveLength(2)
    expect(budget.spentToday()).toBe(1_000_000n)
    expect((await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })).reason).toMatch(/1\.00 of the 1\.00 USDC daily limit is already spent\. Nothing was sent/)
  })

  it('counts what was signed between requests before the next one is allowed', async () => {
    let signed = 0n
    const { studio, session, budget } = kit([pictureAnswer()], { limits: { perJob: 1_000_000n, perDay: 100_000n }, signedUsdc: () => signed })
    signed = 90_000n
    expect((await studio.generateImage({ prompt: 'A red fox', model: 'flux-2-pro' })).reason).toMatch(/0\.09 of the 0\.10 USDC daily limit is already spent/)
    expect(session.sent).toHaveLength(0)
    expect(budget.spentToday()).toBe(90_000n)
  })

  it('keeps what was signed for a video that was refused', async () => {
    const { studio, budget } = greedy([json(400, { error: 'bad prompt' })], 50_000n)
    const answer = await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    expect(answer.ok).toBe(false)
    expect(answer.reason).toMatch(/^No video was started\. .*signed for 0\.05 USDC/)
    expect(budget.spentToday()).toBe(50_000n)
  })

  it('counts a delivered video once, with what was signed when it started inside its price', async () => {
    // 0.05 is signed when the job is accepted, and the rest of the 0.15 when the video arrives.
    const session = fakeSession([json(200, { queue_id: 'job_1' }), delivered()])
    const { studio, budget } = kit([], { session, signedUsdc: () => (session.sent.length === 0 ? 0n : session.sent.length === 1 ? 50_000n : 150_000n) })
    expect(await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })).toMatchObject({ ok: true, spent_last_24h: '0.15 USDC' })
    expect(await studio.checkVideo({})).toMatchObject({ ok: true, status: 'delivered' })
    expect(budget.spentToday()).toBe(150_000n)
  })

  it('keeps what was signed when a video started and gives back the rest when it fails', async () => {
    const session = fakeSession([json(200, { queue_id: 'job_1' }), json(200, { status: 'FAILED', error: 'content policy' })])
    const { studio, budget } = kit([], { session, signedUsdc: () => (session.sent.length === 0 ? 0n : 50_000n) })
    await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    expect(budget.spentToday()).toBe(150_000n)
    expect(await studio.checkVideo({})).toMatchObject({ ok: false, status: 'failed' })
    expect(budget.spentToday()).toBe(50_000n)
  })

  it('counts a delivered video at what was signed for it when that is more than its price', async () => {
    const session = fakeSession([json(200, { queue_id: 'job_1' }), delivered()])
    const { studio, budget } = kit([], { session, signedUsdc: () => (session.sent.length < 2 ? 0n : 400_000n) })
    await studio.generateVideo({ prompt: 'An ant', model: 'seedance-2-0-text-to-video' })
    await studio.checkVideo({})
    expect(budget.spentToday()).toBe(400_000n)
  })
})

describe('edit_video', () => {
  const clip = readFileSync(new URL('../../src/media/fixtures/good-2s.mp4', import.meta.url))

  it('sends the video, paid by its own length', async () => {
    const { studio, session } = kit([json(200, { queue_id: 'job_1' })], { files: { '/in/clip.mp4': clip } })
    const started = await studio.editVideo({ video_path: '/in/clip.mp4', prompt: 'Make it night' })
    expect(started).toMatchObject({ ok: true, job: { model: 'happywan-video-to-video', seconds: 2, resolution: '720p', price: '0.13 USDC' } })
    const body = sentBody(session)
    expect(body).toMatchObject({ model: 'happywan-video-to-video', prompt: 'Make it night', duration: '2s' })
    expect(String(body.video_url)).toMatch(/^data:video\/mp4;base64,/)
  })

  it('upscales without a prompt', async () => {
    const { studio, session } = kit([json(200, { queue_id: 'job_1' })], { files: { '/in/clip.mp4': clip } })
    expect(await studio.editVideo({ video_path: '/in/clip.mp4', change: 'upscale' })).toMatchObject({ ok: true, job: { model: 'topaz-video-upscale' } })
    expect(sentBody(session)).not.toHaveProperty('prompt')
  })

  it('asks for the video and refuses what is not one', async () => {
    const { studio, session } = kit([], { files: { '/in/notes.mp4': new TextEncoder().encode('not a video') } })
    expect((await studio.editVideo({ prompt: 'Make it night' })).reason).toMatch(/Give video_path/)
    expect((await studio.editVideo({ video_path: '/in/notes.mp4', prompt: 'Make it night' })).reason).toMatch(/could not be read as a video/)
    expect((await studio.editVideo({ video_path: '/in/notes.mp4', change: 'recolour' })).reason).toMatch(/"change" is one of/)
    expect(session.sent).toHaveLength(0)
  })

  it('does not read a video or a sound that is no file, or larger than one can be', async () => {
    const { studio, read } = kit([], {
      files: { '/in/clip.mp4': clip },
      stats: { '/in/pipe': { isFile: false, size: 0 }, '/in/film.mp4': { isFile: true, size: 500_000_001 }, '/in/album.wav': { isFile: true, size: 8_000_001 } },
    })
    expect((await studio.editVideo({ video_path: '/in/pipe' })).reason).toBe('/in/pipe is not a file, so it was not read as a video.')
    expect((await studio.editVideo({ video_path: '/in/film.mp4' })).reason).toBe('The video at /in/film.mp4 is 500.0 MB. Use one under 500 MB.')
    expect((await studio.editVideo({ change: 'lipsync', audio_path: '/in/album.wav' })).reason).toBe('The sound at /in/album.wav is 8.0 MB. Use one under 8 MB.')
    expect((await studio.editVideo({ change: 'lipsync', audio_path: '/in/pipe' })).reason).toBe('/in/pipe is not a file, so it was not read as a sound.')
    expect(read).toEqual([])
  })
})

describe('wallet', () => {
  it('tells the address, the deposit, the limits and how to fund an empty one', async () => {
    const { studio } = kit([], { free: 0n })
    const answer = await studio.wallet()
    expect(answer).toMatchObject({ ok: true, agent_wallet: AGENT, deposit_free: '0.00 USDC', withdrawable_by: 'no wallet yet', limit_for_one_job: '1.00 USDC', daily_limit: '5.00 USDC', spent_last_24h: '0.00 USDC', results_folder: '/results' })
    expect(answer.how_to_fund).toMatch(/pnpm mcp fund/)
  })

  it('leaves the funding steps out once there is a deposit, and says so when Base cannot be read', async () => {
    expect(await kit([]).studio.wallet()).not.toHaveProperty('how_to_fund')
    expect(await kit([], { free: null }).studio.wallet()).toMatchObject({ ok: true, deposit: 'Base could not be read right now.' })
  })
})

describe('file names', () => {
  it('come from the first words of the prompt', () => {
    expect(slug('A red fox, in SNOW! At dawn; under pines and more')).toBe('a-red-fox-in-snow-at')
    expect(slug('日本語')).toBe('result')
  })

  it('never reuse a name that is taken', () => {
    const taken = new Set(['fox.jpg', 'fox-2.jpg'])
    expect(freeName('fox.jpg', (name) => taken.has(name))).toBe('fox-3.jpg')
    expect(freeName('ant.mp4', (name) => taken.has(name))).toBe('ant.mp4')
  })
})
