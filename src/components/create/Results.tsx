import { ArrowRight, Clapperboard, Clock, Download, Monitor, RectangleHorizontal, RotateCcw, Trash2, Volume2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { EXAMPLE_PROMPTS, useCreate, type CreateKind } from '../../create'
import { queryAssets, useLibrary } from '../../library'
import { Formula } from './Formula'
import { AssetTile, EntryTile } from './Tile'

const WORDS: Record<CreateKind, { title: string; one: string; many: string; empty: string }> = {
  image: { title: 'Images', one: 'picture', many: 'pictures', empty: 'Describe a picture, a subject or a style, and a seller on the network makes it.' },
  video: { title: 'Videos', one: 'video', many: 'videos', empty: '' },
}

/** Our own stills, fanned out above the empty page's heading: decoration, not results. */
const COLLAGE: readonly { src: string; className: string }[] = [
  { src: '/demo/frames/08.jpg', className: 'z-10 -mr-5 h-44 w-36 -rotate-[9deg] rounded-2xl' },
  { src: '/demo/frames/06.jpg', className: 'z-0 -mr-5 h-44 w-40 rotate-[4deg] rounded-2xl' },
  { src: '/demo/frames/03.jpg', className: 'z-20 -mr-4 size-40 rounded-full' },
  { src: '/demo/home/image.jpg', className: 'z-10 h-44 w-40 rotate-[5deg] rounded-2xl' },
]

/**
 * A create page with nothing made yet: a fan of stills, the model that will
 * do the work in large letters, and a few prompts to start from. Pressing a
 * prompt fills the box; nothing is sent.
 */
function EmptyState({ kind }: { kind: CreateKind }) {
  const family = useCreate((s) => (kind === 'image' ? s.image.family : s.video.family))
  const fill = (prompt: string) => (kind === 'image' ? useCreate.getState().setImage({ prompt }) : useCreate.getState().setVideo({ prompt }))
  return (
    <div className="relative flex min-h-full flex-col items-center justify-center px-6 pt-6 pb-60 text-center">
      {/* A soft light behind the stills, so they do not sit on flat black. */}
      <div aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 h-[28rem] w-[52rem] -translate-x-1/2 -translate-y-[70%] rounded-full bg-seed/8 blur-[110px]" />
      <div aria-hidden className="relative flex items-center justify-center">
        {COLLAGE.map((still) => (
          <img
            key={still.src}
            src={still.src}
            alt=""
            className={`relative border-[3px] border-white/25 object-cover shadow-[0_24px_60px_rgb(0_0_0/0.6)] ${still.className}`}
          />
        ))}
      </div>
      <h3 className="relative mt-7 font-display text-[2.75rem] leading-[1.08] font-bold tracking-[-0.02em] uppercase">
        Start creating with
        <span className="block text-seed">{family ?? 'Antseed'}</span>
      </h3>
      <p className="relative mt-4 text-lg leading-7 text-ink-2">{WORDS[kind].empty}</p>
      <ul className="relative mt-7 flex max-w-3xl flex-wrap justify-center gap-2">
        {EXAMPLE_PROMPTS[kind].map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              title={prompt}
              onClick={() => fill(prompt)}
              className="max-w-[22rem] truncate rounded-full border border-white/10 bg-white/4 px-4 py-2 text-sm leading-5 text-ink-2 transition-colors hover:border-white/20 hover:bg-white/8 hover:text-ink"
            >
              {prompt}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

const STEP_CARD = 'flex flex-col overflow-hidden rounded-[20px] bg-white/5 text-left'
const STEP_ART = 'relative m-6 mb-0 flex h-48 items-center justify-center overflow-hidden rounded-2xl bg-white/3'

/** One step of the Video page's introduction: a small scene, its number, and what to do. */
function Step({ number, title, line, children }: { number: number; title: string; line: string; children: ReactNode }) {
  return (
    <li className={STEP_CARD}>
      <div aria-hidden className={STEP_ART}>
        {children}
      </div>
      <div className="flex flex-col gap-3 px-6 pt-6 pb-6">
        <span aria-hidden className="tnum flex size-8 items-center justify-center rounded-full border border-white/15 bg-white/8 font-mono text-sm leading-5 font-medium">
          {number}
        </span>
        <div className="flex flex-col gap-1.5">
          <h4 className="text-xl leading-6 font-semibold tracking-[-0.4px]">{title}</h4>
          <p className="text-sm leading-5 tracking-[0.1px] text-[#828282]">{line}</p>
        </div>
      </div>
    </li>
  )
}

const STEP_SETTING = 'flex flex-1 flex-col items-center gap-1 rounded-lg py-1.5 text-xs font-medium'

/**
 * The Video page with nothing made yet: how a video is made here, in three
 * steps, each with a small scene built from our own stills. Below them, the
 * way into the example flow.
 */
function VideoSteps({ onExample }: { onExample: () => void }) {
  return (
    <div className="mx-auto flex min-h-full max-w-[79rem] flex-col justify-center px-8 pt-6 pb-10">
      <h3 className="text-center font-display text-4xl leading-10 font-bold tracking-[-1.2px] uppercase">Make your video in three steps</h3>
      <p className="mt-3 text-center text-base leading-6 text-[#828282]">From a first frame to a finished video</p>
      <ol className="mt-8 grid grid-cols-3 gap-4">
        <Step number={1} title="Add a first frame" line="Optional: drop a picture for the video to start from">
          <img src="/demo/frames/03.jpg" alt="" className="absolute top-6 left-[14%] h-20 w-24 -rotate-3 rounded-xl border-2 border-white/25 object-cover shadow-[0_12px_30px_rgb(0_0_0/0.6)]" />
          <img src="/demo/frames/08.jpg" alt="" className="absolute right-[14%] bottom-5 h-32 w-40 rotate-6 rounded-2xl border-2 border-white/25 object-cover shadow-[0_16px_40px_rgb(0_0_0/0.6)]" />
        </Step>
        <Step number={2} title="Prompt and adjust" line="Describe the shot, then set its length, shape and sound">
          <div className="flex size-full flex-col justify-between gap-2 p-4 text-left">
            <p className="line-clamp-4 text-[0.8125rem] leading-5 text-ink-3">
              <span className="mb-1 block text-ink-2">Prompt</span>
              A slow dolly in on a single ant climbing a blade of grass at sunrise, dew drops catching the light.
            </p>
            <div className="flex shrink-0 gap-1 rounded-ctl bg-white/5 p-1 text-ink-2">
              <span className={STEP_SETTING}>
                <Clock size={16} />5 s
              </span>
              <span className={STEP_SETTING}>
                <RectangleHorizontal size={16} />
                16:9
              </span>
              <span className={`${STEP_SETTING} bg-white/10 text-ink`}>
                <Monitor size={16} className="text-seed" />
                720p
              </span>
              <span className={STEP_SETTING}>
                <Volume2 size={16} />
                On
              </span>
            </div>
          </div>
        </Step>
        <Step number={3} title="Generate and keep" line="Download the take, reuse its settings, or open it in the studio">
          <img src="/demo/frames/06.jpg" alt="" className="h-36 w-[78%] rounded-2xl border-2 border-white/25 object-cover shadow-[0_16px_40px_rgb(0_0_0/0.6)]" />
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-ctl border border-white/10 bg-raised p-1 text-ink-2 shadow-[0_8px_24px_rgb(0_0_0/0.6)]">
            <span className="flex size-8 items-center justify-center rounded-lg bg-white/10 text-ink">
              <Download size={16} />
            </span>
            <span className="flex size-8 items-center justify-center">
              <RotateCcw size={16} />
            </span>
            <span className="flex size-8 items-center justify-center">
              <Clapperboard size={16} />
            </span>
            <span className="flex size-8 items-center justify-center">
              <Trash2 size={16} />
            </span>
          </div>
        </Step>
      </ol>
      {/* The way into the example: the same three steps, slower, with the words to type. */}
      <div className="mt-4 flex items-center gap-5 rounded-[20px] bg-white/5 py-4 pr-4 pl-5">
        <div aria-hidden className="flex shrink-0 items-center">
          <img src="/demo/formula/sheet.jpg" alt="" className="z-0 -mr-6 h-14 w-20 -rotate-6 rounded-lg border-2 border-white/20 object-cover" />
          <img src="/demo/formula/shot.jpg" alt="" className="z-10 -mr-6 h-16 w-24 rounded-lg border-2 border-white/25 object-cover shadow-[0_8px_24px_rgb(0_0_0/0.6)]" />
          <img src="/demo/frames/06.jpg" alt="" className="z-0 h-14 w-20 rotate-6 rounded-lg border-2 border-white/20 object-cover" />
        </div>
        <div className="min-w-0 flex-1 text-left">
          <p className="text-lg leading-6 font-semibold tracking-[-0.2px]">Not sure where to start?</p>
          <p className="mt-1 text-sm leading-5 text-[#828282]">Follow the formula behind our example film: nine steps, from a character sheet to a finished video.</p>
        </div>
        <button
          type="button"
          onClick={onExample}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-ctl bg-white px-5 text-sm font-semibold text-black transition-colors hover:bg-white/85"
        >
          Start the example
          <ArrowRight size={16} aria-hidden />
        </button>
      </div>
    </div>
  )
}

/**
 * The stage of a create page: what is being made, then everything made, newest
 * first. The finished results are the library's generated files of this kind,
 * the same ones the Assets page lists. Rows of equal height, each tile as
 * wide as its own shape makes it. As a `wall` (the Image page) the tiles are
 * three to a row, edge to edge, with room left at the foot for the composer
 * that floats over them.
 */
export function Results({ kind, wall = false, onScrolled }: { kind: CreateKind; wall?: boolean; onScrolled?: (top: number) => void }) {
  const every = useLibrary((s) => s.assets)
  const status = useLibrary((s) => s.status)
  const storage = useLibrary((s) => s.notice)
  const all = useCreate((s) => s.entries)
  const assets = queryAssets(every, { origin: 'generated', kind })
  const entries = all.filter((entry) => entry.kind === kind)
  const words = WORDS[kind]
  // The example flow on the empty Video page: the step it is on, or null while it is closed.
  const [example, setExample] = useState<number | null>(null)
  const empty = assets.length === 0 && entries.length === 0

  return (
    <section aria-label={words.title} className="flex h-full min-h-0 flex-col">
      {/* An empty page is all invitation: the count and the note about storage come with the first result. */}
      <header className={`h-12 shrink-0 items-center gap-3 px-5 ${empty ? 'hidden' : 'flex'} ${wall ? '' : 'border-b border-white/6'}`}>
        <h2 className="font-display text-base font-semibold">{words.title}</h2>
        {assets.length > 0 ? (
          <span className="tnum text-xs text-ink-3">
            {assets.length} {assets.length === 1 ? words.one : words.many}
          </span>
        ) : null}
        <span className="ml-auto text-xs text-ink-3">Kept in this browser, with your other assets. Download what you want to keep.</span>
      </header>

      {storage ? (
        <p role="alert" className="px-5 pt-4 text-sm text-danger">
          {storage}
        </p>
      ) : null}

      {/* The example starts at its top, wherever the page under it was scrolled to: a new box each way. */}
      <div key={example === null ? 'results' : 'example'} className="scroll-thin min-h-0 flex-1 overflow-y-auto" onScroll={onScrolled ? (event) => onScrolled(event.currentTarget.scrollTop) : undefined}>
        {empty ? (
          // While the stored files are still being listed there is nothing to say yet.
          status === 'ready' || status === 'idle' ? (
            kind === 'video' ? (
              example === null ? (
                <VideoSteps onExample={() => setExample(0)} />
              ) : (
                <Formula at={example} onStep={setExample} onClose={() => setExample(null)} />
              )
            ) : (
              <EmptyState kind={kind} />
            )
          ) : null
        ) : (
          <ul className={wall ? 'grid grid-cols-3 gap-0.5 pb-64' : 'flex flex-wrap content-start gap-2 p-4'}>
            {entries.map((entry) => (
              <EntryTile key={entry.id} entry={entry} cell={wall} />
            ))}
            {assets.map((asset) => (
              <AssetTile key={asset.id} asset={asset} cell={wall} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
