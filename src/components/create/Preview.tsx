import { ChevronLeft, ChevronRight, Clapperboard, Download, Film, RotateCcw, Trash2, Wand2, X } from 'lucide-react'
import { useEffect } from 'react'
import { useCreate } from '../../create'
import { formatBytes, formatDimensions, formatExactPrice, queryAssets, useLibrary } from '../../library'
import { Button, IconButton } from '../../ui/Button'
import { DeleteConfirm } from '../assets/Overlays'
import { assetActions, useDeleteAsk, useSourceActions } from './itemActions'
import { SourceIcon } from './Tile'
import { useAssetUrl } from '../../library/useAssetUrl'
import { useModalDialog } from '../../ui/useModalDialog'
import { useBackCloses } from '../../ui/useBackCloses'
import { Fact } from '../../ui/Fact'

/**
 * One result, large, with what the library knows about it: the prompt, the
 * model, who was paid and what it cost. A native <dialog>, which traps focus,
 * closes on Escape and makes the page behind it inert.
 */
export function Preview() {
  const id = useCreate((s) => s.previewId)
  const assets = useLibrary((s) => s.assets)
  const asset = id === null ? null : (assets.find((candidate) => candidate.id === id) ?? null)
  const url = useAssetUrl(asset?.id ?? null)
  const close = () => useCreate.getState().openPreview(null)
  const modal = useModalDialog(asset !== null, close)
  useBackCloses(asset !== null, close)
  // The left and right arrows step through the page's results, in the order the page lists them.
  const siblings = asset ? queryAssets(assets, { origin: 'generated', kind: asset.kind }) : []
  const at = asset ? siblings.findIndex((candidate) => candidate.id === asset.id) : -1
  const step = (by: 1 | -1) => {
    const next = at < 0 ? undefined : siblings[at + by]
    if (next) useCreate.getState().openPreview(next.id)
  }
  const actions = asset ? assetActions(asset) : null
  const sourceActions = useSourceActions()
  const source = asset?.madeFrom ? (assets.find((candidate) => candidate.id === asset.madeFrom) ?? null) : null
  const size = asset ? formatDimensions(asset.width, asset.height) : null
  const words = asset ? (asset.prompt ?? asset.name) : ''
  // A Delete pressed on a tile or in here: asked about over whatever is showing, this window included.
  const doomed = useDeleteAsk((s) => s.asking)
  const answer = useDeleteAsk((s) => s.answer)

  // Heard on the window: at the first or last result the arrow button that has the focus switches off, the focus
  // falls to the page, and keys heard only inside the dialog would stop arriving.
  const shown = asset?.id ?? null
  useEffect(() => {
    if (shown === null || doomed) return
    const onKey = (event: KeyboardEvent) => {
      // A video's own controls use the arrows to seek.
      if (event.target instanceof HTMLVideoElement || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const all = queryAssets(useLibrary.getState().assets, { origin: 'generated', kind: asset?.kind })
      const here = all.findIndex((candidate) => candidate.id === shown)
      const next = here < 0 ? undefined : event.key === 'ArrowLeft' ? all[here - 1] : event.key === 'ArrowRight' ? all[here + 1] : undefined
      if (next) useCreate.getState().openPreview(next.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown, doomed, asset?.kind])

  return (
    <>
    <dialog
      {...modal}
      aria-label={asset ? `${asset.kind === 'image' ? 'Picture' : 'Video'}: ${words}` : undefined}
      className="m-auto h-[min(46rem,calc(100vh-3rem))] w-[min(76rem,calc(100vw-3rem))] overflow-hidden rounded-panel border border-line bg-well p-0 text-ink shadow-2xl backdrop:bg-black/75 backdrop:backdrop-blur-sm"
    >
      {asset && actions ? (
        <div className="grid h-full grid-cols-[minmax(0,1fr)_21rem]">
          <div className="relative flex min-h-0 min-w-0 items-center justify-center bg-black p-4">
            {siblings.length > 1 ? (
              <>
                <IconButton label="Previous result" shape="round" tone="filled" className="absolute top-1/2 left-4 z-10 -translate-y-1/2" disabled={at <= 0} onClick={() => step(-1)}>
                  <ChevronLeft size={18} aria-hidden />
                </IconButton>
                <IconButton label="Next result" shape="round" tone="filled" className="absolute top-1/2 right-4 z-10 -translate-y-1/2" disabled={at < 0 || at >= siblings.length - 1} onClick={() => step(1)}>
                  <ChevronRight size={18} aria-hidden />
                </IconButton>
              </>
            ) : null}
            {asset.kind === 'video' && url ? (
              <video src={url} poster={asset.poster ?? undefined} controls loop playsInline autoPlay className="max-h-full max-w-full rounded-strip" />
            ) : (url ?? asset.poster) ? (
              // The small poster stands in until the file itself is read.
              <img src={url ?? asset.poster ?? undefined} alt={words} className="max-h-full max-w-full rounded-strip object-contain" />
            ) : (
              <p className="max-w-sm text-center text-sm text-ink-2">Reading the file…</p>
            )}
          </div>

          <div className="flex min-h-0 flex-col border-l border-white/8">
            <div className="flex items-center justify-between gap-3 pt-3 pr-3 pl-5">
              <h2 className="truncate font-display text-lg font-semibold">{asset.model ?? asset.name}</h2>
              <IconButton label="Close" size="sm" onClick={close}>
                <X size={16} />
              </IconButton>
            </div>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-4">
              {asset.prompt ? (
                <>
                  <p className="text-xs text-ink/50">Prompt</p>
                  <p className="mt-1 text-sm leading-5 whitespace-pre-wrap">{asset.prompt}</p>
                </>
              ) : null}
              <dl className="mt-4">
                {asset.model ? <Fact variant="row" label="Model">{asset.model}</Fact> : null}
                {asset.seller ? <Fact variant="row" label="Seller">{asset.seller}</Fact> : null}
                {asset.priceUsdc !== null ? <Fact variant="row" label="Paid">{formatExactPrice(asset.priceUsdc)}</Fact> : null}
                {size ? (
                  <Fact variant="row" label="Size">
                    {size}
                    {asset.kind === 'video' && asset.duration ? `, ${Math.round(asset.duration)} s` : ''}
                  </Fact>
                ) : null}
                <Fact variant="row" label="File">{formatBytes(asset.bytes)}</Fact>
                {source ? <Fact variant="row" label="Made from">{source.name}</Fact> : null}
                <Fact variant="row" label="Made">{new Date(asset.createdAt).toLocaleString()}</Fact>
              </dl>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-white/8 p-4">
              <button
                type="button"
                onClick={actions.download}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-ctl bg-paper px-4 text-sm font-medium text-on-paper transition-colors hover:bg-ink"
              >
                <Download size={15} aria-hidden />
                Download
              </button>
              {asset.kind === 'image' ? (
                <>
                  <Button variant="secondary" onClick={actions.rework}>
                    <Wand2 size={15} aria-hidden />
                    Edit
                  </Button>
                  <Button variant="secondary" onClick={actions.animate}>
                    <Film size={15} aria-hidden />
                    Animate
                  </Button>
                </>
              ) : (
                <>
                  {sourceActions.map((action) => (
                    <Button key={action.mode} variant="secondary" title={action.hint} onClick={() => actions.toVideo(action.mode)}>
                      <SourceIcon mode={action.mode} size={15} />
                      {action.label}
                    </Button>
                  ))}
                  <Button variant="secondary" onClick={() => void actions.edit()}>
                    <Clapperboard size={15} aria-hidden />
                    Open in editing room
                  </Button>
                </>
              )}
              <Button variant="secondary" onClick={() => void actions.reuse()}>
                <RotateCcw size={15} aria-hidden />
                Reuse
              </Button>
              <Button variant="danger" onClick={actions.remove}>
                <Trash2 size={15} aria-hidden />
                Delete
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
    {doomed ? <DeleteConfirm assets={[doomed]} inUse={[]} onCancel={() => answer(false)} onConfirm={() => answer(true)} /> : null}
    </>
  )
}
