import { FileImage, Minus, Plus, X } from 'lucide-react'
import { useState } from 'react'
import type { Asset } from '../../library'
import { imageView, useCreate, type ImageDraft } from '../../create'
import { CHIP, OptionCell } from '../tools/OptionCell'
import { Tip } from '../../ui/Tip'
import { Dock, SellerChip } from './Dock'
import { FamilyRow } from './FamilyRow'
import { MediaPicker } from './MediaPicker'
import { priceCell, useLiveFacts, useViewState } from './useView'

/** A small outline in the shape of the picture: wide, square or tall. */
export function ShapeIcon({ width, height }: { width: number; height: number }) {
  const wide = width >= height
  const w = wide ? 16 : Math.max(8, Math.round((16 * width) / height))
  const h = wide ? Math.max(8, Math.round((16 * height) / width)) : 16
  return <span aria-hidden className="inline-block shrink-0 rounded-[3px] border-[1.5px] border-current" style={{ width: w, height: h }} />
}

/** How many pictures one click asks for: a minus, "2/4", a plus. */
function CountStepper({ count, counts, onChange }: { count: number; counts: readonly { value: string }[]; onChange: (count: number) => void }) {
  const values = counts.map((choice) => Number(choice.value))
  const at = values.indexOf(count)
  const STEP = 'flex size-6 items-center justify-center rounded-md text-ink-2 transition-colors hover:text-ink disabled:opacity-30 disabled:hover:text-ink-2'
  return (
    <Tip label="Batch size">
    <div role="group" aria-label="Pictures" className={`${CHIP} gap-0.5 px-1 hover:bg-white/5`}>
      <button type="button" aria-label="Fewer pictures" disabled={at <= 0} onClick={() => onChange(values[at - 1])} className={STEP}>
        <Minus size={14} aria-hidden />
      </button>
      <span className="tnum min-w-8 text-center" aria-live="polite">
        {count}
        <span className="text-ink-3">/{values[values.length - 1] ?? count}</span>
      </span>
      <button type="button" aria-label="More pictures" disabled={at < 0 || at >= values.length - 1} onClick={() => onChange(values[at + 1])} className={STEP}>
        <Plus size={14} aria-hidden />
      </button>
    </div>
    </Tip>
  )
}

/**
 * The Image page's composer, in the bar that floats over the pictures: the
 * model and the few settings the seller takes. Everything shown comes from
 * the view (`imageView`), which the store reads again when the button is
 * pressed.
 */
export function ImageComposer({ autoFocus = false }: { autoFocus?: boolean }) {
  const state = useViewState()
  const notice = useCreate((s) => s.notice.image)
  const said = useCreate((s) => s.said.image)
  const { plan, button } = imageView(state, useLiveFacts())
  const draft = state.image

  const set = (change: Partial<ImageDraft>) => useCreate.getState().setImage(change)
  const current = plan.families.find((family) => family.name === plan.family?.name) ?? null
  const size = plan.sizes.find((choice) => choice.value === plan.input.size)
  const [picking, setPicking] = useState(false)

  function pick(asset: Asset) {
    setPicking(false)
    if (asset.kind === 'image' && plan.maxReferences > 0) void useCreate.getState().addReference(asset.id)
    // A picture with nothing to copy was chosen to be worked from: it stays here, on a model that takes one.
    else if (asset.kind === 'image' && !asset.prompt && !asset.model) void useCreate.getState().workFromAsset(asset.id)
    else void useCreate.getState().copyFromAsset(asset.id)
  }

  return (
    <div className="relative">
      {picking ? (
        <div className="absolute inset-x-0 bottom-full mb-2">
          <MediaPicker
            label="Start from a file"
            only="image"
            onPick={pick}
            onClose={() => setPicking(false)}
          />
        </div>
      ) : null}
    <Dock
      button={button}
      price={priceCell(plan.priceUsdc)}
      label="Describe the picture"
      placeholder="Describe the picture you want"
      prompt={draft.prompt}
      onPrompt={(prompt) => set({ prompt })}
      autoFocus={autoFocus}
      said={said}
      sellerNote={plan.sellerNote}
      notice={notice}
      onPress={() => void useCreate.getState().press('image')}
      lead={
        draft.references.length > 0 ? (
          <ul aria-label="Reference pictures" className="flex shrink-0 gap-1.5">
            {draft.references.map((reference, index) => (
              <li key={reference.sourceId ?? index} className="group relative size-14 overflow-hidden rounded-[10px] border border-white/10 bg-raised">
                <img src={reference.dataUrl} alt={`Reference: ${reference.name}`} className="size-full object-cover" />
                <Tip label="Remove">
                <button
                  type="button"
                  aria-label={`Remove reference ${reference.name}`}
                  onClick={() => useCreate.getState().removeReference(index)}
                  className="absolute top-0.5 right-0.5 flex size-5 items-center justify-center rounded-full bg-black/60 text-ink backdrop-blur transition-colors hover:bg-black/80"
                >
                  <X size={12} aria-hidden />
                </button>
                </Tip>
              </li>
            ))}
          </ul>
        ) : null
      }
    >
      <Tip label={picking ? null : plan.maxReferences > 0 ? 'Add a reference picture' : 'Your files'}>
      <button type="button" aria-label="Your files" aria-expanded={picking} onClick={() => setPicking((open) => !open)} className={`${CHIP} w-8 justify-center px-0`}>
        <Plus size={18} className="shrink-0" aria-hidden />
      </button>
      </Tip>
      <FamilyRow
        chip
        current={current}
        families={plan.families}
        adultHidden={plan.adultHidden}
        showAdult={state.showAdult}
        onShowAdult={(on) => useCreate.getState().setShowAdult(on)}
        // A seller is chosen for one model: another model starts again from the cheapest.
        onChoose={(family) => set({ family, seller: null })}
        placeholder={state.catalog.state === 'loading' ? 'Reading the network…' : state.searching ? 'Looking for sellers…' : 'None available'}
      />
      {plan.sizes.length > 0 ? (
        <OptionCell
          variant="chip"
          icon={size ? <ShapeIcon width={size.width} height={size.height} /> : undefined}
          label="Shape"
          value={plan.input.size}
          options={plan.sizes.map((choice) => ({
            value: choice.value,
            label: choice.ratio,
            description: `${choice.label}, ${choice.width} × ${choice.height}`,
            icon: <ShapeIcon width={choice.width} height={choice.height} />,
          }))}
          menuNote="Up to 1 megapixel"
          onChange={(next) => set({ size: next })}
        />
      ) : null}
      {plan.formats ? (
        <OptionCell
          variant="chip"
          icon={<FileImage size={15} className="shrink-0" aria-hidden />}
          label="File"
          value={plan.input.format}
          options={plan.formats}
          onChange={(format) => set({ format: format === 'webp' ? 'webp' : 'jpeg' })}
        />
      ) : null}
      <SellerChip options={plan.sellers} value={plan.seller} name={plan.offer?.sellerName ?? null} onChange={(seller) => set({ seller })} />
      <CountStepper count={plan.count} counts={plan.counts} onChange={(count) => set({ count })} />
    </Dock>
    </div>
  )
}
