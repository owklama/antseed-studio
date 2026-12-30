/** Which files are ticked, and the one ticked last: a shift-click runs from there. */
export interface Selection {
  ids: readonly string[]
  anchor: string | null
}

export const NO_SELECTION: Selection = { ids: [], anchor: null }

/**
 * A click on a file's box. Plain: that file is ticked or unticked. With
 * shift: every file from the last one clicked to this one takes the state
 * this one is getting, as in a mail list. `order` is the files as shown.
 */
export function clickBox(selection: Selection, order: readonly string[], id: string, shift: boolean): Selection {
  const ticking = !selection.ids.includes(id)
  const from = shift && selection.anchor !== null ? order.indexOf(selection.anchor) : -1
  const to = order.indexOf(id)
  const span = from >= 0 && to >= 0 ? order.slice(Math.min(from, to), Math.max(from, to) + 1) : [id]
  const inSpan = new Set(span)
  const ids = ticking
    ? [...selection.ids, ...span.filter((each) => !selection.ids.includes(each))]
    : selection.ids.filter((each) => !inSpan.has(each))
  return { ids, anchor: id }
}

/** The ticked files that are on show, in the order shown. A file filtered out of sight is not acted on. */
export function shownSelection(selection: Selection, order: readonly string[]): string[] {
  const ticked = new Set(selection.ids)
  return order.filter((id) => ticked.has(id))
}

export function selectAll(order: readonly string[]): Selection {
  return { ids: [...order], anchor: order.at(-1) ?? null }
}

/** Drops files that no longer exist, so a deleted file is never acted on again. */
export function prune(selection: Selection, existing: readonly string[]): Selection {
  const alive = new Set(existing)
  const ids = selection.ids.filter((id) => alive.has(id))
  if (ids.length === selection.ids.length) return selection
  return { ids, anchor: selection.anchor !== null && alive.has(selection.anchor) ? selection.anchor : null }
}

/** The file before or after one in the order shown, or null at either end. */
export function neighbour(order: readonly string[], id: string, step: 1 | -1): string | null {
  const index = order.indexOf(id)
  return index < 0 ? null : (order[index + step] ?? null)
}
