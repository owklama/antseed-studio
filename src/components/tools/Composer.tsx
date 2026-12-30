import { Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useUi } from '../../app/ui'
import { LIVE_TOOLS, NO_OFFERS, needsReference, useLive, type LiveQuote } from '../../live'
import { getTool } from '../../studio/catalog'
import { MAX_EDIT_REFERENCES, useStudio } from '../../studio/store'
import type { EditKind } from '../../studio/types'
import { IconButton } from '../../ui/Button'
import { BuyFoot } from './BuyFoot'
import {
  buyLabel,
  directionToSend,
  editRequest,
  missingDirection,
  modelOptions,
  pickOffer,
  pickResolution,
  pressPrimary,
  pricedRates,
  priceToShow,
  primaryButton,
  type RelightMode,
} from './composerLogic'
import { CARD_ACTION, EditCard } from './EditCard'
import { frameAt } from './frames'
import { useSharpFrame } from './useSharpFrame'
import { HeaderGroup, ModelRow, NoteRow } from './HeaderGroup'
import { DEFAULT_LIGHT } from './lightDirection'
import { OptionCell, StaticCell } from './OptionCell'
import { PresetTiles } from './PresetTiles'
import { PromptCard } from './PromptCard'
import { ReferenceZone } from './ReferenceZone'
import { RelightBody } from './RelightBody'
import { useLiveQuote } from './useLiveQuote'
import { useReferences } from './useReferences'
import { reasonOf } from '../../lib/errors'

interface ComposerProps {
  kind: EditKind
  clipDuration: number
}

/**
 * Where an edit is described, priced and bought: the tool and the seller's
 * model, the seconds, what the tool needs to be told, and one button at the
 * foot. Nothing is sent or paid until that button is pressed, and it carries
 * the exact price. Its form state is local: the panel keys this component by
 * tool, so a different tool starts clean.
 */
