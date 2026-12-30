import { Check, Film, ImageIcon, Play } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { formatLength, formatPrice, originLabel, type Asset } from '../../library/index.ts'
import { useAssetUrl } from '../../library/useAssetUrl.ts'

interface TileProps {
  asset: Asset
  ticked: boolean
  /** Some file is ticked, so every box stays in sight and a click on a tile ticks it. */
  selecting: boolean
  onOpen: () => void
  onTick: (shift: boolean) => void
}

const CHIP =
  'pointer-events-none inline-flex h-5.5 items-center gap-1 rounded-full bg-black/60 px-2 text-2xs leading-none font-medium text-ink backdrop-blur-sm'

/** Where the file came from, written straight on the picture. */
const LABEL = 'pointer-events-none text-xs leading-4 font-medium text-white/90 [text-shadow:0_1px_4px_rgb(0_0_0/0.8)]'

/** One file in the grid: its picture, where it came from, and a box to tick it. A video plays, muted, while pointed at or focused. */
export function Tile({ asset, ticked, selecting, onOpen, onTick }: TileProps) {
  const [lively, setLively] = useState(false)
  const isVideo = asset.kind === 'video'
  const url = useAssetUrl(asset.id, isVideo && lively)
  const price = formatPrice(asset.priceUsdc)
  const Placeholder = isVideo ? Film : ImageIcon

  function onTileClick(event: MouseEvent) {
    // With files ticked, or with a modifier held, a click on the tile ticks it; otherwise it opens.
    if (selecting || event.shiftKey || event.metaKey || event.ctrlKey) onTick(event.shiftKey)
    else onOpen()
  }

  return (
    <li
      data-asset={asset.id}
      className={`group relative aspect-video min-w-0 overflow-hidden bg-well ${ticked ? 'ring-2 ring-seed ring-inset' : ''}`}
      onPointerEnter={() => setLively(true)}
      onPointerLeave={() => setLively(false)}
      onFocus={() => setLively(true)}
      onBlur={() => setLively(false)}
    >
      <button
        type="button"
        aria-label={`Open ${asset.name}`}
        className="absolute inset-0 size-full focus-visible:outline-offset-[-2px]"
        onClick={onTileClick}
      >
        {asset.poster ? (
          <img src={asset.poster} alt="" draggable={false} loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        ) : (
          <span className="flex size-full items-center justify-center text-ink-3">
            <Placeholder size={28} strokeWidth={1.5} aria-hidden="true" />
          </span>
        )}
        {isVideo && url ? (
          <video
            src={url}
            muted
            loop
            playsInline
            autoPlay
            aria-hidden="true"
            tabIndex={-1}
            className="absolute inset-0 size-full object-cover"
          />
        ) : null}
        {isVideo && !url ? (
          <Play
            size={30}
            fill="currentColor"
            strokeWidth={0}
            aria-hidden="true"
            className="absolute inset-0 m-auto text-white drop-shadow-[0_2px_8px_rgb(0_0_0/0.6)]"
          />
        ) : null}
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 flex h-16 items-end bg-linear-to-t from-black/75 to-transparent pr-2.5 pb-2 pl-3.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
        >
          <span className="truncate pr-14 text-xs leading-4 font-medium text-ink">{asset.name}</span>
        </span>
      </button>

      <span className={`${LABEL} absolute top-3 left-3.5`}>{originLabel(asset.origin)}</span>

      <span className="pointer-events-none absolute right-2 bottom-2 flex items-center gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        {price ? <span className={`${CHIP} tnum`}>{price}</span> : null}
        {isVideo ? (
          <span className={`${CHIP} tnum`}>
            <Play size={9} fill="currentColor" strokeWidth={0} aria-hidden="true" />
            {asset.duration !== null ? formatLength(asset.duration) : 'Video'}
          </span>
        ) : null}
      </span>

      <span
        className={`absolute top-2 right-2 inline-flex size-5.5 transition-opacity ${
          ticked || selecting ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'
        }`}
      >
        <input
          type="checkbox"
          aria-label={`Select ${asset.name}`}
          checked={ticked}
          // The click carries the shift key; the change event does not.
          onChange={() => {}}
          onClick={(event) => onTick(event.shiftKey)}
          className="peer size-5.5 cursor-pointer appearance-none rounded-[7px] border border-white/40 bg-black/50 backdrop-blur-sm transition-colors checked:border-seed checked:bg-seed"
        />
        <Check
          size={14}
          strokeWidth={3}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 m-auto hidden text-on-seed peer-checked:block"
        />
      </span>
    </li>
  )
}
