import { useRef, useState, type DragEvent } from 'react'

/** Whether a drag carries files from the device, and not text or something dragged from the page. */
export function carriesFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer.types).includes('Files')
}

interface FileDrop {
  /** True while files are held over the element. */
  dragging: boolean
  /** Spread on the element that takes the drop. */
  handlers: {
    onDragEnter: (event: DragEvent) => void
    onDragOver: (event: DragEvent) => void
    onDragLeave: (event: DragEvent) => void
    onDrop: (event: DragEvent) => void
  }
}

/**
 * Taking files dropped on an element. Only a drag that carries files counts;
 * anything else is left to the browser. While `disabled` nothing is taken, so
 * the browser shows that the drop is refused.
 */
export function useFileDrop(onFiles: (files: File[]) => void, { disabled = false }: { disabled?: boolean } = {}): FileDrop {
  // dragenter and dragleave also fire for every child crossed; counting them tells when the files really left.
  const depth = useRef(0)
  const [dragging, setDragging] = useState(false)
  const taken = (event: DragEvent) => !disabled && carriesFiles(event)

  return {
    dragging,
    handlers: {
      onDragEnter(event) {
        if (!taken(event)) return
        event.preventDefault()
        depth.current += 1
        setDragging(true)
      },
      onDragOver(event) {
        if (!taken(event)) return
        // Without this the browser refuses the drop and opens the file itself.
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      },
      onDragLeave(event) {
        if (!taken(event)) return
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setDragging(false)
      },
      onDrop(event) {
        depth.current = 0
        setDragging(false)
        if (!taken(event)) return
        event.preventDefault()
        const files = Array.from(event.dataTransfer.files)
        if (files.length > 0) onFiles(files)
      },
    },
  }
}