export function Composer({ kind, clipDuration }: ComposerProps) {
  const tool = getTool(kind)
  // A tool the network can run. The others can be looked at, but no seller takes them yet.
  const wired = LIVE_TOOLS[kind] !== undefined

  const range = useStudio((s) => s.range)
  const thumbnails = useStudio((s) => s.clip?.thumbnails)
  const clipUrl = useStudio((s) => s.clip?.url ?? null)
  const sourceHeight = useStudio((s) => s.clip?.height ?? null)
  const wholeSeconds = useStudio((s) => s.wholeSeconds)
  const setRange = useStudio((s) => s.setRange)
  const closeTool = useStudio((s) => s.closeTool)

  const offers = useLive((s) => s.offers[kind]) ?? NO_OFFERS
  const live = useLive((s) => s.mode === 'live')
  const blocker = useLive((s) => s.blocker)
  const sellers = useLive((s) => s.network.status)
  const toolReason = useLive((s) => s.tools[kind].reason)

  const [prompt, setPrompt] = useState('')
  const [promptOn, setPromptOn] = useState(false)
  const [presetId, setPresetId] = useState<string | null>(null)
  // Null follows the cheapest offer; '' follows the offer's cheapest resolution.
  const [offerId, setOfferId] = useState<string | null>(null)
  const [resolution, setResolution] = useState('')
  const [relightMode, setRelightMode] = useState<RelightMode>('presets')
  const [light, setLight] = useState(DEFAULT_LIGHT)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  // The state above only changes on the next render; this stops a second press that lands before it.
  const startingRef = useRef(false)
  // The light tool takes its light from one picture; the others can be given several.
  // A real swap is sent one photo, which is all a seller's model takes.
  const onePicture = kind === 'relight' || (wired && needsReference(kind))
  const references = useReferences(onePicture ? 1 : MAX_EDIT_REFERENCES)

  const offer = pickOffer(offers, offerId)
  const quality = pickResolution(offer, resolution)
  const quote = useLiveQuote(kind, range, quality, offer ? offer.id : null)
  const rates = offer ? pricedRates(offer) : []
  const price = priceToShow(quote)

  const hasPresets = tool.presets.length > 0
  // For the hints, and behind the header if its clip is missing: the footage being edited.
  const moment = range ? (range.start + range.end) / 2 : clipDuration / 2
  const frame = useSharpFrame(clipUrl, moment, frameAt(thumbnails, moment, clipDuration))

  const direction = directionToSend({
    tool,
    prompt,
    promptOn,
    presetId,
    references: references.images,
    relightMode,
    light,
  })
  // The words a seller's model would get. Shown where they are not the person's own typing.

  const button = primaryButton({
    buyLabel: buyLabel(tool),
    wired,
    toolReason,
    blocker,
    quote,
    missingDirection: missingDirection({ kind, promptMode: tool.prompt, hasPresets, relightMode, direction, neededReference: wired && needsReference(kind) ? (tool.referenceLabel ?? 'reference picture') : null }),
    starting,
  })

  /** Throw the draft away: let go of the seconds and go back to the tools. */
  function discard() {
    setRange(null)
    closeTool()
  }

  async function generate(agreed: LiveQuote) {
    if (startingRef.current || !range) return
    startingRef.current = true
    setStarting(true)
    try {
      const result = await useLive.getState().startEdit(editRequest(kind, range, direction, agreed), agreed.total)
      // On success the store puts the edit on the timeline and closes the composer.
      if (!result.ok) setSubmitError(result.text)
    } catch (cause) {
      const reason = reasonOf(cause)
      setSubmitError(`The edit could not be started: ${reason}. Look at the timeline before trying again, in case it did start.`)
    } finally {
      startingRef.current = false
      setStarting(false)
    }
  }

  function onPrimary() {
    setSubmitError(null)
    pressPrimary(button, quote, {
      requestConnect: () => useUi.getState().requestConnect(),
      switchToBase: () => void useLive.getState().switchToBase(),
      openFunding: (shortBy) => useUi.getState().openFunding(shortBy),
      generate: (agreed) => void generate(agreed),
    })
  }

  const referenceLabel = tool.referenceLabel ?? 'Reference image'
  // For tools no seller runs yet, and for the one real tool that is sent a picture: the other sellers' models take none.
  const referenceZone =
    (!wired || needsReference(kind)) && tool.reference !== 'none' ? (
      <ReferenceZone
        kind={kind}
        title={`Add ${referenceLabel.toLowerCase()}`}
        line={onePicture ? 'One image, sent to the seller with the video' : tool.reference === 'optional' ? `Up to ${MAX_EDIT_REFERENCES} images, optional` : `Up to ${MAX_EDIT_REFERENCES} images`}
        references={references}
      />
    ) : null
  const promptCard =
    tool.prompt === 'required' ? (
      <PromptCard label="What should change?" value={prompt} onChange={setPrompt} placeholder={tool.promptHint} />
    ) : tool.prompt === 'optional' ? (
      <PromptCard
        label="Prompt"
        value={prompt}
        onChange={setPrompt}
        placeholder={tool.promptHint}
        toggle={{ on: promptOn, onChange: setPromptOn }}
      />
    ) : null

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col gap-4">
        <HeaderGroup
          kind={kind}
          title={tool.label}
          line={tool.description}
          frame={frame}
          back={{ text: 'Change', label: 'Change tool', onPress: closeTool }}
        >
          {offer ? (
            <ModelRow
              name={offer.modelName}
              seller={offer.sellerName}
              choice={{
                options: modelOptions(offers, quality),
                selectedId: offer.id,
                onSelect: (id) => {
                  setOfferId(id)
                  setSubmitError(null)
                },
              }}
            />
          ) : wired ? (
            <NoteRow>
              {/* The seller list is read without a wallet, so this says where that read stands. */}
              {sellers === 'ready'
                ? 'No seller is offering this right now'
                : sellers === 'error'
                  ? 'The seller list could not be read'
                  : blocker === 'no-wallet'
                    ? 'Looking for sellers…'
                    : 'No seller is listed yet'}
            </NoteRow>
          ) : (
            <NoteRow>Not connected to the network yet</NoteRow>
          )}
          {tool.note ? <NoteRow>{tool.note}</NoteRow> : null}
        </HeaderGroup>

        <EditCard
          kind={kind}
          title={tool.label}
          range={range}
          editable={{ clipDuration, whole: wholeSeconds, onChange: setRange }}
          actions={
            <IconButton label="Discard edit" size="sm" className={CARD_ACTION} onClick={discard}>
              <Trash2 size={16} aria-hidden />
            </IconButton>
          }
        />

        {kind === 'relight' ? (
          <RelightBody
            mode={relightMode}
            onMode={setRelightMode}
            presets={tool.presets}
            presetId={presetId}
            onPreset={setPresetId}
            light={light}
            onLight={setLight}
            prompt={prompt}
            onPrompt={setPrompt}
            promptHint={tool.promptHint}
            frame={frame}
          />
        ) : (
          <>
            {hasPresets ? (
              <PresetTiles
                kind={kind}
                legend={kind === 'camera' ? 'Camera move' : 'Camera angle'}
                presets={tool.presets}
                presetId={presetId}
                onChange={setPresetId}
                frame={frame}
              />
            ) : null}
            {referenceZone}
            {promptCard}
          </>
        )}

        {wired && kind === 'extend' ? (
          <p className="px-1 text-xs leading-4 text-ink-2">
            The new footage is saved to Assets. On the timeline it sits on the seconds it continues, since a video here cannot grow longer yet.
          </p>
        ) : null}
        {wired && kind === 'swap-person' && offer?.offer.sourceAs === 'reference' ? (
          <p className="px-1 text-xs leading-4 text-ink-2">This model makes a new clip guided by your video and the photo. It may not keep the shot exactly.</p>
        ) : null}
      </div>

      <BuyFoot button={button} error={submitError} busy={starting} onPress={onPrimary}>
        {offer ? (
          <div className={`grid gap-2 ${rates.length > 0 ? 'grid-cols-[auto_minmax(0,1fr)]' : ''}`}>
            {rates.length > 0 ? (
              <OptionCell
                label="Quality"
                value={quality}
                options={rates.map((rate) => ({ value: rate.resolution, label: rate.resolution }))}
                menuNote={sourceHeight ? `Source ${sourceHeight}p` : undefined}
                above
                onChange={(next) => {
                  setResolution(next)
                  setSubmitError(null)
                }}
              />
            ) : null}
            {/* Beside the choice that sets it, and in view before the studio is live. */}
            <dl className="grid">
              <StaticCell term={live ? 'Price' : 'Would cost'} live wrap>
                {price ?? (
                  <>
                    <span aria-hidden>–</span>
                    <span className="sr-only">No price yet</span>
                  </>
                )}
              </StaticCell>
            </dl>
          </div>
        ) : null}
      </BuyFoot>
    </div>
  )
}
