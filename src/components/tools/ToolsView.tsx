import { useId } from 'react'
import { layerStatusText, useLive } from '../../live'
import { getTool } from '../../studio/catalog'
import { formatClock } from '../../studio/format'
import { KIND_LOOK } from '../../studio/kinds'
import { useStudio } from '../../studio/store'
import { isLiveEdit, type EditLayer } from '../../studio/types'
import { Button } from '../../ui/Button'
import { sampleStatus } from './liveEdit'
import { JobElsewhere } from './LiveStatus'
import { SURFACE } from './surfaces'
import { networkNotice } from './toolGate'
import { ToolGrid } from './ToolGrid'
import { VideoCard } from './VideoCard'

/** The column at rest: the video, the tools that can be applied to it, and the edits already made. */
export function ToolsView() {
  const hasClip = useStudio((s) => s.clip !== null)
  const wanted = useStudio((s) => s.wantedTool)
  const opening = useStudio((s) => s.opening !== null)
  const layers = useStudio((s) => s.layers)
  const selectLayer = useStudio((s) => s.selectLayer)
  const reasonId = useId()

  // A video that is still being read in is about to replace the project, so nothing can be started on it.
  const toolsOff = !hasClip || opening

  // Read down the list the way the strips read along the timeline.
  const ordered = [...layers].sort((a, b) => a.start - b.start || a.createdAt - b.createdAt)

  return (
    <>
      <VideoCard />

      {/* A job that waits on an answer and has no strip here: without this, nothing could answer it and no new edit could start. */}
      <JobElsewhere />

      {/* 16px under the top card, where the column's other gaps are 12. */}
      <section className="mt-1">
        <h2 className="sr-only">Tools</h2>
        {/* On screen the dimmed tiles say this themselves; a screen reader needs the words. */}
        {toolsOff ? (
          // A tool pressed too early says so on screen too, and that it is not forgotten.
          <p id={reasonId} role={wanted ? 'status' : undefined} className={wanted && !opening ? 'mb-2 px-1 text-xs leading-4 text-ink-2' : 'sr-only'}>
            {opening ? 'The video is still opening.' : wanted ? `Open a video first. ${getTool(wanted).label} opens when it is in.` : 'Open a video first.'}
          </p>
        ) : null}
        <NetworkLine />
        <ToolGrid disabled={toolsOff} disabledReasonId={reasonId} />
      </section>

      {ordered.length > 0 ? (
        <section className={`rounded-card p-3 ${SURFACE}`}>
          <h2 className="pb-1.5 font-medium">Edits on this video</h2>
          {/* Rows reach 8px past the text on each side, so the words line up with the title and the hover has room. */}
          <ul className="-mx-2">
            {ordered.map((layer) => (
              <li key={layer.id}>
                <EditRow layer={layer} onSelect={() => selectLayer(layer.id)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

/**
 * Said once above the tools while the network is loading or out of reach, so
 * the tiles do not each have to say it.
 */
function NetworkLine() {
  const mode = useLive((s) => s.mode)
  const blocker = useLive((s) => s.blocker)
  const blockerText = useLive((s) => s.blockerText)
  const status = useLive((s) => s.network.status)
  const error = useLive((s) => s.network.error)
  const notice = networkNotice({ mode, blocker, blockerText, network: { status, error } })
  if (!notice) return null
  return (
    <div
      role={notice.tone === 'problem' ? 'alert' : 'status'}
      className="mb-2 flex items-center gap-2 rounded-ctl bg-white/5 py-2 pr-2 pl-3 text-xs"
    >
      <p className={`min-w-0 flex-1 text-balance ${notice.tone === 'problem' ? 'text-danger' : 'text-ink-2'}`}>{notice.text}</p>
      {notice.retry ? (
        <Button size="sm" className="shrink-0" disabled={status === 'checking'} onClick={() => void useLive.getState().refreshNetwork()}>
          Check again
        </Button>
      ) : null}
    </div>
  )
}

function EditRow({ layer, onSelect }: { layer: EditLayer; onSelect: () => void }) {
  const Icon = KIND_LOOK[layer.kind].icon
  const statusTone = layer.status === 'failed' ? 'text-danger' : layer.enabled ? 'text-ink-2' : 'text-ink-3'
  // A real edit names its phase. A sample was never made, so it says that and not "Ready".
  const status = isLiveEdit(layer) || layer.status !== 'ready' ? layerStatusText(layer) : sampleStatus(layer)
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex h-10 w-full items-center gap-2.5 rounded-[10px] px-2 text-left transition-colors hover:bg-white/5"
    >
      <Icon size={16} className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate leading-[1.125rem] font-medium">{getTool(layer.kind).label}</span>
        <span className="tnum block text-xs leading-4 text-ink-3">
          {formatClock(layer.start)} to {formatClock(layer.end)}
        </span>
      </span>
      <span className={`tnum shrink-0 text-xs ${statusTone}`}>{status}</span>
    </button>
  )
}
