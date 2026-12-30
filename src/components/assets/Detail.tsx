import { Check, ChevronLeft, ChevronRight, Clapperboard, Copy, Download, Film, ImageIcon, Sparkles, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { formatBytes, formatDimensions, formatExactPrice, formatLength, originLabel, type Asset } from '../../library/index.ts'
import { Button, IconButton } from '../../ui/Button.tsx'
import { formatAdded } from './tiles.ts'
import { useAssetUrl } from '../../library/useAssetUrl.ts'
import { useCopied } from '../../ui/useCopied.ts'
import { Badge } from '../../ui/Badge.tsx'

interface DetailProps {
  asset: Asset
  /** The file this one was made from, when it is still in the library. */
  source: Asset | null
  /** A line under the actions: why the file could not be opened elsewhere. */
  problem: string | null
  hasPrevious: boolean
  hasNext: boolean
  onClose: () => void
  onStep: (step: 1 | -1) => void
  onRename: (name: string) => void
  onDownload: () => void
  onDelete: () => void
  onOpenSource: (id: string) => void
  onOpenInEditor: () => void
  onAnimate: () => void
  onUseInImagePage: () => void
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-4 border-b border-line-soft py-2 last:border-b-0">
      <dt className="shrink-0 text-ink-3">{label}</dt>
      <dd className="tnum min-w-0 truncate text-right font-medium text-ink">{children}</dd>
    </div>
  )
}

/** The file's name, as a field: Enter or leaving it stores the change, Escape puts the old name back. */
function NameField({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState(name)
  const [was, setWas] = useState(name)
  // The stored name changed under the field (a rename landed, or another file was opened).
  if (was !== name) {
    setWas(name)
    setDraft(name)
  }
  const commit = () => {
    const cleaned = draft.replace(/\s+/g, ' ').trim()
    if (cleaned && cleaned !== name) onRename(cleaned)
    else setDraft(name)
  }
  return (
    <input
      aria-label="Name"
      value={draft}
      maxLength={120}
      spellCheck={false}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          event.stopPropagation()
          setDraft(name)
        }
      }}
      className="-mx-2 h-9 w-[calc(100%+1rem)] rounded-strip border border-transparent bg-transparent px-2 font-display text-lg text-ellipsis leading-6 font-semibold text-ink transition-colors hover:bg-white/5 focus:border-white/20 focus:bg-white/5 focus:outline-none"
    />
  )
}

