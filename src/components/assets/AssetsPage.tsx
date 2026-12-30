import { useEffect, useRef, useState } from 'react'
import {
  ACCEPT,
  addAssetWithOutcome,
  allowSaveFolder,
  chooseSaveFolder,
  forgetSaveFolder,
  LibraryError,
  removeAssets,
  renameAsset,
  startLibrary,
  useLibrary,
  useSaveFolder,
  type Asset,
  type AssetSort,
} from '../../library/index.ts'
import { DEFAULT_ACTIONS, downloadAssets, type AssetActions } from './actions.ts'
import { AssetsView, type AssetsViewHandlers, type AssetsViewState } from './AssetsView.tsx'
import type { KindChoice, OriginChoice } from './Header.tsx'
import { clickBox, NO_SELECTION, prune, selectAll, type Selection } from './selection.ts'
import { isFinished, patchUpload, sortFile, type UploadItem } from './uploads.ts'
import { useFileDrop } from '../../ui/useFileDrop.ts'
import { useBackCloses } from '../../ui/useBackCloses.ts'

/** How long a finished batch with nothing refused stays in sight. */
const TRAY_LINGER_MS = 4000

const reason = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback)

let uploadCount = 0

/**
 * The Assets page. Files live in this browser on this device: clearing the
 * site's data deletes them, and nothing is uploaded anywhere. Every prop is
 * optional; each has a default in `actions.ts`.
 */
