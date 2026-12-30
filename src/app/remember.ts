/**
 * What a reload gives back. The Image and Video composers (prompt, model,
 * settings, and which library files are attached) and the video open in the
 * editing room are written to this browser as they change, and put back when
 * the app starts. Only ids of library files are written, never the files: a
 * file that has since been deleted is simply not there any more.
 */
import { EMPTY_IMAGE_DRAFT, EMPTY_VIDEO_DRAFT, type Frame, type ImageDraft, type VideoDraft } from '../create/compose'

export const REMEMBER_KEY = 'antseed-studio.workspace'

type ImageWords = Omit<ImageDraft, 'references'>
type VideoWords = Omit<VideoDraft, 'firstFrame' | 'lastFrame' | 'references' | 'sourceVideo' | 'referenceVideo' | 'soundTrack'>

/** Library ids of the files attached to the composers. */
export interface RememberedFiles {
  imageReferences: string[]
  firstFrame: string | null
  lastFrame: string | null
  videoReferences: string[]
  sourceVideo: string | null
  referenceVideo: string | null
}

export interface Remembered {
  image: ImageWords
  video: VideoWords
  files: RememberedFiles
  /** The library id of the video open in the editing room, or null. */
  studioClip: string | null
}

export const NO_FILES: RememberedFiles = { imageReferences: [], firstFrame: null, lastFrame: null, videoReferences: [], sourceVideo: null, referenceVideo: null }

const ids = (frames: readonly Frame[]) => frames.flatMap((frame) => (frame.sourceId ? [frame.sourceId] : []))

export function imageWords(draft: ImageDraft): ImageWords {
  const { references: _references, ...words } = draft
  return words
}

export function videoWords(draft: VideoDraft): VideoWords {
  const { firstFrame: _first, lastFrame: _last, references: _references, sourceVideo: _source, referenceVideo: _reference, soundTrack: _sound, ...words } = draft
  return words
}

export function filesOf(image: ImageDraft, video: VideoDraft): RememberedFiles {
  return {
    imageReferences: ids(image.references),
    firstFrame: video.firstFrame?.sourceId ?? null,
    lastFrame: video.lastFrame?.sourceId ?? null,
    videoReferences: ids(video.references),
    sourceVideo: video.sourceVideo?.sourceId ?? null,
    referenceVideo: video.referenceVideo?.sourceId ?? null,
  }
}

const MODES: readonly string[] = ['create', 'reference', 'edit', 'extend', 'lipsync', 'upscale']

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : [])

/** Reads what was written, keeping only fields of the right kind: anything else falls back to an empty composer. */
export function readRemembered(raw: string | null): Remembered | null {
  if (!raw) return null
  let saved: Partial<Record<keyof Remembered, unknown>>
  try {
    saved = JSON.parse(raw) as typeof saved
  } catch {
    return null
  }
  if (typeof saved !== 'object' || saved === null) return null
  const pick = <T extends object>(empty: T, from: unknown): T => {
    const given = typeof from === 'object' && from !== null ? (from as Record<string, unknown>) : {}
    const out = { ...empty } as Record<string, unknown>
    for (const key of Object.keys(empty)) {
      const value = given[key]
      const model = (empty as Record<string, unknown>)[key]
      // A field that is null when empty (a chosen model, a chosen seller, a mode) holds a word when set.
      if (model === null ? typeof value === 'string' : typeof value === typeof model) out[key] = value
    }
    return out as T
  }
  const image = pick(imageWords(EMPTY_IMAGE_DRAFT), saved.image)
  const video = pick(videoWords(EMPTY_VIDEO_DRAFT), saved.video)
  if (image.format !== 'jpeg' && image.format !== 'webp') image.format = EMPTY_IMAGE_DRAFT.format
  if (video.mode !== null && !MODES.includes(video.mode)) video.mode = null
  const files = typeof saved.files === 'object' && saved.files !== null ? (saved.files as Record<string, unknown>) : {}
  return {
    image,
    video,
    files: {
      imageReferences: texts(files.imageReferences),
      firstFrame: text(files.firstFrame),
      lastFrame: text(files.lastFrame),
      videoReferences: texts(files.videoReferences),
      sourceVideo: text(files.sourceVideo),
      referenceVideo: text(files.referenceVideo),
    },
    studioClip: text(saved.studioClip),
  }
}

/** The parts of the app this reads from and writes to. Passed in, so tests can stand in for them. */
export interface RememberDeps {
  store: Pick<Storage, 'getItem' | 'setItem'>
  create: {
    getState(): CreateSide
    setState(change: { image: ImageDraft; video: VideoDraft }): void
    subscribe(listener: (state: CreateSide) => void): () => void
  }
  studio: {
    /** `opening` is set while a chosen video is being read in. */
    getState(): { clip: { sourceAssetId?: string | null } | null; opening?: object | null }
    subscribe(listener: (state: { clip: { sourceAssetId?: string | null } | null }) => void): () => void
  }
  /** A library file's bytes and name, or null when it is gone. */
  file(assetId: string): Promise<{ blob: Blob; name: string } | null>
  /** Open a video file in the editing room. */
  openClip(file: File): Promise<unknown>
}

