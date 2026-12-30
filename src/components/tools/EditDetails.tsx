import { Eye, EyeOff, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { layerPriceLabel, layerStatusText } from '../../live'
import { getTool } from '../../studio/catalog'
import { useStudio } from '../../studio/store'
import { isLiveEdit } from '../../studio/types'
import { Button, IconButton } from '../../ui/Button'
import { CARD_ACTION, EditCard } from './EditCard'
import { frameAt } from './frames'
import { HeaderGroup, ModelRow, NoteRow, StatusChip } from './HeaderGroup'
import { bytesLabel, presetName, priceTerm, removeCopy } from './liveEdit'
import { Confirm, LiveStatus } from './LiveStatus'
import { StaticCell } from './OptionCell'
import { ReferenceList } from './ReferenceZone'

/**
 * Everything about one edit already on the timeline, and what can be done
 * with it. A real edit shows its seller, its exact price and where it stands;
 * a sample edit says that it is one, and shows no seller and no price.
 */
export function EditDetails({ layerId }: { layerId: string }) {
  const layer = useStudio((s) => s.layers.find((l) => l.id === layerId))
  const thumbnails = useStudio((s) => s.clip?.thumbnails)
  const clipDuration = useStudio((s) => s.clip?.duration ?? 0)
  const selectLayer = useStudio((s) => s.selectLayer)
  const setPlayhead = useStudio((s) => s.setPlayhead)
  const toggleLayer = useStudio((s) => s.toggleLayer)
  const removeLayer = useStudio((s) => s.removeLayer)
  const [confirming, setConfirming] = useState(false)

  // The panel only shows this view for a layer that exists; this covers the render in between.
  if (!layer) return null

  const tool = getTool(layer.kind)
  const frame = frameAt(thumbnails, (layer.start + layer.end) / 2, clipDuration)
  const hasPrompt = layer.prompt.length > 0
  const real = isLiveEdit(layer)

  // Short facts, two to a row.
  const facts: { term: string; value: string }[] = []
  if (real) facts.push({ term: 'Seller', value: layer.sellerName })
  // The upscaler's tiers are how far it enlarges, not a resolution. A seller that lists no resolution has none to show.
  if (layer.resolution !== '') facts.push({ term: layer.kind === 'upscale' ? 'Scale' : 'Quality', value: layer.resolution })
  for (const setting of layer.settings) facts.push({ term: setting.label, value: setting.value })
  if (layer.preset) facts.push({ term: 'Preset', value: presetName(tool, layer.preset) })
  // Only a sample can have a painted area: a real edit sends the whole frame.
  if (!real && (layer.kind === 'prompt' || layer.mask.length > 0)) {
    facts.push({ term: 'Area', value: layer.mask.length > 0 ? 'Painted area' : 'Whole frame' })
  }
  if (real && layer.live.phase === 'delivered' && !layer.live.missing && layer.live.bytes > 0) {
    facts.push({ term: 'File', value: `MP4, ${bytesLabel(layer.live.bytes)}` })
  }
  // The money comes last and takes the whole row when it would sit alone.
  if (real) facts.push({ term: priceTerm(layer.live.phase, layer.live.failure), value: layerPriceLabel(layer) })

  return (
    <div className="flex flex-col gap-4">
      <HeaderGroup
        kind={layer.kind}
        title={tool.label}
        line={tool.description}
        frame={frame}
        back={{ text: 'Back', label: 'Back to tools', onPress: () => selectLayer(null) }}
        status={
          real ? (
            <StatusChip tone={layer.live.phase === 'failed' ? 'danger' : 'ink'} live>
              {layerStatusText(layer)}
            </StatusChip>
          ) : (
            <StatusChip>Sample edit</StatusChip>
          )
        }
      >
        {real ? (
          <ModelRow name={layer.modelName} />
        ) : (
          <NoteRow>A sample edit: a placeholder look that no model made and nobody paid for</NoteRow>
        )}
      </HeaderGroup>

      {real ? <LiveStatus layer={layer} /> : null}

      <EditCard
        kind={layer.kind}
        title={tool.label}
        range={{ start: layer.start, end: layer.end }}
        actions={
          <>
            {/* One name, pressed or not, so a screen reader hears a state and not a label that flips. */}
            <IconButton
              label="Hide edit"
              size="sm"
              aria-pressed={!layer.enabled}
              className={CARD_ACTION}
              onClick={() => toggleLayer(layer.id)}
            >
              {layer.enabled ? <Eye size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
            </IconButton>
            <IconButton label="Remove edit" size="sm" className={CARD_ACTION} onClick={() => setConfirming(true)}>
              <Trash2 size={16} aria-hidden />
            </IconButton>
          </>
        }
      />

      {facts.length > 0 ? (
        <dl className="grid grid-cols-2 gap-2">
          {facts.map((fact, index) => (
            <StaticCell key={fact.term} term={fact.term} wide={index === facts.length - 1 && index % 2 === 0} wrap>
              {fact.value}
            </StaticCell>
          ))}
        </dl>
      ) : null}

      {hasPrompt || !layer.preset ? (
        <div className="rounded-ctl bg-white/5 px-3 py-2">
          {/* A real edit keeps the exact words that were sent, preset sentence included. */}
          <p className="text-xs leading-4 font-medium text-ink/50">{real ? 'What the model was told' : 'Prompt'}</p>
          {hasPrompt ? (
            <p className="mt-1 text-sm leading-5 break-words whitespace-pre-wrap">{layer.prompt}</p>
          ) : (
            <p className="mt-1 text-sm leading-5 text-ink-2">No prompt</p>
          )}
        </div>
      ) : null}

      {layer.references.length > 0 ? (
        <ReferenceList images={layer.references} label={tool.referenceLabel ?? 'Reference image'} />
      ) : null}

      <Button onClick={() => setPlayhead(layer.start)}>Go to start</Button>

      {layer.enabled ? null : <p className="px-2 text-xs text-ink-3">Hidden edits are left out of the result.</p>}

      <Confirm
        copy={removeCopy(layer)}
        open={confirming}
        onClose={() => setConfirming(false)}
        onGo={() => removeLayer(layer.id)}
      />
    </div>
  )
}
