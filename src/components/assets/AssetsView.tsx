import { Upload, X } from 'lucide-react'
import type { DragEventHandler, ReactNode } from 'react'
import { queryAssets, type Asset, type AssetSort, type SaveFolderState, type Space } from '../../library/index.ts'
import { Button } from '../../ui/Button.tsx'
import { Detail } from './Detail.tsx'
import { Header, Sidebar, type KindChoice, type OriginChoice } from './Header.tsx'
import { BulkBar, DeleteConfirm, DropVeil, UploadTray } from './Overlays.tsx'
import { neighbour, shownSelection, type Selection } from './selection.ts'
import { Tile } from './Tile.tsx'
import { groupByDay } from './tiles.ts'
import type { UploadItem } from './uploads.ts'

/** Everything the page shows. The page itself (`AssetsPage`) holds this and answers the handlers. */
export interface AssetsViewState {
  /** 'ready' once the stored files are listed. */
  status: 'idle' | 'loading' | 'ready'
  assets: readonly Asset[]
  /** A standing line about storage: files that will not outlast the tab, a library that could not be read. */
  notice: string | null
  /** Something just asked for did not work. */
  error: string | null
  durable: boolean
  space: Space | null
  /** The folder on disk that gets a copy of every file. */
  folder: SaveFolderState
  search: string
  origin: OriginChoice
  kind: KindChoice
  sort: AssetSort
  selection: Selection
  /** The file open large, or null for the grid alone. */
  openId: string | null
  uploads: readonly UploadItem[]
  /** Files are being dragged over the page. */
  dragging: boolean
  /** Ids waiting on the "delete?" question, or null. */
  confirming: readonly string[] | null
}

export interface AssetsViewHandlers {
  onSearch: (search: string) => void
  onOrigin: (origin: OriginChoice) => void
  onKind: (kind: KindChoice) => void
  onSort: (sort: AssetSort) => void
  onClearFilters: () => void
  onUpload: () => void
  onChooseFolder: () => void
  onAllowFolder: () => void
  onForgetFolder: () => void
  onOpen: (id: string | null) => void
  /** A click on a file's box; `order` is the ids as shown. */
  onTick: (id: string, shift: boolean, order: readonly string[]) => void
  onSelectAll: (order: readonly string[]) => void
  onClearSelection: () => void
  onRename: (id: string, name: string) => void
  onDownload: (assets: readonly Asset[]) => void
  /** Asks first. */
  onDelete: (ids: readonly string[]) => void
  onConfirmDelete: () => void
  onCancelDelete: () => void
  onDismissUploads: () => void
  onDismissError: () => void
  onOpenInEditor: (asset: Asset) => void
  onAnimate: (asset: Asset) => void
  onUseInImagePage: (asset: Asset) => void
  inUse: (id: string) => boolean
}

interface AssetsViewProps {
  state: AssetsViewState
  handlers: AssetsViewHandlers
  /** Put on the page's outer box, so files can be dropped anywhere on it. */
  drop?: {
    onDragEnter: DragEventHandler
    onDragOver: DragEventHandler
    onDragLeave: DragEventHandler
    onDrop: DragEventHandler
  }
  /** The hidden file picker, which the page owns. */
  children?: ReactNode
}

const QUIET_LINE = 'text-sm leading-5 text-ink-3'

/**
 * The Assets page: every file brought in or made, in this browser on this
 * device. A column of sections with their counts, and beside it the files
 * as a tight grid under the day they were added.
 */
/** One of the blank cards in the picture shown when nothing matches. */
const BLANK = 'absolute h-44 w-60 rounded-2xl border border-white/5 bg-[#222427] shadow-[0_10px_30px_rgb(0_0_0/0.35)]'

