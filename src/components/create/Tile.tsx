import { AlertTriangle, Clapperboard, Download, Film, HardDriveDownload, Loader, Maximize2, Mic, PauseCircle, RotateCcw, StepForward, Trash2, Wand2, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { Entry } from '../../create'
import { chargedText, elapsed, phaseText, shapeOf } from '../../create/format'
import type { Asset, SourceMode } from '../../library'
import { Chip } from '../../ui/Chip'
import { assetActions, entryActions, useSourceActions } from './itemActions'
import { useAssetUrl } from '../../library/useAssetUrl'

const TILE = 'group relative h-56 max-w-full overflow-hidden rounded-ctl border border-white/8 bg-well'
/** A tile in the Image page's wall of pictures: three to a row, edge to edge, all one shape. */
const CELL = 'group relative aspect-video overflow-hidden bg-well'

/** The tile's box: its own shape at the row's height, or one cell of the wall. */
function box(cell: boolean, shape: number): { className: string; style?: { aspectRatio: string } } {
  return cell ? { className: CELL } : { className: TILE, style: { aspectRatio: String(shape) } }
}
const ACTION =
  'flex size-9 items-center justify-center rounded-full bg-black/45 text-ink backdrop-blur-md transition-colors hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-seed'
const TEXT_ACTION = 'inline-flex h-7 items-center gap-1.5 rounded-strip bg-white/10 px-2.5 text-xs font-medium transition-colors hover:bg-white/15'
const MAIN_ACTION = `${TEXT_ACTION} bg-seed text-on-seed hover:bg-seed-bright`

/** The time now, ticking each second while `active`. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}

const SOURCE_ICONS: Record<SourceMode, LucideIcon> = { edit: Wand2, extend: StepForward, lipsync: Mic, upscale: Maximize2 }

/** The small picture for sending a video to the Video page in one of its modes. */
export function SourceIcon({ mode, size }: { mode: SourceMode; size: number }) {
  const Icon = SOURCE_ICONS[mode]
  return <Icon size={size} aria-hidden />
}

function Action({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onPress} className={ACTION}>
      {children}
    </button>
  )
}

/**
 * One finished result: a file in the library. Its box has the shape of the
 * file itself, at the row's height. It shows the library's small poster; a
 * video's own file is asked for only while the pointer is on it, to play.
 */
export function AssetTile({ asset, cell = false }: { asset: Asset; cell?: boolean }) {
  const actions = assetActions(asset)
  const sourceActions = useSourceActions()
  const [active, setActive] = useState(false)
  // Without a poster there is nothing to show but the file itself.
  const url = useAssetUrl(active || !asset.poster ? asset.id : null)
  const what = asset.kind === 'image' ? 'picture' : 'video'
  const words = asset.prompt ?? asset.name
  const still = asset.poster ?? (asset.kind === 'image' ? url : null)

  return (
    <li
      {...box(cell, shapeOf(asset))}
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
    >
      {still ? <img src={still} alt={words} className="absolute inset-0 size-full object-cover" /> : null}
      {asset.kind === 'video' && url && (active || !asset.poster) ? (
        <video src={url} autoPlay={active} muted loop playsInline preload="metadata" aria-label={words} className="absolute inset-0 size-full object-cover" />
      ) : null}
      {/* The whole tile opens the large preview; the actions sit above it. */}
      <button
        type="button"
        aria-label={`Open ${what}: ${words}`}
        onClick={actions.open}
        className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-seed"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/75 to-transparent opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100" />
      {asset.kind === 'video' && asset.duration ? (
        <div className="pointer-events-none absolute top-2 left-2 flex gap-1">
          <Chip>{Math.round(asset.duration)} s</Chip>
        </div>
      ) : null}
      {/* What is done with the file, down the right edge; what is made from it, in the bottom corner. */}
      <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <Action label={`Download ${what}`} onPress={actions.download}>
          <Download size={16} aria-hidden />
        </Action>
        <Action label="Use this prompt and settings again" onPress={() => void actions.reuse()}>
          <RotateCcw size={16} aria-hidden />
        </Action>
        <Action label="Delete from this browser" onPress={actions.remove}>
          <Trash2 size={16} aria-hidden />
        </Action>
      </div>
      <div className="absolute right-2.5 bottom-2.5 flex gap-1.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        {asset.kind === 'image' ? (
          <>
            <Action label="Edit: make a new picture from this one" onPress={actions.rework}>
              <Wand2 size={16} aria-hidden />
            </Action>
            <Action label="Animate: start a video from this picture" onPress={actions.animate}>
              <Film size={16} aria-hidden />
            </Action>
          </>
        ) : (
          <>
            {/* One for each thing a seller's model can do with a video right now. */}
            {sourceActions.map((action) => (
              <Action key={action.mode} label={action.hint} onPress={() => actions.toVideo(action.mode)}>
                <SourceIcon mode={action.mode} size={16} />
              </Action>
            ))}
            <Action label="Open in the editing room" onPress={() => void actions.edit()}>
              <Clapperboard size={16} aria-hidden />
            </Action>
          </>
        )}
      </div>
    </li>
  )
}

