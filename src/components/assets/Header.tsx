import { Box, Film, Folder, FolderOpen, FolderSync, HardDrive, ImageIcon, Info, Scissors, Search, Sparkles, Upload, X, type LucideIcon } from 'lucide-react'
import { useId } from 'react'
import { formatBytes, usedShare, type Asset, type AssetKind, type AssetOrigin, type AssetSort, type SaveFolderState, type Space } from '../../library/index.ts'
import { Button } from '../../ui/Button.tsx'
import { Segments } from '../tools/Segments.tsx'
import { useRadioGroup } from '../../ui/useRadioGroup.ts'

export type OriginChoice = AssetOrigin | 'all'
export type KindChoice = AssetKind | 'all'

const ORIGINS: readonly { value: OriginChoice; label: string; icon: LucideIcon }[] = [
  { value: 'all', label: 'All assets', icon: Box },
  { value: 'generated', label: 'Generated', icon: Sparkles },
  { value: 'edited', label: 'Edited', icon: Scissors },
  { value: 'uploaded', label: 'Uploaded', icon: Upload },
]

const KINDS: readonly { value: AssetKind; label: string; icon: LucideIcon }[] = [
  { value: 'image', label: 'Images', icon: ImageIcon },
  { value: 'video', label: 'Videos', icon: Film },
]

const SORTS: readonly { value: AssetSort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'largest', label: 'Largest' },
]

const TIP =
  'invisible absolute z-20 rounded-xl border border-white/10 bg-[#1c1e21] px-3 py-2.5 text-left text-xs leading-4 font-normal text-ink-2 opacity-0 shadow-[0_12px_30px_rgb(0_0_0/0.6)] transition-opacity duration-150'

interface StorageMeterProps {
  space: Space | null
}

/** A quiet line on how much room the files take in the browser. */
export function StorageMeter({ space }: StorageMeterProps) {
  return (
    <div className="flex min-w-0 flex-col gap-2 text-xs leading-4 text-ink-3">
      {space ? (
        <>
          <span className="flex items-baseline justify-between gap-2">
            <span className="whitespace-nowrap">Browser storage</span>
            <span className="tnum whitespace-nowrap text-ink-2">
              {formatBytes(space.used)} of {formatBytes(space.quota)}
            </span>
          </span>
          <span
            role="meter"
            aria-label="Room used in this browser"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(usedShare(space) * 100)}
            className="h-1 w-full overflow-hidden rounded-full bg-white/10"
          >
            <span
              className={`block h-full rounded-full ${usedShare(space) > 0.9 ? 'bg-danger' : 'bg-ink-2'}`}
              style={{ width: `${Math.max(2, usedShare(space) * 100)}%` }}
            />
          </span>
        </>
      ) : (
        <span>Stored in this browser</span>
      )}
    </div>
  )
}

const ROW = 'flex h-11 w-full items-center gap-3 rounded-xl pr-2.5 pl-2 text-left text-[0.9375rem] leading-5 font-medium transition-colors'

