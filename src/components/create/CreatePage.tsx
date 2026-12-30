import { Sparkle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { usePage } from '../../app/page'
import { restoreComposerFiles } from '../../app/rememberLive'
import { useCreate, type CreateKind } from '../../create'
import { useHandoff } from '../../library'
import { ImageComposer } from './ImageComposer'
import { receiveHandoff } from './itemActions'
import { Results } from './Results'
import { Preview } from './Preview'
import { VideoComposer } from './VideoComposer'
import { STAGE_ID } from '../../lib/dom'
import { VIDEO_MODES } from '../../network/generationOffers'

/**
 * A create page. The Image page is a wall of pictures with the composer
 * floating over its foot; the Video page has the composer in a left column
 * and one large stage. The three pieces
 * (composer, results, preview) know nothing of each other; they meet in the
 * store and in the shared asset library, so they can be moved around freely.
 */
export function CreatePage({ kind }: { kind: CreateKind }) {
  useEffect(() => {
    void useCreate.getState().start()
    // The files a reload took out of the composers, put back once.
    restoreComposerFiles()
  }, [])

  // A family picked in the top bar's menu or on a Home card: taken once the seller list is read, on arrival or while already here.
  const requested = usePage((s) => s.requestedModel)
  const listed = useCreate((s) => s.catalog.state === 'ready')
  useEffect(() => {
    if (requested === null || !listed) return
    const family = usePage.getState().takeRequestedModel()
    if (family === null) return
    const create = useCreate.getState()
    if (!create.catalog[kind].some((each) => each.name === family)) {
      // Home names models that no seller may have right now: landing on another one without a word reads as a mistake.
      useCreate.setState({ notice: { ...create.notice, [kind]: `${family} is not sold on the network right now. The model was left as it is.` } })
      return
    }
    if (kind === 'image') return create.setImage({ family })
    // The menu lists a model whatever mode sells it: where the mode in use does not, the page moves to one that does.
    const sold = create.catalog.video.filter((each) => each.name === family).flatMap((each) => each.offers.map((offer) => offer.mode))
    const mode = create.video.mode ?? 'create'
    const fits = sold.includes(mode) ? mode : VIDEO_MODES.find((each) => sold.includes(each))
    create.setVideo({ family, ...(fits && fits !== mode ? { mode: fits } : {}) })
  }, [requested, kind, listed])

  // A file sent over from the Assets page (or from a picture's "Animate"): taken once, on arrival or while already here.
  const handoff = useHandoff((s) => s.pending)
  useEffect(() => {
    if (handoff !== null) void receiveHandoff(kind)
  }, [handoff, kind])

  if (kind === 'image') return <Wall />

  return (
    <div className="grid min-h-0 grid-cols-[18.5rem_minmax(0,1fr)] gap-5 pt-4 pr-2.5 pb-3 pl-4">
      <aside
        aria-label="Video settings"
        // The column itself never scrolls: the composer keeps its head and its button in place and scrolls only what is between.
        className="relative flex min-h-0 flex-col"
      >
        <VideoComposer />
      </aside>
      <main id={STAGE_ID} className="relative isolate min-h-0 min-w-0 overflow-hidden rounded-card border border-white/10 bg-panel">
        <Results kind="video" />
      </main>
      <Preview />
    </div>
  )
}

/** How far the pictures scroll before the composer folds down to one line. */
const FOLD_AFTER_PX = 160

/**
 * The Image page: a wall of pictures from edge to edge, and the composer
 * floating over its foot. Scrolling down the wall folds the composer to one
 * line, out of the pictures' way; a press on that line opens it again.
 */
function Wall() {
  const [folded, setFolded] = useState(false)
  const dock = useRef<HTMLElement>(null)
  const prompt = useCreate((s) => s.image.prompt)
  // Opened from the folded line: the caret goes to the prompt.
  const [opened, setOpened] = useState(false)

  return (
    <div className="relative grid min-h-0 grid-rows-[minmax(0,1fr)]">
      <main id={STAGE_ID} className="relative isolate min-h-0 min-w-0 overflow-hidden bg-panel">
        <Results
          kind="image"
          wall
          onScrolled={(top) => {
            const fold = top > FOLD_AFTER_PX
            // Never folded away from under someone who is typing or choosing. A menu is drawn outside the dock, so an open one is read from its control.
            if (fold && (dock.current?.contains(document.activeElement) || dock.current?.querySelector('[aria-expanded="true"]'))) return
            // Only a press on the folded line puts the caret in the prompt: unfolding by scrolling back must not take the focus.
            setOpened(false)
            setFolded(fold)
          }}
        />
      </main>
      <aside ref={dock} aria-label="Image settings" className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-4">
        {folded ? (
          <button
            type="button"
            aria-expanded={false}
            onClick={() => {
              setOpened(true)
              setFolded(false)
            }}
            className="pointer-events-auto flex h-16 w-full max-w-[36rem] items-center gap-3 rounded-[20px] border-4 border-[#1c1e21] bg-[#27292c] pr-2 pl-5 text-left shadow-[0_24px_60px_rgb(0_0_0/0.65)] transition-colors hover:bg-[#2e3034]"
          >
            <span className={`min-w-0 flex-1 truncate text-[0.9375rem] ${prompt ? 'text-ink' : 'text-ink-3'}`}>{prompt || 'Describe the picture you want'}</span>
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-ctl bg-seed text-on-seed shadow-[inset_0_-3px_0_rgb(0_0_0/0.22)]">
              <Sparkle size={16} fill="currentColor" />
            </span>
            <span className="sr-only">Open the settings and the button</span>
          </button>
        ) : (
          <div className="pointer-events-auto w-full max-w-[55rem]">
            <ImageComposer autoFocus={opened} />
          </div>
        )}
      </aside>
      <Preview />
    </div>
  )
}

export function ImagePage() {
  return <CreatePage kind="image" />
}

export function VideoPage() {
  return <CreatePage kind="video" />
}
