import { CloudUpload, Film, Image as Picture, Play, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ACCEPT, addAssetWithOutcome, kindOf, LibraryError, startLibrary, useLibrary, type Asset, type AssetOrigin } from '../../library'
import { pickerFiles, type KindChoice } from './pickerFiles'
import { useDismiss } from '../../ui/useDismiss'
import { useRadioGroup } from '../../ui/useRadioGroup'


const TABS: readonly { value: AssetOrigin; label: string; empty: string }[] = [
  { value: 'uploaded', label: 'Uploads', empty: 'Nothing uploaded yet.' },
  { value: 'generated', label: 'Generations', empty: 'Nothing generated yet. Pictures and videos you make land here.' },
  { value: 'edited', label: 'Edits', empty: 'Nothing edited yet. What you make in Studio lands here.' },
]

const KINDS: readonly { value: KindChoice; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'image', label: 'Images' },
  { value: 'video', label: 'Videos' },
]

const PICTURES = 'image/png,image/jpeg,image/webp'
const TAB = 'inline-flex h-9 items-center rounded-full px-4 text-sm font-medium transition-colors'
const CELL = 'group relative aspect-square overflow-hidden rounded-xl bg-white/5 transition-colors'

interface MediaPickerProps {
  /** What picking does, as the panel's name for a screen reader: "Choose a first frame". Not shown. */
  label: string
  /** Lists pictures only, or videos only, for a place that takes nothing else. */
  only?: 'image' | 'video'
  /** Where it was opened from, so it grows out of that place: a button under its left corner, or a panel on its left. */
  from?: 'below' | 'side'
  onPick: (asset: Asset) => void
  onClose: () => void
}

/**
 * The library, opened from a composer to pick a file from. It is the same
 * library the Assets page shows: a file uploaded here is on that page at
 * once, and anything generated or edited is here to pick. Nothing is sent
 * anywhere by picking or uploading.
 */