interface CreateSide {
  image: ImageDraft
  video: VideoDraft
  start(): Promise<void>
  addReference(assetId: string): Promise<boolean>
  useAsFirstFrame(assetId: string, stay?: boolean): Promise<boolean>
  useAsLastFrame(assetId: string): Promise<boolean>
  addVideoReference(source: string | Blob, name?: string): Promise<boolean>
  useAssetAsClip(which: 'sourceVideo' | 'referenceVideo', assetId: string): Promise<boolean>
}

export interface Remembering {
  /** Put the composers' files back. Call when a create page shows; it runs once. */
  restoreFiles(): Promise<void>
  /** Open the video that was open in the editing room. Call when the room shows; it runs once. */
  restoreStudioClip(): Promise<void>
}

/**
 * Start remembering. The words (prompt, model, settings) are put back at
 * once, before anything is drawn. Files wait for the page that shows them,
 * because putting them back reads the library and the seller list.
 */
export function startRemembering(deps: RememberDeps): Remembering {
  const read = () => {
    try {
      return readRemembered(deps.store.getItem(REMEMBER_KEY))
    } catch {
      return null
    }
  }
  const saved = read()
  // What is written next. Until the files and the video are back, what was saved of them stands.
  const now: Remembered = saved ?? { image: imageWords(EMPTY_IMAGE_DRAFT), video: videoWords(EMPTY_VIDEO_DRAFT), files: NO_FILES, studioClip: null }
  let filesBack = saved === null
  let clipBack = saved === null || saved.studioClip === null
  let written = ''

  const write = () => {
    const next = JSON.stringify(now)
    if (next === written) return
    written = next
    try {
      deps.store.setItem(REMEMBER_KEY, next)
    } catch {
      // Storage is full or switched off: a reload starts empty, as it did before.
    }
  }

  if (saved) {
    const state = deps.create.getState()
    deps.create.setState({ image: { ...state.image, ...saved.image }, video: { ...state.video, ...saved.video } })
  }

  let image = deps.create.getState().image
  let video = deps.create.getState().video
  deps.create.subscribe((state) => {
    if (state.image === image && state.video === video) return
    image = state.image
    video = state.video
    now.image = imageWords(image)
    now.video = videoWords(video)
    if (filesBack) now.files = filesOf(image, video)
    write()
  })

  deps.studio.subscribe((state) => {
    const id = state.clip?.sourceAssetId ?? null
    // No video open before the remembered one was tried is the app starting, not the user closing it.
    if (id === null && !clipBack) return
    if (state.clip) clipBack = true
    if (now.studioClip === id) return
    now.studioClip = id
    write()
  })

  let restoringFiles: Promise<void> | null = null
  let restoringClip: Promise<void> | null = null

  return {
    restoreFiles() {
      restoringFiles ??= (async () => {
        if (filesBack) return
        const files = saved?.files ?? NO_FILES
        try {
          const create = deps.create.getState()
          // The seller list says which files the chosen model takes.
          await create.start()
          for (const id of files.imageReferences) await create.addReference(id)
          if (files.firstFrame) await create.useAsFirstFrame(files.firstFrame, true)
          if (files.lastFrame && deps.create.getState().video.firstFrame) await create.useAsLastFrame(files.lastFrame)
          for (const id of files.videoReferences) await create.addVideoReference(id)
          if (files.sourceVideo) await create.useAssetAsClip('sourceVideo', files.sourceVideo)
          if (files.referenceVideo) await create.useAssetAsClip('referenceVideo', files.referenceVideo)
        } catch {
          // A file that cannot be put back is left out; the words are already there.
        }
        filesBack = true
        const state = deps.create.getState()
        now.files = filesOf(state.image, state.video)
        write()
      })()
      return restoringFiles
    },
    restoreStudioClip() {
      restoringClip ??= (async () => {
        const id = saved?.studioClip ?? null
        // A video the user has opened, or is opening, by hand.
        const taken = () => {
          const { clip, opening } = deps.studio.getState()
          return clip !== null || (opening ?? null) !== null
        }
        if (clipBack || id === null || taken()) {
          clipBack = true
          return
        }
        try {
          const kept = await deps.file(id)
          // Opened in the meantime by hand, or still being read in: that video stays, and is not overtaken by this one.
          if (kept && !taken()) await deps.openClip(new File([kept.blob], kept.name, { type: kept.blob.type || 'video/mp4' }))
        } catch {
          // The room stays empty, as it would have been.
        }
        clipBack = true
        if (!deps.studio.getState().clip) {
          now.studioClip = null
          write()
        }
      })()
      return restoringClip
    },
  }
}