const HEADINGS: Record<Exclude<Entry['status'], 'making'>, string> = { failed: 'Not made', held: 'Paused', unsaved: 'Not saved' }

/**
 * Something that is not a file in the library: a result being made, one that
 * failed, a video job that is kept, or a result the library could not store.
 * Each says what it is and offers what can be done about it.
 */
export function EntryTile({ entry, cell = false }: { entry: Entry; cell?: boolean }) {
  const actions = entryActions(entry)
  const making = entry.status === 'making'
  const now = useNow(making)
  const what = entry.kind === 'image' ? 'picture' : 'video'

  if (making) {
    return (
      <li {...box(cell, shapeOf(entry))}>
        <div role="status" className="absolute inset-0 flex flex-col justify-between p-3">
          <div className="absolute inset-0 motion-safe:animate-pulse bg-linear-to-br from-white/8 via-transparent to-white/5" />
          <div className="relative flex items-center justify-between gap-2">
            <Chip tone="seed">
              <Loader size={12} className="mr-1.5 animate-spin" aria-hidden />
              {phaseText(entry.progress, entry.kind)}
            </Chip>
            <span className="tnum text-xs text-ink-2" aria-label="Time so far">
              {elapsed(now - entry.createdAt)}
            </span>
          </div>
          <div className="relative">
            {entry.progress?.text ? <p className="mb-1 truncate text-2xs text-ink-3">{entry.progress.text}</p> : null}
            <p className="line-clamp-3 text-xs leading-4 text-ink-2">{entry.prompt}</p>
            {/* A video can take minutes, and a seller can stop answering: there is always a way out that keeps the job. */}
            {entry.kind === 'video' && entry.progress?.phase !== 'downloading' && entry.progress?.phase !== 'sending' ? (
              <button type="button" onClick={actions.pause} title="Stopping keeps the job. You can resume it or give it up." className={`${TEXT_ACTION} mt-2`}>
                <PauseCircle size={13} aria-hidden />
                Stop waiting
              </button>
            ) : null}
          </div>
        </div>
      </li>
    )
  }

  const held = entry.status === 'held'
  return (
    <li {...box(cell, shapeOf(entry))}>
      {entry.file ? (
        // The result itself, from this tab's memory, behind the words about it.
        entry.kind === 'image' ? (
          <img src={entry.file.url} alt={entry.prompt} className="absolute inset-0 size-full object-cover opacity-35" />
        ) : (
          <video src={entry.file.url} muted playsInline preload="metadata" aria-label={entry.prompt} className="absolute inset-0 size-full object-cover opacity-35" />
        )
      ) : null}
      <div className="absolute inset-0 flex min-w-56 flex-col gap-2 p-3">
        <div className="flex items-center gap-1.5 text-xs font-medium">
          {held ? <PauseCircle size={14} className="shrink-0 text-ink-2" aria-hidden /> : <AlertTriangle size={14} className="shrink-0 text-danger" aria-hidden />}
          <span className={held ? '' : 'text-danger'}>{held && entry.hold === 'price' ? 'Waiting for your yes' : HEADINGS[entry.status as Exclude<Entry['status'], 'making'>]}</span>
          <span className="ml-auto truncate text-ink-3">{held ? '' : chargedText(entry)}</span>
        </div>
        <p className="scroll-thin min-h-0 flex-1 overflow-y-auto text-xs leading-4 text-ink-2">{entry.note ?? 'No reason was given.'}</p>
        <div className="flex flex-wrap gap-1.5">
          {held ? (
            <>
              <button type="button" onClick={actions.resume} className={MAIN_ACTION}>
                {entry.hold === 'price' ? 'Accept and download' : 'Resume'}
              </button>
              <button type="button" onClick={actions.forget} className={TEXT_ACTION}>
                Give it up
              </button>
            </>
          ) : entry.status === 'unsaved' && entry.file ? (
            <>
              <a href={entry.file.url} download={entry.file.name} className={MAIN_ACTION}>
                <Download size={13} aria-hidden />
                Download {what}
              </a>
              <button type="button" onClick={actions.saveAgain} className={TEXT_ACTION}>
                <HardDriveDownload size={13} aria-hidden />
                Save again
              </button>
              <button type="button" onClick={actions.dismiss} className={TEXT_ACTION}>
                <Trash2 size={13} aria-hidden />
                Discard
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={actions.retry} className={TEXT_ACTION}>
                <RotateCcw size={13} aria-hidden />
                Reuse prompt
              </button>
              <button type="button" onClick={actions.dismiss} className={TEXT_ACTION}>
                <Trash2 size={13} aria-hidden />
                Dismiss
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  )
}