export function MediaPicker({ label, only, from = 'below', onPick, onClose }: MediaPickerProps) {
  const assets = useLibrary((state) => state.assets)
  const status = useLibrary((state) => state.status)
  const [origin, setOrigin] = useState<AssetOrigin>('uploaded')
  const [kind, setKind] = useState<KindChoice>(only ?? 'all')
  const [adding, setAdding] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const panel = useRef<HTMLElement>(null)
  const kinds = useRadioGroup({ label: 'Kind of file', value: kind, values: KINDS.map((each) => each.value), onChange: setKind })

  useEffect(() => {
    startLibrary()
    // The keyboard goes into the picker while it is open, and back to where it was when it closes.
    const before = document.activeElement
    panel.current?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])
  useDismiss({ open: true, inside: [], onEscape: onClose })

  async function upload(files: readonly File[]) {
    setProblem(null)
    setOrigin('uploaded')
    setAdding((count) => count + files.length)
    for (const file of files) {
      const fileKind = kindOf(file)
      try {
        if (!fileKind || (only && fileKind !== only)) setProblem(`${file.name} is not ${only === 'image' ? 'a PNG, JPEG or WebP picture' : only === 'video' ? 'a video' : 'a picture or a video'}.`)
        else await addAssetWithOutcome({ origin: 'uploaded', kind: fileKind, blob: file, name: file.name })
      } catch (cause) {
        setProblem(cause instanceof LibraryError ? cause.message : `${file.name} could not be added.`)
      }
      setAdding((count) => count - 1)
    }
  }

  const tab = TABS.find((each) => each.value === origin) ?? TABS[0]
  const files = pickerFiles(assets, origin, only ?? kind)
  // The tab has files, only none of the kind the filter asks for: "nothing yet" would be untrue.
  const filteredOut = !only && kind !== 'all' && files.length === 0 && pickerFiles(assets, origin, 'all').length > 0
  const emptyWords = filteredOut ? (kind === 'image' ? 'No pictures here.' : 'No videos here.') : tab.empty

  return (
    <section ref={panel} tabIndex={-1} role="dialog" aria-label={label} className={`outline-none ${from === 'side' ? 'origin-top-left' : 'origin-bottom-left'} animate-pop-in motion-reduce:animate-none flex max-h-[min(44rem,70vh)] flex-col overflow-hidden rounded-[20px] bg-[#1c1e21] shadow-[0_24px_60px_rgb(0_0_0/0.65)]`}>
      <header className="flex shrink-0 items-center gap-1 p-3">
        <div role="tablist" aria-label="Where files came from" className="flex items-center gap-1">
          {TABS.map((each) => (
            <button
              key={each.value}
              type="button"
              role="tab"
              aria-selected={each.value === origin}
              onClick={() => setOrigin(each.value)}
              className={`${TAB} ${each.value === origin ? 'bg-white text-black' : 'text-ink-2 hover:bg-white/8 hover:text-ink'}`}
            >
              {each.label}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Close" title="Close" onClick={onClose} className="ml-auto flex size-9 items-center justify-center rounded-full bg-white/8 text-ink-2 transition-colors hover:bg-white/15 hover:text-ink">
          <X size={16} aria-hidden />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col m-1 mt-0 rounded-2xl bg-[#27292c]">
        {only ? null : (
          <div {...kinds.group} className="flex shrink-0 items-center gap-1 border-b border-white/6 p-3">
            {KINDS.map((each) => (
              <button
                key={each.value}
                type="button"
                {...kinds.radio(each.value)}
                className={`${TAB} ${each.value === kind ? 'bg-white/10 text-ink' : 'text-ink-2 hover:bg-white/6 hover:text-ink'}`}
              >
                {each.label}
              </button>
            ))}
          </div>
        )}
        {problem ? (
          <p role="alert" className="shrink-0 px-4 pt-3 text-xs leading-4 text-danger">
            {problem}
          </p>
        ) : null}

        <ul className="scroll-thin grid min-h-0 flex-1 grid-cols-6 content-start gap-3 overflow-y-auto p-3">
          {/* Uploading belongs with the uploads: what was generated or edited here is only picked from. */}
          {origin === 'uploaded' ? (
            <li>
              <button
                type="button"
                onClick={() => input.current?.click()}
                className={`${CELL} flex w-full flex-col items-center justify-center gap-3 border border-dashed border-white/12 hover:bg-white/8`}
              >
                <span className="flex size-10 items-center justify-center rounded-full bg-white/12">
                  <CloudUpload size={18} aria-hidden />
                </span>
                <span className="text-sm leading-5 font-medium">{adding > 0 ? 'Adding…' : 'Upload media'}</span>
              </button>
              <input
                ref={input}
                type="file"
                multiple
                hidden
                accept={only === 'image' ? PICTURES : only === 'video' ? 'video/*' : ACCEPT}
                onChange={(event) => {
                  void upload(Array.from(event.target.files ?? []))
                  event.target.value = ''
                }}
              />
            </li>
          ) : null}
          {files.map((asset) => (
            <li key={asset.id}>
              <button type="button" aria-label={`Use ${asset.name}`} title={asset.name} onClick={() => onPick(asset)} className={`${CELL} block w-full hover:bg-white/10 hover:ring-2 hover:ring-white/40`}>
                {asset.poster ? (
                  <img src={asset.poster} alt="" loading="lazy" draggable={false} className="size-full object-contain" />
                ) : (
                  <span className="flex size-full items-center justify-center text-ink-3">
                    {asset.kind === 'video' ? <Film size={22} aria-hidden /> : <Picture size={22} aria-hidden />}
                  </span>
                )}
                {asset.kind === 'video' ? <Play size={22} fill="currentColor" strokeWidth={0} aria-hidden className="absolute inset-0 m-auto text-white drop-shadow-[0_2px_6px_rgb(0_0_0/0.7)]" /> : null}
              </button>
            </li>
          ))}
          {status === 'ready' && files.length === 0 ? <li className={`${origin === 'uploaded' ? 'col-span-5' : 'col-span-6 min-h-24'} flex items-center px-2 text-sm leading-5 text-ink-3`}>{emptyWords}</li> : null}
        </ul>
      </div>
    </section>
  )
}
