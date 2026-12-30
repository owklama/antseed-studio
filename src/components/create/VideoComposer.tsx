import { Clock, Gem, Scan, Volume2, VolumeX } from 'lucide-react'
import { useRef, useState } from 'react'
import { VIDEO_MODE_COPY, useCreate, videoView, type VideoDraft } from '../../create'
import { MAX_VIDEO_REFERENCES, type VideoMode } from '../../network/generationOffers'
import type { Asset } from '../../library'
import { OptionCell } from '../tools/OptionCell'
import { PromptCard } from '../tools/PromptCard'
import { bannerClip } from './bannerClip'
import { ClipSlot } from './ClipSlot'
import { ComposerHeader, GenerateBar } from './ComposerParts'
import { FamilyRow } from './FamilyRow'
import { Tip } from '../../ui/Tip'
import { FrameSlot } from './FrameSlot'
import { ShapeIcon } from './ImageComposer'
import { MediaPicker } from './MediaPicker'
import { PickerBeside } from './PickerBeside'
import { ReferenceSlot, type MediaItem, type MediaRole } from './ReferenceSlot'
import { priceCell, useLiveFacts, useViewState } from './useView'
import { useRadioGroup } from '../../ui/useRadioGroup'
import { useScrollEdges, type ScrollEdges } from '../../ui/useScrollEdges'

/** A small outline in a shape's proportions, or four corners for "the model decides". */
function RatioIcon({ ratio }: { ratio: string }) {
  const [width, height] = ratio.split(':').map(Number)
  if (!width || !height) return <span aria-hidden className="inline-block size-4 rounded-[3px] border-[1.5px] border-dashed border-current" />
  return <ShapeIcon width={width} height={height} />
}

/**
 * A mask that fades the end of the column with more scrolled behind it. The fade is as tall as the
 * column's own padding, so a card that is wholly in view is never dimmed by it.
 */
function columnFade({ before, after }: ScrollEdges): string | undefined {
  if (!before && !after) return undefined
  return `linear-gradient(to bottom, transparent, #000 ${before ? '1rem' : '0px'}, #000 calc(100% - ${after ? '1rem' : '0px'}), transparent)`
}

/**
 * The Video page's left column. The row of modes lists what the network's
 * models can do (make a clip, work from references, edit, extend, lip sync or
 * upscale a video), and what the column offers follows the mode and the seller
 * that would be paid: the files the model takes, only the lengths, resolutions
 * and shapes that seller lists, and a sound switch only where there is one.
 */