function Row({ icon: Icon, label, count, chosen }: { icon: LucideIcon; label: string; count: number; chosen: boolean }) {
  return (
    <>
      <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${chosen ? 'bg-white/14 text-ink' : 'bg-white/8 text-ink-2'}`}>
        <Icon size={15} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="tnum rounded-md bg-white/6 px-1.5 py-0.5 text-2xs leading-4 font-medium text-ink-3">{count}</span>
    </>
  )
}

export interface SaveFolderProps {
  folder: SaveFolderState
  /** Files in the library: with none there is nothing to lose yet. */
  total: number
  onChooseFolder: () => void
  /** The browser wants leave to write to the folder again. */
  onAllowFolder: () => void
  onForgetFolder: () => void
}

const MARK = 'flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]'

/**
 * The folder on disk that gets a copy of every file. With none chosen it
 * says the files are only in this browser and offers to choose one, the
 * reasons waiting in a bubble over the button; with one chosen it names it,
 * and pressing the name changes it. Not shown in a browser that cannot
 * write to a folder.
 */
export function SaveFolder({ folder, total, onChooseFolder, onAllowFolder, onForgetFolder }: SaveFolderProps) {
  const tipId = useId()
  if (!folder.supported) return null
  const chosen = folder.name !== null
  const paused = chosen && folder.access === 'ask'
  const Icon = !chosen ? HardDrive : paused ? FolderOpen : folder.busy ? FolderSync : Folder
  const title = chosen ? folder.name : total > 0 ? 'Only in this browser' : 'Save a copy to disk'
  const line = paused ? 'Saving is paused' : chosen ? (folder.busy ? 'Copying files' : 'Every file is copied here') : total > 0 ? 'No copy on your disk yet' : 'No folder chosen'
  const words = (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate text-sm leading-5 font-medium text-ink">{title}</span>
      <span className="truncate text-xs leading-4 text-ink-3">{line}</span>
    </span>
  )
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        {chosen ? (
          <button
            type="button"
            className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1 text-left transition-colors hover:bg-white/6"
            title={`Files are saved to ${folder.name}. Press to change the folder`}
            onClick={onChooseFolder}
          >
            <span className={MARK}>
              <Icon size={17} aria-hidden="true" />
            </span>
            {words}
          </button>
        ) : (
          <div role={total > 0 ? 'status' : undefined} className="flex min-w-0 flex-1 items-center gap-3">
            <span className={MARK}>
              <Icon size={17} aria-hidden="true" />
            </span>
            {words}
          </div>
        )}
        {chosen ? (
          <button
            type="button"
            aria-label="Stop saving to this folder"
            title="Stop saving to this folder"
            className="ml-1 flex size-7 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-white/8 hover:text-ink"
            onClick={onForgetFolder}
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {!chosen || paused ? (
        <div className="group/save relative">
          <button
            type="button"
            aria-describedby={tipId}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-paper text-sm leading-5 font-medium text-on-paper transition-colors hover:bg-ink"
            onClick={paused ? onAllowFolder : onChooseFolder}
          >
            <FolderOpen size={15} aria-hidden="true" />
            {paused ? 'Allow saving' : 'Save to a folder'}
          </button>
          <p id={tipId} role="tooltip" className={`${TIP} inset-x-0 bottom-full mb-2 group-focus-within/save:visible group-focus-within/save:opacity-100 group-hover/save:visible group-hover/save:opacity-100`}>
            {paused ? (
              <>
                The browser wants your leave again before it writes to {folder.name}. Until you give it, new files are kept only in this browser, and clearing the site&rsquo;s data would delete
                them.
              </>
            ) : (
              <>
                Your files are kept only in this browser on this device. Clearing the site&rsquo;s data, or the browser making room, deletes them for good. Choose a folder and every file, the
                ones here now and each new one, is also copied to your disk.
              </>
            )}
          </p>
        </div>
      ) : null}
    </div>
  )
}

interface SidebarProps extends StorageMeterProps, Omit<SaveFolderProps, 'total'> {
  assets: readonly Asset[]
  origin: OriginChoice
  kind: KindChoice
  onOrigin: (origin: OriginChoice) => void
  onKind: (kind: KindChoice) => void
}

/** The column beside the files: where they came from and what kind they are, each with its count, and the room they take. */
export function Sidebar({ assets, origin, kind, onOrigin, onKind, folder, onChooseFolder, onAllowFolder, onForgetFolder, ...meter }: SidebarProps) {
  const origins = useRadioGroup({ label: 'Where files came from', value: origin, values: ORIGINS.map((option) => option.value), onChange: onOrigin })
  const rowClass = (chosen: boolean) => `${ROW} ${chosen ? 'bg-white/6 text-ink' : 'text-ink-2 hover:bg-white/4 hover:text-ink'}`
  return (
    <aside aria-label="Sections" className="flex min-h-0 flex-col gap-1 overflow-y-auto rounded-card border border-white/10 bg-panel p-2.5">
      <div {...origins.group} className="flex flex-col gap-1">
        {ORIGINS.map((option) => {
          const chosen = option.value === origin
          return (
            <button key={option.value} type="button" {...origins.radio(option.value)} className={rowClass(chosen)}>
              <Row icon={option.icon} label={option.label} chosen={chosen} count={option.value === 'all' ? assets.length : assets.filter((asset) => asset.origin === option.value).length} />
            </button>
          )
        })}
      </div>
      <p className="px-2 pt-5 pb-1.5 text-xs leading-4 text-ink-3">Type</p>
      {/* Pressing the chosen kind again shows every kind. */}
      <div role="group" aria-label="Kind of file" className="flex flex-col gap-1">
        {KINDS.map((option) => {
          const chosen = option.value === kind
          return (
            <button key={option.value} type="button" aria-pressed={chosen} className={rowClass(chosen)} onClick={() => onKind(chosen ? 'all' : option.value)}>
              <Row icon={option.icon} label={option.label} chosen={chosen} count={assets.filter((asset) => asset.kind === option.value).length} />
            </button>
          )
        })}
      </div>
      <div className="mt-auto pt-6">
        {/* One card for where the files are: the folder on disk, then the room they take in the browser. */}
        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-linear-to-b from-white/[0.07] to-white/[0.02] p-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]">
          <SaveFolder folder={folder} total={assets.length} onChooseFolder={onChooseFolder} onAllowFolder={onAllowFolder} onForgetFolder={onForgetFolder} />
          {folder.supported ? <span aria-hidden="true" className="h-px bg-white/8" /> : null}
          <StorageMeter {...meter} />
        </div>
      </div>
    </aside>
  )
}

interface HeaderProps {
  /** Files in the library, and how many of them the filters leave on show. */
  total: number
  shown: number
  search: string
  sort: AssetSort
  onSearch: (search: string) => void
  onSort: (sort: AssetSort) => void
  onUpload: () => void
}

/** The row above the files: what this is and how much of it, then search, order and Upload. */
export function Header({ search, sort, onSearch, onSort, onUpload }: HeaderProps) {
  const whereId = useId()
  return (
    <header className="flex shrink-0 items-center gap-3 px-6 pt-5 pb-4">
      <h1 className="font-display text-2xl leading-8 font-semibold text-ink">Assets</h1>
      {/* Where the files are kept, behind a mark beside the title: it matters once, not on every visit. */}
      <div className="group/where relative mr-auto -ml-2.5">
        <button
          type="button"
          aria-label="Where your files are kept"
          aria-describedby={whereId}
          className="flex size-7 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-white/8 hover:text-ink"
        >
          <Info size={16} aria-hidden="true" />
        </button>
        <p id={whereId} role="tooltip" className={`${TIP} top-full left-0 mt-2 w-72 group-focus-within/where:visible group-focus-within/where:opacity-100 group-hover/where:visible group-hover/where:opacity-100`}>
          Files live in this browser on this device. Clearing the site's data deletes them. Nothing is uploaded anywhere.
        </p>
      </div>
      <label className="relative block w-64 shrink-0">
        <span className="sr-only">Search files by name or prompt</span>
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-2" />
        <input
          type="search"
          value={search}
          placeholder="Search name or prompt"
          onChange={(event) => onSearch(event.target.value)}
          className="h-10 w-full rounded-xl border border-white/10 bg-transparent pr-8 pl-9 text-sm leading-5 text-ink placeholder:text-ink-3 hover:border-white/20 focus:border-white/30 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {search ? (
          <button
            type="button"
            aria-label="Clear search"
            className="absolute top-1/2 right-2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink"
            onClick={() => onSearch('')}
          >
            <X size={12} aria-hidden="true" />
          </button>
        ) : null}
      </label>
      <Segments label="Order" value={sort} options={SORTS} onChange={onSort} className="shrink-0" bubbles />
      <Button variant="light" size="md" onClick={onUpload}>
        <Upload size={15} aria-hidden="true" />
        Upload
      </Button>
    </header>
  )
}
