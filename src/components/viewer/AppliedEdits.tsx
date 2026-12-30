import { ChevronLeft, Download, Layers, Maximize2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { layerPriceLabel } from '../../live'
import { isDemoEdit } from '../../studio/demoProject'
import { formatClock } from '../../studio/format'
import { KIND_LOOK } from '../../studio/kinds'
import { useStudio } from '../../studio/store'
import { isLiveEdit, type EditLayer } from '../../studio/types'
import { Fact } from '../../ui/Fact'
import { Checkbox } from './Checkbox'
import { downloadEdits } from './download'
import {
  canDownload,
  chosenForDownload,
  downloadHint,
  downloadLabel,
  editName,
  editNote,
  failureText,
  frameAt,
  numberedNewestFirst,
  pickState,
  priceWord,
  tickedAmong,
  type NumberedEdit,
} from './editList'
import { hasResult, resultTime } from './results'

// Seconds included: several edits can be made within the same minute.
const TIME_OF_DAY = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })

const ICON_BUTTON =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] text-ink transition-colors hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent'

/*
  The part that scrolls between the header and the footer. Its scrollbar is
  drawn here, not left to the system, so it stays in sight as a narrow thumb
  on a faint track instead of appearing only while scrolling.
*/
const SCROLL_AREA =
  'min-h-0 flex-1 overflow-y-auto pl-3.5 [&::-webkit-scrollbar]:w-3.5 [&::-webkit-scrollbar-track]:bg-white/10 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-solid [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-white/35 [&::-webkit-scrollbar-thumb]:bg-clip-padding'

/** What the popover is showing and what has been asked of it. */
export interface AppliedEditsState {
  /** Ids of the edits ticked for download. */
  ticked: readonly string[]
  /** The edit whose versions are open in place of the list, or null for the list. */
  versionsOf: string | null
}

interface AppliedEditsViewProps {
  state: AppliedEditsState
  /** Id for the heading, which names the popover. */
  titleId: string
  onTick: (id: string, ticked: boolean) => void
  onTickAll: (ticked: boolean) => void
  /** Save these edits' videos. Only edits that can be downloaded are ever handed over. */
  onDownload: (layers: EditLayer[]) => void
  onVersions: (id: string | null) => void
  onGoTo: (layer: EditLayer) => void
  onClose: () => void
}

/**
 * What an edit looks like, small. A real edit whose video is here shows a
 * frame of that video. A sample edit shows the footage with its stand-in
 * look. A real edit with no video yet shows the footage as it is: giving it a
 * stand-in look would pass off a made-up result as the one being paid for.
 * Until the frames are made, the tool's icon.
 */
function EditPicture({ layer, frame }: { layer: EditLayer; frame: string | null }) {
  const Icon = KIND_LOOK[layer.kind].icon
  if (hasResult(layer)) {
    // "#t=" asks the browser to show the frame at that second and no more is loaded than it takes.
    const middle = resultTime(layer, (layer.start + layer.end) / 2).toFixed(2)
    return (
      <video
        src={`${layer.live.resultUrl}#t=${middle}`}
        muted
        playsInline
        preload="metadata"
        tabIndex={-1}
        aria-hidden="true"
        className="size-full object-cover"
      />
    )
  }
  return frame ? (
    <img
      src={frame}
      alt=""
      draggable={false}
      className="size-full object-cover"
      style={isLiveEdit(layer) ? undefined : { filter: KIND_LOOK[layer.kind].placeholderFilter }}
    />
  ) : (
    <span className="flex size-full items-center justify-center bg-raised text-ink-3">
      <Icon size={18} aria-hidden="true" />
    </span>
  )
}

const TILE = 'size-15 shrink-0 overflow-hidden rounded-strip'
/** Marks a sample edit wherever a real one would show its price and seller. */
const SAMPLE_PILL = 'inline-flex rounded-full bg-white/10 px-2 text-xs leading-5 font-medium text-ink-2'
const SMALL_PRINT = 'text-[0.8125rem] leading-5'
const PICTURE_TILE = `${TILE} border border-white/90`

