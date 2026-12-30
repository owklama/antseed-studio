/*
  The pure parts of the reference pictures: which of the files someone chose
  or dropped are taken, and what to say about the ones that are not.
*/

/** The part of a File this needs, so it can be tested without one. */
export interface PickedFile {
  type: string
}

export interface SortedPick {
  /** Indexes into the files given, in order, of the ones to read in. */
  accept: number[]
  /** How many were left out for not being images. */
  notImages: number
  /** How many images were left out because the edit was full. */
  overLimit: number
}

/**
 * Sort what was chosen or dropped: images are taken in order until the edit
 * has `max` pictures, counting the `have` it already holds.
 */
export function sortPicked(files: readonly PickedFile[], have: number, max: number): SortedPick {
  const room = Math.max(0, max - have)
  const accept: number[] = []
  let notImages = 0
  let overLimit = 0
  files.forEach((file, index) => {
    if (!file.type.startsWith('image/')) notImages += 1
    else if (accept.length < room) accept.push(index)
    else overLimit += 1
  })
  return { accept, notImages, overLimit }
}

/** What to tell the person about the files that were left out. Null when all were taken. */
export function pickProblem(sorted: SortedPick, max: number): string | null {
  const lines: string[] = []
  if (sorted.notImages === 1) lines.push('That file is not an image. Choose a JPG, PNG or WebP.')
  else if (sorted.notImages > 1) {
    lines.push(`${sorted.notImages} files are not images and were left out. Choose JPG, PNG or WebP.`)
  }
  if (sorted.overLimit > 0) {
    const left = sorted.overLimit === 1 ? '1 image was left out' : `${sorted.overLimit} images were left out`
    lines.push(max === 1 ? `This takes one image, so ${left}.` : `An edit takes up to ${max} images, so ${left}.`)
  }
  return lines.length > 0 ? lines.join(' ') : null
}