export function AssetsPage(props: Partial<AssetActions> = {}) {
  const actions: AssetActions = {
    onOpenInEditor: props.onOpenInEditor ?? DEFAULT_ACTIONS.onOpenInEditor,
    onAnimate: props.onAnimate ?? DEFAULT_ACTIONS.onAnimate,
    onUseInImagePage: props.onUseInImagePage ?? DEFAULT_ACTIONS.onUseInImagePage,
    inUse: props.inUse ?? DEFAULT_ACTIONS.inUse,
  }
  const library = useLibrary()
  const folder = useSaveFolder()
  const [search, setSearch] = useState('')
  const [origin, setOrigin] = useState<OriginChoice>('all')
  const [kind, setKind] = useState<KindChoice>('all')
  const [sort, setSort] = useState<AssetSort>('newest')
  const [selection, setSelection] = useState<Selection>(NO_SELECTION)
  const [openId, setOpenId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [uploads, setUploads] = useState<readonly UploadItem[]>([])
  const [confirming, setConfirming] = useState<readonly string[] | null>(null)

  const picker = useRef<HTMLInputElement>(null)
  // The browser's Back button closes an open file and stays on the page.
  useBackCloses(openId !== null, () => setOpenId(null))
  /** Files are stored one after another, so each one's room check sees the ones before it. */
  const queue = useRef<Promise<void>>(Promise.resolve())
  const waiting = useRef(0)
  const linger = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Drag events fire for every element crossed; the page is left only when the count returns to zero. */

  useEffect(() => {
    startLibrary()
    return () => {
      if (linger.current) clearTimeout(linger.current)
    }
  }, [])

  function addFiles(files: readonly File[]) {
    if (files.length === 0) return
    if (linger.current) clearTimeout(linger.current)
    const batch = files.map((file) => ({ file, key: `upload_${++uploadCount}` }))
    setUploads((current) => [
      // A finished batch gives way to the new one; refusals not yet read stay.
      ...current.filter((item) => !isFinished(item) || item.state === 'refused'),
      ...batch.map(({ file, key }): UploadItem => ({ key, name: file.name, bytes: file.size, state: 'waiting', message: null })),
    ])
    waiting.current += batch.length
    const patch = (key: string, change: Partial<UploadItem>) => setUploads((current) => patchUpload(current, key, change))

    queue.current = queue.current.then(async () => {
      for (const { file, key } of batch) {
        const sorted = sortFile(file)
        if ('refusal' in sorted) {
          patch(key, { state: 'refused', message: sorted.refusal })
        } else {
          try {
            const { duplicate } = await addAssetWithOutcome(
              { origin: 'uploaded', kind: sorted.kind, blob: file, name: file.name },
              { onStage: (state) => patch(key, { state }) },
            )
            patch(key, { state: duplicate ? 'duplicate' : 'stored' })
          } catch (cause) {
            const message = cause instanceof LibraryError ? cause.message : `The file could not be added (${reason(cause, 'unknown error')}).`
            patch(key, { state: 'refused', message })
          }
        }
        waiting.current -= 1
      }
      if (waiting.current > 0) return
      // Nothing refused: the tray steps aside by itself. A refusal waits to be read and dismissed.
      linger.current = setTimeout(() => {
        setUploads((current) => (current.every((item) => item.state === 'stored' || item.state === 'duplicate') ? [] : current))
      }, TRAY_LINGER_MS)
    })
  }

  async function run(action: (asset: Asset) => void | Promise<string | null | void>, asset: Asset) {
    setError(null)
    try {
      const problem = await action(asset)
      if (typeof problem === 'string') setError(problem)
    } catch (cause) {
      setError(reason(cause, 'That did not work. Try again.'))
    }
  }

  function open(id: string | null) {
    const closing = openId
    setError(null)
    setOpenId(id)
    // Back in the grid, focus returns to the tile that was open.
    if (id === null && closing) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-asset="${CSS.escape(closing)}"] button`)?.focus())
    }
  }

  async function confirmDelete() {
    const ids = confirming ?? []
    setConfirming(null)
    if (ids.length === 0) return
    try {
      await removeAssets(ids)
      setSelection((current) => prune(current, library.assets.filter((asset) => !ids.includes(asset.id)).map((asset) => asset.id)))
      if (openId && ids.includes(openId)) setOpenId(null)
    } catch (cause) {
      setError(`The files could not be deleted (${reason(cause, 'unknown error')}).`)
    }
  }

  const { dragging, handlers: drop } = useFileDrop(addFiles)

  const state: AssetsViewState = {
    status: library.status,
    assets: library.assets,
    notice: library.notice,
    error: error ?? folder.problem,
    durable: library.durable,
    space: library.space,
    folder,
    search,
    origin,
    kind,
    sort,
    selection,
    openId,
    uploads,
    dragging,
    confirming,
  }

  const handlers: AssetsViewHandlers = {
    // A selection belongs to the list it was made in: another list starts with none, so nothing is acted on unseen.
    onSearch: (words) => {
      setSearch(words)
      setSelection(NO_SELECTION)
    },
    onOrigin: (choice) => {
      setOrigin(choice)
      setSelection(NO_SELECTION)
    },
    onKind: (choice) => {
      setKind(choice)
      setSelection(NO_SELECTION)
    },
    onSort: setSort,
    onClearFilters: () => {
      setSearch('')
      setOrigin('all')
      setKind('all')
    },
    onUpload: () => picker.current?.click(),
    onChooseFolder: () => void chooseSaveFolder(),
    onAllowFolder: () => void allowSaveFolder(),
    onForgetFolder: () => void forgetSaveFolder(),
    onOpen: open,
    onTick: (id, shift, order) => setSelection((current) => clickBox(current, order, id, shift)),
    onSelectAll: (order) => setSelection(selectAll(order)),
    onClearSelection: () => setSelection(NO_SELECTION),
    onRename: (id, name) => {
      setError(null)
      renameAsset(id, name).catch((cause: unknown) => setError(reason(cause, 'The name could not be changed.')))
    },
    onDownload: (assets) => {
      downloadAssets(assets).catch((cause: unknown) => setError(reason(cause, 'The files could not be downloaded.')))
    },
    onDelete: (ids) => setConfirming(ids),
    onConfirmDelete: () => void confirmDelete(),
    onCancelDelete: () => setConfirming(null),
    onDismissUploads: () => setUploads((current) => current.filter((item) => !isFinished(item))),
    onDismissError: () => {
      setError(null)
      useSaveFolder.setState({ problem: null })
    },
    onOpenInEditor: (asset) => void run(actions.onOpenInEditor, asset),
    onAnimate: (asset) => void run(actions.onAnimate, asset),
    onUseInImagePage: (asset) => void run(actions.onUseInImagePage, asset),
    inUse: actions.inUse,
  }

  return (
    <AssetsView state={state} handlers={handlers} drop={drop}>
      <input
        ref={picker}
        type="file"
        multiple
        accept={ACCEPT}
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          addFiles(Array.from(event.target.files ?? []))
          // Cleared so choosing the same file again is still a change.
          event.target.value = ''
        }}
      />
    </AssetsView>
  )
}