/** The colour of the words beside an edit's seconds: a failure stands out, the rest read as plain facts. */
function noteTone(layer: EditLayer): string {
  return layer.status === 'failed' ? 'text-danger' : 'text-ink'
}

interface EditBlockProps {
  edit: NumberedEdit
  frame: string | null
  ticked: boolean
  onTick: (ticked: boolean) => void
  onDownload: () => void
  onVersions: () => void
  onGoTo: () => void
}

/**
 * Under an edit's name: what a real edit cost and who made it, or the word
 * "Sample" where those would be. A sample edit has neither a price nor a seller.
 */
function EditSource({ layer, className = '' }: { layer: EditLayer; className?: string }) {
  if (!isLiveEdit(layer)) {
    return (
      <p className={`mt-1 flex ${className}`}>
        <span className={SAMPLE_PILL}>Sample</span>
      </p>
    )
  }
  return (
    <p className={`flex gap-2 text-white/50 ${SMALL_PRINT} ${className}`}>
      <span className="tnum shrink-0 font-medium text-ink">
        {priceWord(layer)} {layerPriceLabel(layer)}
      </span>
      <span className="truncate" title={`${layer.sellerName}, ${layer.modelName}`}>
        {layer.sellerName}, {layer.modelName}
      </span>
    </p>
  )
}

function EditBlock({ edit, frame, ticked, onTick, onDownload, onVersions, onGoTo }: EditBlockProps) {
  const { layer } = edit
  const name = editName(edit)
  const note = editNote(layer)
  const Icon = KIND_LOOK[layer.kind].icon
  // A hidden edit is left out of the result, so it steps back here too. Its controls stay at full strength.
  const dimmed = layer.status === 'ready' && !layer.enabled ? 'opacity-50' : ''
  const ready = canDownload(layer)
  const failure = failureText(layer)

  return (
    <li className="pt-4 pr-[15px] pb-3.5">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="tnum flex gap-2 text-[0.8125rem] leading-5 whitespace-nowrap">
            <span className={`text-white/50 ${dimmed}`}>
              {formatClock(layer.start)} to {formatClock(layer.end)}
            </span>
            {note ? <span className={`font-medium ${noteTone(layer)}`}>{note}</span> : null}
          </p>
          <p className={`flex items-center gap-2 text-base leading-[22px] font-medium text-ink ${dimmed}`}>
            <Icon size={16} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{name}</span>
          </p>
          <EditSource layer={layer} className={dimmed} />
        </div>
        <Checkbox label={`Pick ${name} to download`} checked={ticked} disabled={!ready} onChange={onTick} />
        <button
          type="button"
          className={ICON_BUTTON}
          aria-label={`Download ${name}`}
          title={`Download ${name}`}
          disabled={!ready}
          onClick={onDownload}
        >
          <Download size={16} aria-hidden="true" />
        </button>
      </div>

      {/* The seller's reason, and whether anything was charged. */}
      {failure ? <p className={`mt-1.5 text-ink-2 ${SMALL_PRINT}`}>{failure}</p> : null}

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className={`${PICTURE_TILE} transition-opacity hover:opacity-80 ${dimmed}`}
          aria-label={`Go to ${name}`}
          title={`Go to ${name}`}
          onClick={onGoTo}
        >
          <EditPicture layer={layer} frame={frame} />
        </button>
        <button
          type="button"
          className={`${TILE} flex flex-col items-center justify-center gap-1.5 border border-white/5 bg-white/[0.03] text-xs leading-4 text-white/50 transition-colors hover:bg-white/10 hover:text-ink`}
          aria-label={`History of ${name}`}
          data-versions-of={layer.id}
          onClick={onVersions}
        >
          <Maximize2 size={14} aria-hidden="true" />
          History
        </button>
      </div>
    </li>
  )
}

/**
 * One edit's versions, shown in place of the list. An edit is rendered once
 * and kept as it came, so there is always exactly one: nothing is made up to
 * fill the list.
 */
