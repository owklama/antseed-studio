import type { CSSProperties } from 'react'

/*
  A 1px rim that is brightest near the top and fades toward the bottom, on
  the walkthrough's discs and on drawn keys. A gradient cannot be a border
  colour on a rounded box, so the rim is its own layer: the gradient fills
  the box and a mask keeps only the outermost pixel of it.
*/
export const RIM_MASK: CSSProperties = {
  padding: 1,
  WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
  WebkitMaskComposite: 'xor',
  maskComposite: 'exclude',
}

export const QUIET_RIM = 'linear-gradient(rgb(255 255 255 / 0.23), rgb(255 255 255 / 0.25) 46%, rgb(255 255 255 / 0.12))'

/** The accent at a given strength, over whatever is behind it. */
export const seed = (percent: number) => `color-mix(in srgb, var(--color-seed) ${percent}%, transparent)`

export const CURRENT_RIM = `linear-gradient(${seed(30)}, ${seed(50)} 46%, ${seed(5)})`
