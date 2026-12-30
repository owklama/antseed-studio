import type { CreateKind } from './notes'

/** Prompts offered on an empty page. Pressing one fills the prompt box; nothing is sent. */
export const EXAMPLE_PROMPTS: Record<CreateKind, readonly string[]> = {
  image: [
    'A leafcutter ant carrying a glowing green seed across wet moss, macro photograph, shallow depth of field',
    'Product shot of a matte black espresso machine on a concrete counter, soft window light',
    'An isometric cutaway of an ant colony drawn as a subway map, flat colours, fine labels',
    'Portrait of a lighthouse keeper in a yellow raincoat at dusk, 35mm film, light grain',
  ],
  video: [
    'A slow dolly in on a single ant climbing a blade of grass at sunrise, dew drops catching the light',
    'Aerial shot gliding over a forest canopy as morning fog lifts, cinematic, steady',
    'A paper boat drifts down a rain-soaked city gutter at night, neon reflections, handheld',
    'Close-up of ink blooming in clear water, black background, slow motion',
  ],
}