function EditVersions({ edit, frame, onBack }: { edit: NumberedEdit; frame: string | null; onBack: () => void }) {
  const { layer } = edit
  const Icon = KIND_LOOK[layer.kind].icon
  const backRef = useRef<HTMLButtonElement>(null)
  // The sample project's edits came with it; nobody made them at a time of day.
  const cameWithSample = isDemoEdit(layer)
  const real = isLiveEdit(layer)
  const failure = failureText(layer)

  // The tile that opened this view is gone with the list; without this, focus would fall back to the page.
  useEffect(() => {
    backRef.current?.focus({ preventScroll: true })
  }, [])

  return (
    <div className={`${SCROLL_AREA} pr-3.5 pb-4`}>
      <div className="-ml-1.5 flex h-14 items-center gap-1">
        <button
          ref={backRef}
          type="button"
          className={ICON_BUTTON}
          aria-label="Back to applied edits"
          title="Back to applied edits"
          onClick={onBack}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <h3 className="flex min-w-0 items-center gap-2 text-base font-medium text-ink">
          <Icon size={16} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{editName(edit)}</span>
        </h3>
      </div>

      <div className="flex items-center gap-3">
        <span className={PICTURE_TILE}>
          <EditPicture layer={layer} frame={frame} />
        </span>
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-base leading-[22px] font-medium text-ink">
            Version 1
            <span className="rounded-full bg-white/10 px-2 text-xs leading-5 font-medium text-ink-2">Current</span>
          </p>
          <p className="tnum text-[0.8125rem] leading-5 text-white/50">
            {cameWithSample ? (
              'Came with the sample project'
            ) : (
              <>
                Made at <time dateTime={new Date(layer.createdAt).toISOString()}>{TIME_OF_DAY.format(layer.createdAt)}</time>
              </>
            )}
          </p>
        </div>
      </div>

      {real ? (
        <>
          <dl className="mt-4 space-y-1.5">
            <Fact label="Model">{layer.modelName}</Fact>
            <Fact label="Seller">{layer.sellerName}</Fact>
            {/* The upscaler's tiers are how far it enlarges, not a resolution. */}
            <Fact label={layer.kind === 'upscale' ? 'Scale' : 'Quality'}>{layer.resolution}</Fact>
            <Fact label={priceWord(layer)}>{layerPriceLabel(layer)}</Fact>
          </dl>
          {failure ? <p className={`mt-3 text-ink-2 ${SMALL_PRINT}`}>{failure}</p> : null}
          {/* The result's own sound is not played: the original's carries on under it. */}
          {layer.status === 'failed' ? null : (
            <p className={`mt-3 text-white/50 ${SMALL_PRINT}`}>Plays with the original sound</p>
          )}
        </>
      ) : (
        // No model, seller or price: a sample has none, and the names it was drawn with are not facts.
        <div className="mt-4">
          <span className={SAMPLE_PILL}>Sample</span>
          <p className={`mt-2 text-ink-2 ${SMALL_PRINT}`}>
            A placeholder look laid over the video to show what this tool does. Nothing was made or paid for.
          </p>
        </div>
      )}
    </div>
  )
}

/**
 * The inside of the "Applied edits" popover, drawn from the state it is given:
 * a header and a footer that stay put, and between them the edits, newest
 * first, or one edit's versions.
 */
