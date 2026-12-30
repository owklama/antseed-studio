import { useRef, useState } from 'react'
import type { ReferenceImage } from '../../studio/types'
import { pickProblem, sortPicked } from './references'

export interface References {
  images: ReferenceImage[]
  /** What went wrong with the last files given, and what to do. Null when nothing did. */
  error: string | null
  /** Take files that were chosen or dropped: read the images in, up to the limit. */
  add: (files: readonly File[]) => void
  remove: (index: number) => void
  max: number
}

/**
 * The pictures given to an edit while it is composed: at most `max`, read in
 * as data URLs so they can be shown back and kept with the edit.
 */
export function useReferences(max: number): References {
  const [images, setImages] = useState<ReferenceImage[]>([])
  const [error, setError] = useState<string | null>(null)
  // Counts reads of a single-picture zone, so a slow read that was overtaken is dropped.
  const latest = useRef(0)

  function add(files: readonly File[]) {
    if (files.length === 0) return
    // A zone that takes one picture swaps it for the new one: nobody should have to remove before replacing.
    const replacing = max === 1
    const sorted = sortPicked(files, replacing ? 0 : images.length, max)
    setError(pickProblem(sorted, max))
    latest.current += 1
    const read = latest.current
    for (const index of sorted.accept) {
      const file = files[index]
      const reader = new FileReader()
      reader.addEventListener('load', () => {
        if (typeof reader.result !== 'string') return
        const image = { name: file.name, url: reader.result }
        if (replacing) {
          if (read === latest.current) setImages([image])
          return
        }
        // Checked again as each one arrives: two drops in quick succession must not overfill.
        setImages((current) => (current.length < max ? [...current, image] : current))
      })
      reader.addEventListener('error', () => {
        setError('Your browser could not read this image. Choose another file.')
      })
      reader.readAsDataURL(file)
    }
  }

  function remove(index: number) {
    latest.current += 1
    setImages((current) => current.filter((_, at) => at !== index))
    setError(null)
  }

  return { images, error, add, remove, max }
}
