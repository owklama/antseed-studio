import { useLayoutEffect, useRef } from 'react'
import { useStudio } from '../../studio/store'
import { useScrollEdges } from '../../ui/useScrollEdges'
import { Composer } from './Composer'
import { EditDetails } from './EditDetails'
import { PANEL_FADE } from './surfaces'
import { ToolsView } from './ToolsView'

/**
 * The left column: separate cards stacked on the page, scrolling inside the
 * column. It shows one thing at a time: the tools, the composer for the tool
 * that is open, or the details of the edit selected on the timeline.
 */
export function SidePanel() {
  const activeTool = useStudio((s) => s.activeTool)
  const clipDuration = useStudio((s) => s.clip?.duration ?? null)
  // A selection can outlive its layer for a moment; without the layer there is nothing to show.
  const layerId = useStudio((s) =>
    s.selectedLayerId !== null && s.layers.some((l) => l.id === s.selectedLayerId) ? s.selectedLayerId : null,
  )

  const composing = activeTool !== null && clipDuration !== null
  const view = composing ? `tool:${activeTool}` : layerId !== null ? `layer:${layerId}` : 'tools'

  const panelRef = useRef<HTMLElement>(null)
  const actedHere = useRef(false)
  // Which ends of the column have more scrolled out of sight, for the fades over them.
  const more = useScrollEdges(panelRef, 'y')

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    // Each view starts at its top, not wherever the last one was scrolled to.
    panel.scrollTop = 0
    // The control that changed the view is gone with the old view, which drops
    // keyboard focus back to the page. Keep it in the panel, but only when the
    // change began here: a click on the timeline must keep its own focus.
    if (actedHere.current && !panel.contains(document.activeElement)) panel.focus()
  }, [view])

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label={composing ? 'Edit settings' : layerId !== null ? 'Edit details' : 'Tools'}
      // The composer's foot reads this to fade what scrolls under it.
      data-more-below={more.after ? '' : undefined}
      onClickCapture={() => {
        // True only while this click is handled, which is when the store and the view change.
        actedHere.current = true
        window.setTimeout(() => {
          actedHere.current = false
        }, 0)
      }}
      // The column clips what it scrolls, which would also cut off the focus
      // rings of cards that reach its edges. The padding gives the rings room
      // and the matching negative margin keeps the cards where the layout put them.
      className="group/panel scroll-none relative -m-1 flex min-h-0 flex-col gap-3 overflow-y-auto p-1 outline-none"
    >
      {/*
        A sticky box stops at the column's padding, so these sit 4px past it to reach the true edge.
        What is cut off at an end fades into the page, so it reads as "there is
        more" and not as a mistake. Drawn over the column and not as a mask on
        it: a mask would also hide the menus that open out of the column.
      */}
      <div aria-hidden className="pointer-events-none sticky -top-1 z-30 -mt-1 -mb-3 h-1 shrink-0">
        <div className={`${PANEL_FADE} top-0 bg-linear-to-b ${more.before ? 'opacity-100' : 'opacity-0'}`} />
      </div>
      {composing ? (
        <Composer key={activeTool} kind={activeTool} clipDuration={clipDuration} />
      ) : layerId !== null ? (
        <EditDetails key={layerId} layerId={layerId} />
      ) : (
        <ToolsView />
      )}
      {/* The composer's foot stays over the bottom edge and carries this fade itself. */}
      {composing ? null : (
        <div aria-hidden className="pointer-events-none sticky -bottom-1 z-30 -mt-3 -mb-1 h-1 shrink-0">
          <div className={`${PANEL_FADE} bottom-0 bg-linear-to-t ${more.after ? 'opacity-100' : 'opacity-0'}`} />
        </div>
      )}
    </aside>
  )
}
