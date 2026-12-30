import { describe, expect, it } from 'vitest'
import { EMPTY_IMAGE_DRAFT, EMPTY_VIDEO_DRAFT, type Frame, type ImageDraft, type VideoDraft } from '../create/compose'
import { filesOf, imageWords, NO_FILES, readRemembered, REMEMBER_KEY, startRemembering, videoWords, type RememberDeps } from './remember'

const frame = (sourceId: string | null): Frame => ({ dataUrl: 'data:image/png;base64,AA', name: 'a.png', width: 1, height: 1, sourceId })

describe('readRemembered', () => {
  it('reads nothing from nothing, and from what is not JSON', () => {
    expect(readRemembered(null)).toBeNull()
    expect(readRemembered('{')).toBeNull()
    expect(readRemembered('7')).toBeNull()
  })

  it('keeps fields of the right kind and drops the rest', () => {
    const read = readRemembered(JSON.stringify({ image: { prompt: 'an ant', count: 'four', format: 'gif', family: 'FLUX 2' }, video: { mode: 'dance', seconds: 8, sound: false }, files: { firstFrame: 3, videoReferences: ['a', 4] }, studioClip: 'clip_1' }))
    expect(read?.image).toEqual({ ...imageWords(EMPTY_IMAGE_DRAFT), prompt: 'an ant', family: 'FLUX 2' })
    expect(read?.video).toEqual({ ...videoWords(EMPTY_VIDEO_DRAFT), seconds: 8, sound: false })
    expect(read?.files).toEqual({ ...NO_FILES, videoReferences: ['a'] })
    expect(read?.studioClip).toBe('clip_1')
  })
})

it('filesOf lists only the files the library holds', () => {
  const image: ImageDraft = { ...EMPTY_IMAGE_DRAFT, references: [frame('a'), frame(null)] }
  const video: VideoDraft = { ...EMPTY_VIDEO_DRAFT, firstFrame: frame('b'), references: [frame('c')] }
  expect(filesOf(image, video)).toEqual({ ...NO_FILES, imageReferences: ['a'], firstFrame: 'b', videoReferences: ['c'] })
})

describe('startRemembering', () => {
  function world(saved: string | null) {
    const kept = new Map<string, string>(saved ? [[REMEMBER_KEY, saved]] : [])
    type Create = ReturnType<RememberDeps['create']['getState']>
    type Clip = { sourceAssetId?: string | null } | null
    const calls: string[] = []
    const createListeners: ((state: Create) => void)[] = []
    const studioListeners: ((state: { clip: Clip }) => void)[] = []
    let create: Create = {
      image: EMPTY_IMAGE_DRAFT,
      video: EMPTY_VIDEO_DRAFT,
      start: async () => void calls.push('start'),
      addReference: async (id) => (calls.push(`image reference ${id}`), true),
      useAsFirstFrame: async (id, stay) => {
        calls.push(`first frame ${id} ${String(stay)}`)
        setCreate({ video: { ...create.video, firstFrame: frame(id) } })
        return true
      },
      useAsLastFrame: async (id) => (calls.push(`last frame ${id}`), true),
      addVideoReference: async (id) => (calls.push(`video reference ${String(id)}`), true),
      useAssetAsClip: async (which, id) => (calls.push(`${which} ${id}`), true),
    }
    let studio: { clip: Clip; opening?: object | null } = { clip: null }
    const setCreate = (change: Partial<Create>) => {
      create = { ...create, ...change }
      for (const listener of createListeners) listener(create)
    }
    const setClip = (clip: Clip) => {
      studio = { clip }
      for (const listener of studioListeners) listener(studio)
    }
    const remembering = startRemembering({
      store: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) },
      create: { getState: () => create, setState: setCreate, subscribe: (listener) => (createListeners.push(listener), () => {}) },
      studio: { getState: () => studio, subscribe: (listener) => (studioListeners.push(listener), () => {}) },
      file: async (id) => (id === 'gone' ? null : { blob: new Blob(['x'], { type: 'video/mp4' }), name: `${id}.mp4` }),
      openClip: async (file) => {
        calls.push(`open ${file.name}`)
        setClip({ sourceAssetId: 'clip_1' })
      },
    })
    const written = () => readRemembered(kept.get(REMEMBER_KEY) ?? null)
    const setOpening = (opening: object | null) => void (studio = { ...studio, opening })
    return { remembering, calls, written, setCreate, setClip, setOpening, create: () => create }
  }

  it('puts the words back at once and writes them as they change', () => {
    const w = world(JSON.stringify({ image: { prompt: 'an ant' }, video: { prompt: 'a clip', mode: 'edit' } }))
    expect(w.create().image.prompt).toBe('an ant')
    expect(w.create().video.mode).toBe('edit')
    w.setCreate({ image: { ...w.create().image, prompt: 'two ants' } })
    expect(w.written()?.image.prompt).toBe('two ants')
  })

  it('keeps the saved files until they are put back, then follows the composers', async () => {
    const files = { ...NO_FILES, imageReferences: ['i1'], firstFrame: 'f1', lastFrame: 'l1', videoReferences: ['r1'], sourceVideo: 's1' }
    const w = world(JSON.stringify({ files }))
    // A change before the files are back must not write them away.
    w.setCreate({ video: { ...w.create().video, prompt: 'typed early' } })
    expect(w.written()?.files).toEqual(files)

    await w.remembering.restoreFiles()
    await w.remembering.restoreFiles()
    expect(w.calls).toEqual(['start', 'image reference i1', 'first frame f1 true', 'last frame l1', 'video reference r1', 'sourceVideo s1'])
    // From here the composers are what is written: only the first frame is in this stand-in's state.
    expect(w.written()?.files).toEqual({ ...NO_FILES, firstFrame: 'f1' })
  })

  it('opens the remembered video once, and forgets one that is gone or was closed', async () => {
    const w = world(JSON.stringify({ studioClip: 'clip_1' }))
    // The app starting with no video is not the user closing it.
    w.setClip(null)
    expect(w.written()?.studioClip ?? 'clip_1').toBe('clip_1')
    await w.remembering.restoreStudioClip()
    expect(w.calls).toEqual(['open clip_1.mp4'])
    w.setClip(null)
    expect(w.written()?.studioClip).toBeNull()

    const gone = world(JSON.stringify({ studioClip: 'gone' }))
    await gone.remembering.restoreStudioClip()
    expect(gone.calls).toEqual([])
    expect(gone.written()?.studioClip).toBeNull()
  })

  it('does not overtake a video the user started opening while the remembered one was fetched', async () => {
    const w = world(JSON.stringify({ studioClip: 'clip_1' }))
    const restoring = w.remembering.restoreStudioClip()
    // Chosen by hand before the library answered: it is being read in, and nothing is open yet.
    w.setOpening({ name: 'mine.mp4' })
    await restoring
    expect(w.calls).toEqual([])
    w.setOpening(null)
    w.setClip({ sourceAssetId: 'clip_2' })
    expect(w.written()?.studioClip).toBe('clip_2')
  })
})