function Prompt({ prompt }: { prompt: string }) {
  const [copied, copy] = useCopied()
  return (
    <section aria-label="Prompt" className="rounded-ctl bg-white/5 p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs leading-4 font-medium text-ink-3">Prompt</h3>
        <button
          type="button"
          className="inline-flex h-6 items-center gap-1.5 rounded-strip px-1.5 text-xs font-medium text-ink-2 transition-colors hover:bg-white/10 hover:text-ink"
          onClick={() => copy(prompt)}
        >
          {copied ? <Check size={13} strokeWidth={2.5} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <p className="mt-1.5 max-h-40 overflow-y-auto text-sm leading-5 break-words whitespace-pre-wrap text-ink select-text scroll-thin">
        {prompt}
      </p>
    </section>
  )
}

/** One file, large: the picture or video itself with its controls, and beside it everything known about it. */
export function Detail({
  asset,
  source,
  problem,
  hasPrevious,
  hasNext,
  onClose,
  onStep,
  onRename,
  onDownload,
  onDelete,
  onOpenSource,
  onOpenInEditor,
  onAnimate,
  onUseInImagePage,
}: DetailProps) {
  const url = useAssetUrl(asset.id)
  const close = useRef<HTMLButtonElement>(null)
  const isVideo = asset.kind === 'video'
  const made = asset.origin !== 'uploaded'
  const dimensions = formatDimensions(asset.width, asset.height)
  const price = formatExactPrice(asset.priceUsdc)
  const Placeholder = isVideo ? Film : ImageIcon

  // Focus moves into the view when it opens, so Escape and Tab start from here.
  useEffect(() => {
    close.current?.focus()
  }, [])

  return (
    <section
      aria-label={`${asset.name}, details`}
      className="absolute inset-0 z-20 grid grid-cols-[minmax(0,1fr)_23.5rem] bg-panel"
      onKeyDown={(event) => {
        const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
        if (event.key === 'Escape') onClose()
        else if (typing || event.target instanceof HTMLVideoElement) return
        else if (event.key === 'ArrowLeft' && hasPrevious) onStep(-1)
        else if (event.key === 'ArrowRight' && hasNext) onStep(1)
      }}
    >
      <div className="relative flex min-h-0 min-w-0 items-center justify-center bg-bench p-8">
        {url ? (
          isVideo ? (
            <video
              key={asset.id}
              src={url}
              poster={asset.poster ?? undefined}
              controls
              playsInline
              className="max-h-full max-w-full rounded-ctl bg-black"
            />
          ) : (
            <img src={url} alt={asset.name} className="max-h-full max-w-full rounded-ctl object-contain" />
          )
        ) : asset.poster ? (
          // The small picture stands in until the file itself is read.
          <img src={asset.poster} alt="" className="max-h-full max-w-full rounded-ctl object-contain opacity-70" />
        ) : (
          <Placeholder size={40} strokeWidth={1.25} className="text-ink-3" aria-hidden="true" />
        )}
        <IconButton
          label="Previous file"
          shape="round"
          tone="filled"
          className="absolute top-1/2 left-4 -translate-y-1/2"
          disabled={!hasPrevious}
          onClick={() => onStep(-1)}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </IconButton>
        <IconButton
          label="Next file"
          shape="round"
          tone="filled"
          className="absolute top-1/2 right-4 -translate-y-1/2"
          disabled={!hasNext}
          onClick={() => onStep(1)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </IconButton>
      </div>

      <aside className="flex min-h-0 flex-col border-l border-line-soft">
        <div className="flex shrink-0 items-center justify-between py-3 pr-3 pl-5">
          <Badge tone="plain" size="md">
            {originLabel(asset.origin)}
          </Badge>
          <button
            ref={close}
            type="button"
            aria-label="Close"
            title="Close"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] text-ink-2 transition-colors hover:bg-raised hover:text-ink"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5">
          <NameField name={asset.name} onRename={onRename} />

          {asset.prompt ? <Prompt prompt={asset.prompt} /> : null}

          <dl className="text-sm leading-5">
            <Row label="Size">{formatBytes(asset.bytes)}</Row>
            {dimensions ? <Row label="Dimensions">{dimensions}</Row> : null}
            {isVideo && asset.duration !== null ? <Row label="Length">{formatLength(asset.duration)}</Row> : null}
            <Row label="Added">{formatAdded(asset.createdAt)}</Row>
            <Row label="Origin">{originLabel(asset.origin)}</Row>
            {made && asset.model ? <Row label="Model">{asset.model}</Row> : null}
            {made && asset.seller ? <Row label="Seller">{asset.seller}</Row> : null}
            {made && price ? <Row label="Price">{price}</Row> : null}
            {made && asset.madeWith ? <Row label="Made with">{asset.madeWith}</Row> : null}
            {made && asset.madeFrom ? (
              <Row label="Made from">
                {source ? (
                  <button
                    type="button"
                    className="max-w-full truncate rounded-strip font-medium text-seed underline decoration-seed/40 underline-offset-3 hover:text-seed-bright"
                    onClick={() => onOpenSource(source.id)}
                  >
                    {source.name}
                  </button>
                ) : (
                  <span className="font-normal text-ink-3">No longer in your files</span>
                )}
              </Row>
            ) : null}
          </dl>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t border-line-soft p-4">
          {isVideo ? (
            <Button variant="primary" className="w-full" onClick={onOpenInEditor}>
              <Clapperboard size={15} aria-hidden="true" />
              Open in editing room
            </Button>
          ) : (
            <>
              <Button variant="primary" className="w-full" onClick={onAnimate}>
                <Film size={15} aria-hidden="true" />
                Animate
              </Button>
              <Button variant="secondary" className="w-full" onClick={onUseInImagePage}>
                <Sparkles size={15} aria-hidden="true" />
                Use in Image page
              </Button>
            </>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={onDownload}>
              <Download size={15} aria-hidden="true" />
              Download
            </Button>
            <Button variant="danger" onClick={onDelete}>
              <Trash2 size={15} aria-hidden="true" />
              Delete
            </Button>
          </div>
          {problem ? (
            <p role="alert" className="text-xs leading-4 text-danger">
              {problem}
            </p>
          ) : null}
        </div>
      </aside>
    </section>
  )
}
