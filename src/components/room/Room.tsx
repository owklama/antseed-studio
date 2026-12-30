import { useStudio } from '../../studio/store'
import { STAGE_ID } from '../../lib/dom'
import { Timeline } from '../timeline/Timeline'
import { SidePanel } from '../tools/SidePanel'
import { Viewer } from '../viewer/Viewer'

/** The editing room's three regions: tools on the left, the picture in the middle, the timeline along the bottom. */
export function Room() {
  // The walkthrough takes over the whole stage, so the timeline steps aside for it.
  const editing = useStudio((s) => s.stageView === 'edit')
  return (
    // One row, no taller than the room: the tool column scrolls inside itself instead of pushing the page down.
    <div className="grid min-h-0 grid-cols-[18.5rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-5 pt-4 pr-2.5 pb-3 pl-4">
      <SidePanel />
      {/*
        The stage: one large rounded surface holding the picture and the timeline.
        It is its own stacking context, so nothing inside it (the volume slider,
        the playhead) can rise above the tool column's hover cards.
      */}
      <main
        id={STAGE_ID}
        className="relative isolate grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto] overflow-hidden rounded-card border border-white/10 bg-panel"
      >
        <Viewer />
        {editing ? <Timeline /> : null}
      </main>
    </div>
  )
}