export function AppliedEditsView({
  state,
  titleId,
  onTick,
  onTickAll,
  onDownload,
  onVersions,
  onGoTo,
  onClose,
}: AppliedEditsViewProps) {
  const layers = useStudio((s) => s.layers)
  const thumbnails = useStudio((s) => s.clip?.thumbnails)
  const clipDuration = useStudio((s) => s.clip?.duration ?? 0)

  const edits = numberedNewestFirst(layers)
  const ticked = tickedAmong(layers, state.ticked)
  const picked = pickState(layers, state.ticked)
  const anyReady = layers.some(canDownload)
  const hint = downloadHint(layers)
  // An edit can be removed (by undo, say) while its versions are open; then the list comes back.
  const versions = edits.find((edit) => edit.layer.id === state.versionsOf) ?? null
  const frameOf = (layer: EditLayer) => frameAt(thumbnails, (layer.start + layer.end) / 2, clipDuration)

  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-white/5 pr-3.5 pl-4">
        <Layers size={20} className="shrink-0" aria-hidden="true" />
        <h2 id={titleId} className="min-w-0 flex-1 truncate text-base font-medium text-ink">
          Applied edits
        </h2>
        {/* With one edit's versions open there is no list in sight for this box to tick. */}
        {versions ? null : (
          <Checkbox
            label="Pick all edits to download"
            checked={picked === 'all'}
            mixed={picked === 'some'}
            disabled={!anyReady}
            onChange={onTickAll}
          />
        )}
        <button type="button" className={ICON_BUTTON} aria-label="Close" title="Close" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      {versions ? (
        <EditVersions edit={versions} frame={frameOf(versions.layer)} onBack={() => onVersions(null)} />
      ) : (
        <ul className={SCROLL_AREA}>
          {edits.map((edit) => (
            <EditBlock
              key={edit.layer.id}
              edit={edit}
              frame={frameOf(edit.layer)}
              ticked={ticked.includes(edit.layer.id)}
              onTick={(next) => onTick(edit.layer.id, next)}
              onDownload={() => onDownload([edit.layer])}
              onVersions={() => onVersions(edit.layer.id)}
              onGoTo={() => onGoTo(edit.layer)}
            />
          ))}
        </ul>
      )}

      <div className="shrink-0 p-3">
        {/* Why the button below has nothing to do. */}
        {hint ? <p className={`px-1 pb-3 text-ink-2 ${SMALL_PRINT}`}>{hint}</p> : null}
        <button
          type="button"
          className="flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-paper text-sm font-medium text-[#1a1a1a] transition-colors hover:bg-ink disabled:opacity-40"
          disabled={!anyReady}
          onClick={() => onDownload(chosenForDownload(layers, state.ticked))}
        >
          <Download size={18} aria-hidden="true" />
          {downloadLabel(layers, state.ticked)}
        </button>
      </div>
    </>
  )
}

interface AppliedEditsProps {
  titleId: string
  /** Close the popover, putting focus back on the button that opened it. */
  onClose: () => void
}

/** The popover's contents with their own short-lived state: what is ticked and which view is open. */
export function AppliedEdits({ titleId, onClose }: AppliedEditsProps) {
  const [state, setState] = useState<AppliedEditsState>({ ticked: [], versionsOf: null })
  // Set when leaving an edit's versions, so focus can go back to the tile that opened them.
  const [returnTo, setReturnTo] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (returnTo === null) return
    rootRef.current
      ?.querySelector<HTMLElement>(`[data-versions-of="${CSS.escape(returnTo)}"]`)
      ?.focus({ preventScroll: false })
  }, [returnTo])

  return (
    // `contents`: a place to look for the tiles from, without a box of its own in the popover's column.
    <div ref={rootRef} className="contents">
      <AppliedEditsView
        state={state}
        titleId={titleId}
        onTick={(id, ticked) =>
          setState((s) => ({ ...s, ticked: ticked ? [...s.ticked, id] : s.ticked.filter((other) => other !== id) }))
        }
        onTickAll={(ticked) => {
          const layers = useStudio.getState().layers
          setState((s) => ({ ...s, ticked: ticked ? layers.filter(canDownload).map((layer) => layer.id) : [] }))
        }}
        onDownload={(layers) => downloadEdits(useStudio.getState().clip?.name ?? '', layers)}
        onVersions={(id) => {
          setReturnTo(id === null ? state.versionsOf : null)
          setState((s) => ({ ...s, versionsOf: id }))
        }}
        onGoTo={(layer) => {
          const studio = useStudio.getState()
          studio.selectLayer(layer.id)
          studio.setPlayhead(layer.start)
          onClose()
        }}
        onClose={onClose}
      />
    </div>
  )
}
