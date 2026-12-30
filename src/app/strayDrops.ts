/**
 * A file dropped where nothing takes it. Left alone, the browser opens the
 * file itself: in place of the studio, or in a tab over it. Every place that
 * takes files (`useFileDrop`) has already answered by the time the drag
 * reaches the window, so what arrives here unanswered is refused, and the
 * pointer shows that it would be.
 */
export function refuseStrayDrops(target: Pick<Window, 'addEventListener'> = window): void {
  const refuse = (event: DragEvent) => {
    if (event.defaultPrevented) return
    const carried = event.dataTransfer
    if (!carried || !Array.from(carried.types).includes('Files')) return
    event.preventDefault()
    carried.dropEffect = 'none'
  }
  target.addEventListener('dragover', refuse)
  target.addEventListener('drop', refuse)
}