export function VideoComposer() {
  const state = useViewState()
  const notice = useCreate((s) => s.notice.video)
  const said = useCreate((s) => s.said.video)
  const { plan, button } = videoView(state, useLiveFacts())
  const modes = useRadioGroup({
    label: 'What to make',
    value: plan.mode,
    values: plan.modes.map((mode) => mode.value),
    onChange: (mode) => useCreate.getState().setMode(mode as VideoMode),
  })
  const draft = state.video
  const { pending } = state
  const set = (change: Partial<VideoDraft>) => useCreate.getState().setVideo(change)
  const setFrame = (which: 'firstFrame' | 'lastFrame', file: File | null) => void useCreate.getState().setFrame(which, file, file?.name)
  const current = plan.families.find((family) => family.name === plan.family?.name) ?? null
  const input = plan.input
  // The frame the library is open for, or null while it is closed.
  const rootRef = useRef<HTMLDivElement>(null)
  type Picking = 'firstFrame' | 'lastFrame' | 'sourceVideo' | 'referenceVideo' | 'reference'
  const [picking, setPicking] = useState<Picking | null>(null)
  const copy = VIDEO_MODE_COPY[plan.mode]
  // Which ends of the settings have more scrolled out of sight, for the fades over them.
  const scrollRef = useRef<HTMLDivElement>(null)
  const scrollEdges = useScrollEdges(scrollRef, 'y')

  // Reference pictures belong to the Reference tab: Create has a place for them only on a model that takes them itself.
  async function addReference(source: string | Blob, name?: string) {
    await useCreate.getState().addVideoReference(source, name)
  }

  // Making a clip, the frames and the references share one card. The other modes keep a place of their own for a picture.
  const merged = plan.mode === 'create' || plan.mode === 'reference'
  // Only what the request will carry is shown: on Create a kept reference is not sent, so it waits unseen for the Reference mode.
  const references = plan.references ? draft.references.slice(0, plan.references.max) : []
  // A frame left from Create is set aside on a Reference model that takes none (`planVideo`), so it is not shown there either.
  const framesShown = merged && (plan.mode === 'create' || plan.takesFirstFrame)
  const referenceMax = plan.references?.max ?? MAX_VIDEO_REFERENCES
  const roles: MediaRole[] = [...(merged && plan.takesFirstFrame ? (['firstFrame'] as const) : []), ...(merged && plan.takesLastFrame ? (['lastFrame'] as const) : []), ...(plan.references ? (['reference'] as const) : [])]
  /** Whether a picture could be put to this use now. `from` is the use it would leave. */
  function free(role: MediaRole, from: MediaRole | null): boolean {
    if (!roles.includes(role)) return false
    if (role === 'firstFrame') return !draft.firstFrame
    // A last frame ends what a first frame starts, so the first frame itself cannot become it.
    if (role === 'lastFrame') return !draft.lastFrame && draft.firstFrame !== null && from !== 'firstFrame'
    return references.length < referenceMax
  }
  /** What the next picture added is used as: a frame before a reference that would change the model. */
  function nextRole(): MediaRole | null {
    const order: MediaRole[] = plan.references ? ['firstFrame', 'reference', 'lastFrame'] : ['firstFrame', 'lastFrame', 'reference']
    return order.find((role) => free(role, null)) ?? null
  }
  const after = (role: MediaRole): MediaRole | null => {
    const order: MediaRole[] = ['firstFrame', 'lastFrame', 'reference']
    const at = order.indexOf(role)
    return [order[(at + 1) % 3], order[(at + 2) % 3]].find((to) => free(to, role)) ?? null
  }
  const items: MediaItem[] = [
        ...(framesShown && draft.firstFrame ? [{ role: 'firstFrame' as const, index: 0, frame: draft.firstFrame, next: after('firstFrame') }] : []),
        ...(framesShown && draft.lastFrame ? [{ role: 'lastFrame' as const, index: 0, frame: draft.lastFrame, next: after('lastFrame') }] : []),
        ...references.map((frame, index) => ({ role: 'reference' as const, index, frame, next: after('reference') })),
  ]
  /** Take a picture out of its use, and into another when one is given. */
  function place(item: MediaItem, to: MediaRole | null) {
    let firstFrame = item.role === 'firstFrame' ? null : draft.firstFrame
    let lastFrame = item.role === 'lastFrame' ? null : draft.lastFrame
    let kept = item.role === 'reference' ? draft.references.filter((_, index) => index !== item.index) : draft.references
    if (to === 'firstFrame') firstFrame = item.frame
    if (to === 'lastFrame') lastFrame = item.frame
    if (to === 'reference') kept = [...kept, item.frame]
    // Without a first frame there is nothing for a last frame to end: it becomes the first.
    if (!firstFrame && lastFrame) [firstFrame, lastFrame] = [lastFrame, null]
    set({ firstFrame, lastFrame, references: kept })
  }
  async function addFile(file: File) {
    const role = nextRole()
    if (role === 'reference') await addReference(file, file.name)
    else if (role) await useCreate.getState().setFrame(role, file, file.name)
  }

  async function pick(asset: Asset) {
    const which = picking
    setPicking(null)
    const create = useCreate.getState()
    // The card's library lists videos too. One picked there is not a frame: it guides the clip, on a Reference model
    // that takes a video, and the page says so when none is sold.
    if (asset.kind === 'video' && which !== 'sourceVideo') return void create.useAsReferenceVideo(asset.id)
    // The slot is on the page already, so the mode and the model stay as they are.
    if (which === 'firstFrame') return void create.useAsFirstFrame(asset.id, true)
    if (which === 'sourceVideo' || which === 'referenceVideo') return void create.useAssetAsClip(which, asset.id)
    if (which === 'reference') return void addReference(asset.id)
    if (which === 'lastFrame') return void create.useAsLastFrame(asset.id)
  }

  const PICKER_LABEL: Record<Picking, string> = {
    firstFrame: 'Choose a first frame',
    lastFrame: 'Choose a last frame',
    sourceVideo: `Choose the ${copy.video.toLowerCase()}`,
    referenceVideo: 'Choose a reference video',
    reference: 'Add a reference',
  }
  const badge = (slot: { required: boolean }) => (slot.required ? 'Required' : 'Optional')

  const cells = [
    plan.durations.length > 0 && input ? (
      <OptionCell key="length" label="Length" variant="inline" icon={<Clock size={16} className="shrink-0 text-ink-2" aria-hidden />} layout="slider" value={String(input.seconds)} options={plan.durations} onChange={(seconds) => set({ seconds: Number(seconds) })} />
    ) : null,
    plan.resolutions.length > 0 && input ? (
      <OptionCell key="resolution" label={plan.scales ? 'Enlarge' : 'Resolution'} variant="inline" icon={<Gem size={16} className="shrink-0 text-ink-2" aria-hidden />} value={input.resolution} options={plan.resolutions} onChange={(resolution) => set({ resolution })} />
    ) : null,
    plan.aspectRatios.length > 0 && input ? (
      <OptionCell key="shape" label="Shape" variant="inline" icon={<Scan size={16} className="shrink-0 text-ink-2" aria-hidden />} layout="grid" value={input.aspectRatio} options={plan.aspectRatios.map((choice) => ({ ...choice, icon: <RatioIcon ratio={choice.value} /> }))} onChange={(aspectRatio) => set({ aspectRatio })} />
    ) : null,
    plan.soundChoice && input ? (
      <Tip key="sound" label={input.sound ? 'Sound on' : 'Sound off'}>
      <button
        type="button"
        role="switch"
        aria-checked={input.sound}
        aria-label="Sound"
        onClick={() => set({ sound: !input.sound })}
        className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-white/8 ${input.sound ? 'text-seed' : 'text-ink-3'}`}
      >
        {input.sound ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
      </button>
      </Tip>
    ) : null,
  ].filter((cell) => cell !== null)

  return (
    <div ref={rootRef} className="flex min-h-0 flex-1 flex-col">
      <ComposerHeader title={copy.title} line={copy.line} picture="/demo/poster.jpg" clip={bannerClip(current?.name ?? null)}>
          {plan.modes.length > 1 ? (
            <div {...modes.group} className={`grid gap-1 rounded-ctl bg-raised p-1 ${plan.modes.length === 2 || plan.modes.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {plan.modes.map((mode) => {
                const selected = mode.value === plan.mode
                return (
                  <button
                    key={mode.value}
                    type="button"
                    {...modes.radio(mode.value)}
                    className={`h-8 rounded-[8px] px-1 text-xs font-medium whitespace-nowrap transition-colors ${selected ? 'bg-hover text-ink' : 'text-ink-3 hover:text-ink'}`}
                  >
                    {mode.label}
                  </button>
                )
              })}
            </div>
          ) : null}
          <FamilyRow
            current={current}
            families={plan.families}
            adultHidden={plan.adultHidden}
            showAdult={state.showAdult}
            onShowAdult={(on) => useCreate.getState().setShowAdult(on)}
            // A seller is chosen for one model: another model starts again from the cheapest.
            onChoose={(family) => set({ family, seller: null })}
            placeholder={state.catalog.state === 'loading' ? 'Reading the network…' : state.searching ? 'Looking for sellers…' : 'None available'}
          />
      </ComposerHeader>

      {/* The only part that scrolls. The padding gives focus rings room; the negative margin keeps the cards in line. */}
      <div ref={scrollRef} className="scroll-none -mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 py-4" style={{ maskImage: columnFade(scrollEdges) }}>
        {plan.sourceVideo || plan.soundTrack ? (
          <div className={`grid gap-2 ${plan.sourceVideo && plan.soundTrack ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {plan.sourceVideo ? (
              <ClipSlot
                kind="video"
                label={copy.video}
                badge={badge(plan.sourceVideo)}
                line="MP4, H.264"
                held={draft.sourceVideo}
                note="Sent without its sound"
                onBrowse={() => setPicking('sourceVideo')}
                onFile={(file) => void useCreate.getState().setClip('sourceVideo', file, file.name)}
                onClear={() => void useCreate.getState().setClip('sourceVideo', null)}
              />
            ) : null}
            {plan.soundTrack ? (
              <ClipSlot
                kind="sound"
                label="Sound"
                badge={badge(plan.soundTrack)}
                line="MP3 or WAV"
                held={draft.soundTrack}
                onFile={(file) => void useCreate.getState().setSoundTrack(file, file.name)}
                onClear={() => void useCreate.getState().setSoundTrack(null)}
              />
            ) : null}
          </div>
        ) : null}

        {roles.length > 0 || items.length > 0 ? (
          <ReferenceSlot
            items={items}
            roles={roles}
            open={nextRole() !== null}
            required={plan.needsFirstFrame || (plan.references?.required ?? false)}
            onBrowse={() => setPicking(nextRole())}
            onFile={(file) => void addFile(file)}
            onRemove={(item) => place(item, null)}
            onMove={place}
          />
        ) : null}

        {!merged && plan.takesFirstFrame ? (
          <div className={`grid gap-2 ${plan.takesLastFrame || draft.lastFrame ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <FrameSlot
              label={plan.mode === 'lipsync' ? 'Portrait' : 'First frame'}
              hint={plan.needsFirstFrame ? 'Needed by this model' : 'Optional'}
              frame={draft.firstFrame}
              onBrowse={() => setPicking('firstFrame')}
              onFile={(file) => setFrame('firstFrame', file)}
              onClear={() => setFrame('firstFrame', null)}
            />
            {plan.takesLastFrame || draft.lastFrame ? (
              <FrameSlot
                label="Last frame"
                hint={draft.firstFrame ? 'Optional' : 'Needs a first frame'}
                frame={draft.lastFrame}
                disabled={!draft.firstFrame}
                onBrowse={() => setPicking('lastFrame')}
                onFile={(file) => setFrame('lastFrame', file)}
                onClear={() => setFrame('lastFrame', null)}
              />
            ) : null}
          </div>
        ) : null}

        {plan.referenceVideo ? (
          <ClipSlot
            kind="video"
            label="Reference video"
            badge={badge(plan.referenceVideo)}
            line="MP4, H.264. It guides the clip"
            held={draft.referenceVideo}
            note="Sent without its sound"
            onBrowse={() => setPicking('referenceVideo')}
            onFile={(file) => void useCreate.getState().setClip('referenceVideo', file, file.name)}
            onClear={() => void useCreate.getState().setClip('referenceVideo', null)}
          />
        ) : null}

        {plan.takesPrompt ? (
          <PromptCard label={plan.promptOptional ? `${copy.prompt} (optional)` : copy.prompt} value={draft.prompt} onChange={(prompt) => set({ prompt })} placeholder={copy.placeholder} rows={plan.mode === 'create' ? 6 : 4} />
        ) : null}

        {plan.lengthNote ? <p className="px-1 text-xs leading-4 text-ink-3">{plan.lengthNote}</p> : null}

        {cells.length > 0 ? (
          // One bar of settings, as wide as the column: each shows its value and opens its menu above.
          <div role="group" aria-label="Settings" className="flex items-center gap-1 rounded-[20px] bg-[#1c1e21] p-1.5">
            {cells}
          </div>
        ) : null}
      </div>

      {plan.draft ? (
        // The cheapest length and size of this model: for getting the words right before paying for the full clip. Kept under the scrolling settings, beside the price it lowers, so it is never out of sight.
        <button
          type="button"
          onClick={() => set({ seconds: plan.draft!.seconds, resolution: plan.draft!.resolution })}
          title="Sets the length and size to the cheapest this model makes. Nothing is sent until you press Generate."
          className="flex shrink-0 items-baseline justify-between gap-2 rounded-strip px-1 pt-2 text-left text-xs leading-4 text-ink-3 hover:text-ink"
        >
          <span>
            <span className="font-medium text-ink-2 underline decoration-white/30 underline-offset-2">Try it as a draft</span>: {plan.draft.label}
          </span>
          <span className="shrink-0 tabular-nums">{priceCell(plan.draft.usdc)}</span>
        </button>
      ) : null}
      <GenerateBar
        button={button}
        price={priceCell(plan.priceUsdc)}
        seller={plan.offer?.sellerName ?? null}
        sellerChoice={{ options: plan.sellers, value: plan.seller, note: plan.sellerNote, onChange: (seller) => set({ seller }) }}
        caution={plan.caution}
        notice={notice}
        said={said}
        extra={
          pending.unansweredSince !== null ? (
            <button
              type="button"
              onClick={() => useCreate.getState().clearUnanswered()}
              className="self-center rounded-strip px-1 text-xs leading-4 font-medium text-ink underline decoration-white/30 underline-offset-2 hover:decoration-white"
            >
              I accept that risk: clear it
            </button>
          ) : null
        }
        onPress={() => void useCreate.getState().press('video')}
      />
      {picking ? (
        <PickerBeside anchor={rootRef} onClose={() => setPicking(null)}>
            <MediaPicker from="side" label={PICKER_LABEL[picking]} only={picking === 'sourceVideo' || picking === 'referenceVideo' ? 'video' : merged ? undefined : 'image'} onPick={(asset) => void pick(asset)} onClose={() => setPicking(null)} />
        </PickerBeside>
      ) : null}
    </div>
  )
}