export function AssetsView({ state, handlers, drop, children }: AssetsViewProps) {
  const { assets, status, selection } = state
  const shown = queryAssets(assets, { origin: state.origin, kind: state.kind, search: state.search }, state.sort)
  const order = shown.map((asset) => asset.id)
  const ticked = shownSelection(selection, order)
  const tickedSet = new Set(ticked)
  const byId = new Map(assets.map((asset) => [asset.id, asset]))
  const open = state.openId ? (byId.get(state.openId) ?? null) : null
  const doomed = (state.confirming ?? []).flatMap((id) => byId.get(id) ?? [])
  const filtered = state.origin !== 'all' || state.kind !== 'all' || state.search.trim() !== ''
  const banner = !open && state.error ? state.error : null
  // By date the files fall under the day they were added; by size the days would be shuffled, so they run as one.
  const groups = state.sort === 'largest' ? [{ day: '', files: shown }] : groupByDay(shown)

  return (
    <div className="grid min-h-0 min-w-0 grid-cols-[17rem_minmax(0,1fr)] gap-2 px-4 pt-4 pb-3" {...drop}>
      <Sidebar
        assets={assets}
        origin={state.origin}
        kind={state.kind}
        space={state.space}
        onOrigin={handlers.onOrigin}
        onKind={handlers.onKind}
        folder={state.folder}
        onChooseFolder={handlers.onChooseFolder}
        onAllowFolder={handlers.onAllowFolder}
        onForgetFolder={handlers.onForgetFolder}
      />
      <main
        id="assets"
        className="relative isolate flex min-h-0 flex-1 flex-col overflow-hidden rounded-card border border-white/10 bg-panel"
      >
        <Header
          total={assets.length}
          shown={shown.length}
          search={state.search}
          sort={state.sort}
          onSearch={handlers.onSearch}
          onSort={handlers.onSort}
          onUpload={handlers.onUpload}
        />

        {state.notice ? (
          <p role="status" className="shrink-0 border-b border-line-soft bg-white/4 px-6 py-2.5 text-xs leading-4 text-ink-2">
            {state.notice}
          </p>
        ) : null}
        {banner ? (
          <p role="alert" className="flex shrink-0 items-center justify-between gap-4 border-b border-line-soft bg-danger/10 py-1.5 pr-3 pl-6 text-xs leading-4 text-danger">
            {banner}
            <button
              type="button"
              aria-label="Dismiss"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-strip hover:bg-danger/15"
              onClick={handlers.onDismissError}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </p>
        ) : null}

        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-24">
          {status !== 'ready' ? (
            <p role="status" className={`flex h-full items-center justify-center ${QUIET_LINE}`}>
              Reading your files
            </p>
          ) : assets.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-5">
              <p className="text-base leading-6 text-ink-2">Pictures and videos you upload, generate or edit are kept here.</p>
              <Button variant="light" size="md" onClick={handlers.onUpload}>
                <Upload size={15} aria-hidden="true" />
                Upload
              </Button>
            </div>
          ) : shown.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-xl leading-7 font-medium text-ink-2">No assets found</p>
              <p className="mt-2 text-sm leading-5 text-ink-3">
                {state.search.trim() ? <>No matches for &ldquo;{state.search.trim()}&rdquo;.</> : 'Nothing in this section yet.'}
                <br />
                Try different words or broaden your filters
              </p>
              {filtered ? (
                <div className="mt-4">
                  <Button variant="secondary" size="sm" onClick={handlers.onClearFilters}>
                    Clear filters
                  </Button>
                </div>
              ) : null}
              {/* Three blank cards fanned out: where the files would be. */}
              <div className="relative mt-8 h-52 w-[26rem]" aria-hidden="true">
                <span className={`${BLANK} top-6 left-2 -rotate-12`} />
                <span className={`${BLANK} top-2 left-20 -rotate-3`} />
                <span className={`${BLANK} top-4 left-40 rotate-3 bg-linear-to-br from-[#2a2c2f] to-[#1f2124]`} />
              </div>
            </div>
          ) : (
            <>
              {groups.map((group) => (
                <section key={group.day} className="mb-6 last:mb-0">
                  {group.day ? <h2 className="mb-3 px-1 text-base leading-6 font-medium text-ink">{group.day}</h2> : null}
                  <ul aria-label={group.day ? `Files from ${group.day}` : 'Files'} className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-1 select-none">
                    {group.files.map((asset) => (
                      <Tile
                        key={asset.id}
                        asset={asset}
                        ticked={tickedSet.has(asset.id)}
                        selecting={ticked.length > 0}
                        onOpen={() => handlers.onOpen(asset.id)}
                        onTick={(shift) => handlers.onTick(asset.id, shift, order)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>

        {ticked.length > 0 && !open ? (
          <BulkBar
            count={ticked.length}
            all={ticked.length === shown.length}
            onSelectAll={() => handlers.onSelectAll(order)}
            onClear={handlers.onClearSelection}
            onDownload={() => handlers.onDownload(shown.filter((asset) => tickedSet.has(asset.id)))}
            onDelete={() => handlers.onDelete(ticked)}
          />
        ) : null}

        {open ? (
          <Detail
            key={open.id}
            asset={open}
            source={open.madeFrom ? (byId.get(open.madeFrom) ?? null) : null}
            problem={state.error}
            hasPrevious={neighbour(order, open.id, -1) !== null}
            hasNext={neighbour(order, open.id, 1) !== null}
            onClose={() => handlers.onOpen(null)}
            onStep={(step) => handlers.onOpen(neighbour(order, open.id, step) ?? open.id)}
            onRename={(name) => handlers.onRename(open.id, name)}
            onDownload={() => handlers.onDownload([open])}
            onDelete={() => handlers.onDelete([open.id])}
            onOpenSource={handlers.onOpen}
            onOpenInEditor={() => handlers.onOpenInEditor(open)}
            onAnimate={() => handlers.onAnimate(open)}
            onUseInImagePage={() => handlers.onUseInImagePage(open)}
          />
        ) : null}

        {state.uploads.length > 0 ? <UploadTray uploads={state.uploads} raised={ticked.length > 0 && !open} onDismiss={handlers.onDismissUploads} /> : null}
        {state.dragging ? <DropVeil /> : null}
        {doomed.length > 0 ? (
          <DeleteConfirm
            assets={doomed}
            inUse={doomed.filter((asset) => handlers.inUse(asset.id))}
            onCancel={handlers.onCancelDelete}
            onConfirm={handlers.onConfirmDelete}
          />
        ) : null}
        {children}
      </main>
    </div>
  )
}
