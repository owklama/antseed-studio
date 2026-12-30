import { useRef } from 'react'
import { AlertCircle, Check, Download, Loader2, Trash2, Upload, X } from 'lucide-react'
import { countLabel, formatBytes } from '../../library/index.ts'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { edgeFade, useScrollEdges } from '../../ui/useScrollEdges.ts'
import { isFinished, uploadShare, uploadSummary, uploadWords, type UploadItem } from './uploads.ts'

interface BulkBarProps {
  count: number
  /** Every file on show is ticked. */
  all: boolean
  onSelectAll: () => void
  onClear: () => void
  onDownload: () => void
  onDelete: () => void
}

/** What to do with the ticked files. Rises from the foot of the page while any are ticked. */
export function BulkBar({ count, all, onSelectAll, onClear, onDownload, onDelete }: BulkBarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Selected files"
      className="absolute bottom-5 left-1/2 z-10 flex h-13 -translate-x-1/2 items-center gap-1.5 rounded-card border border-white/12 bg-raised/95 pr-2 pl-4 shadow-2xl shadow-black/60 backdrop-blur-md"
    >
      <p className="tnum pr-2 text-sm font-medium whitespace-nowrap text-ink" aria-live="polite">
        {count} selected
      </p>
      {all ? null : (
        <Button variant="ghost" size="sm" onClick={onSelectAll}>
          Select all
        </Button>
      )}
      <span aria-hidden="true" className="mx-1 h-5 w-px bg-white/10" />
      <Button variant="light" size="sm" onClick={onDownload}>
        <Download size={14} aria-hidden="true" />
        Download
      </Button>
      <Button variant="danger" size="sm" className="bg-white/8" onClick={onDelete}>
        <Trash2 size={14} aria-hidden="true" />
        Delete
      </Button>
      <button
        type="button"
        aria-label="Clear selection"
        title="Clear selection"
        className="ml-1 inline-flex size-8 items-center justify-center rounded-[10px] text-ink-2 transition-colors hover:bg-white/10 hover:text-ink"
        onClick={onClear}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

function UploadMark({ state }: { state: UploadItem['state'] }) {
  if (state === 'refused') return <AlertCircle size={14} className="text-danger" aria-hidden="true" />
  if (state === 'stored' || state === 'duplicate') return <Check size={14} strokeWidth={2.5} className="text-seed" aria-hidden="true" />
  if (state === 'waiting') return <span aria-hidden="true" className="size-1.5 rounded-full bg-ink-3" />
  return <Loader2 size={14} className="animate-spin text-ink-2" aria-hidden="true" />
}

interface UploadTrayProps {
  uploads: readonly UploadItem[]
  /** The bar for the ticked files is on show at the foot of the page, so the tray sits above it. */
  raised: boolean
  onDismiss: () => void
}

/** The files being added, each with its step, and each refusal with its reason. */
export function UploadTray({ uploads, raised, onDismiss }: UploadTrayProps) {
  const busy = uploads.some((item) => !isFinished(item))
  const listRef = useRef<HTMLUListElement>(null)
  const fade = edgeFade(useScrollEdges(listRef, 'y'), 'y')
  return (
    <section
      aria-label="Uploads"
      className={`absolute right-5 z-10 flex max-h-80 w-88 flex-col overflow-hidden rounded-card border border-white/12 bg-raised/95 shadow-2xl shadow-black/60 backdrop-blur-md transition-[bottom] duration-200 ${raised ? 'bottom-21' : 'bottom-5'}`}
    >
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-white/8 pr-2 pl-4">
        <p role="status" className="tnum text-sm font-medium text-ink">
          {uploadSummary(uploads)}
        </p>
        <button
          type="button"
          aria-label="Dismiss uploads"
          title={busy ? 'Hide when finished' : 'Dismiss'}
          disabled={busy}
          className="inline-flex size-7 items-center justify-center rounded-strip text-ink-2 transition-colors hover:bg-white/10 hover:text-ink disabled:opacity-30"
          onClick={onDismiss}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <ul ref={listRef} className="scroll-thin min-h-0 overflow-y-auto" style={{ maskImage: fade }}>
        {uploads.map((item) => (
          <li key={item.key} className="px-4 py-2.5" data-state={item.state}>
            <div className="flex items-center gap-2.5">
              <span className="flex size-4 shrink-0 items-center justify-center">
                <UploadMark state={item.state} />
              </span>
              <p className="min-w-0 flex-1 truncate text-sm leading-5 text-ink">{item.name}</p>
              <p className="tnum shrink-0 text-xs text-ink-3">{formatBytes(item.bytes)}</p>
            </div>
            <p className={`mt-0.5 pl-6.5 text-xs leading-4 ${item.state === 'refused' ? 'text-danger' : 'text-ink-3'}`}>
              {uploadWords(item)}
            </p>
            {isFinished(item) ? null : (
              <div
                role="progressbar"
                aria-label={`Adding ${item.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(uploadShare(item.state) * 100)}
                className="mt-1.5 ml-6.5 h-0.5 overflow-hidden rounded-full bg-white/10"
              >
                <div
                  className="h-full rounded-full bg-seed transition-[width] duration-300"
                  style={{ width: `${uploadShare(item.state) * 100}%` }}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Shown over the page while files are dragged across it. */
export function DropVeil() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-3 rounded-ctl border-2 border-dashed border-seed/70 bg-bench/85 backdrop-blur-sm"
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-seed text-on-seed">
        <Upload size={20} aria-hidden="true" />
      </span>
      <p className="font-display text-lg font-semibold text-ink">Drop pictures and videos to add them</p>
    </div>
  )
}

interface DeleteConfirmProps {
  /** The files about to be deleted. */
  assets: readonly { name: string }[]
  /** Those among them that something open still uses. */
  inUse: readonly { name: string }[]
  onCancel: () => void
  onConfirm: () => void
}

/** The last question before files are deleted: what goes, that it cannot come back, and what still uses it. */
export function DeleteConfirm({ assets, inUse, onCancel, onConfirm }: DeleteConfirmProps) {
  const one = assets.length === 1 ? assets[0] : null
  const title = one ? 'Delete this file?' : `Delete ${countLabel(assets.length)}?`
  return (
    <Dialog
      open
      onClose={onCancel}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" className="bg-danger/15 hover:bg-danger/25" onClick={onConfirm}>
            <Trash2 size={15} aria-hidden="true" />
            {one ? 'Delete' : `Delete ${countLabel(assets.length)}`}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-5">
        {one ? (
          <>
            <span className="font-medium break-words text-ink">{one.name}</span> will be removed from this browser.
          </>
        ) : (
          <>{countLabel(assets.length)} will be removed from this browser.</>
        )}{' '}
        This cannot be undone: the files are not stored anywhere else.
      </p>
      {inUse.length > 0 ? (
        <p role="alert" className="mt-3 rounded-ctl bg-danger/10 px-3 py-2.5 text-sm leading-5 text-danger">
          {inUse.length === 1 ? (
            <>
              <span className="font-medium break-words">{inUse[0].name}</span> is in use by a project that is open now. That project
              will lose it.
            </>
          ) : (
            <>{inUse.length} of these are in use by a project that is open now. That project will lose them.</>
          )}
        </p>
      ) : null}
    </Dialog>
  )
}
