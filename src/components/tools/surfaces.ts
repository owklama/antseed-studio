/*
  How the column's surfaces are built. Class names are written out in full so
  Tailwind can see them.
*/

/** Every card and tile: a 1px edge, and a faint sheen running from lighter at the top to darker at the bottom. */
export const SURFACE = 'border border-line bg-linear-to-b from-card to-card-low'

/** Added to a SURFACE that can be pressed: the whole sheen lifts a step under the pointer. */
export const PRESSABLE = 'transition-colors hover:from-hover hover:to-raised'

/*
  The tiles and the top card have a lit edge: brightest at the top-left corner,
  dim along the middle of each side, lifting again toward the bottom-right. An
  inset shadow would put that light on the row inside the edge and make the
  edge two pixels thick, so the edge itself is painted: a diagonal gradient
  fills the whole box and shows only through the 1px transparent border, with
  the fill laid over the rest. The whites are over the page's black.

  The fill reads Tailwind's own gradient variables, so `from-*` and `to-*`
  (and PRESSABLE's hover versions) still choose its colours.
*/

/** A tile: the standard sheen inside the lit edge. Use in place of SURFACE, not with it. */
export const LIT_SURFACE =
  'border border-transparent from-card to-card-low [background-origin:padding-box,border-box] [background-clip:padding-box,border-box] ' +
  '[background-image:linear-gradient(to_bottom,var(--tw-gradient-from),var(--tw-gradient-to)),linear-gradient(135deg,rgb(255_255_255/0.3)_4%,rgb(255_255_255/0.13)_36%,rgb(255_255_255/0.11)_62%,rgb(255_255_255/0.25)_97%)]'

/**
 * The top card: a darker fill than the tiles, with a soft glow falling from
 * the middle of its top edge, inside the same lit edge.
 */
export const TOP_SURFACE =
  'border border-transparent from-line-soft to-well [background-origin:padding-box,padding-box,border-box] [background-clip:padding-box,padding-box,border-box] ' +
  '[background-image:radial-gradient(ellipse_55%_65%_at_50%_0%,rgb(255_255_255/0.05),transparent),linear-gradient(to_bottom,var(--tw-gradient-from),var(--tw-gradient-to)),linear-gradient(135deg,rgb(255_255_255/0.27)_3%,rgb(255_255_255/0.17)_38%,rgb(255_255_255/0.13)_97%)]'

/** A band of the page's own colour thinning to nothing, over an end of the column with more behind it. */
export const PANEL_FADE =
  'pointer-events-none absolute inset-x-0 h-10 from-bench to-transparent transition-opacity duration-200 motion-reduce:transition-none'
