/**
 * Which models are marked as adult content, by their id or name.
 *
 * A seller's list says nothing about what a model is for, so this is a short
 * list of words that ids on the network have been seen to carry (the first
 * group) and the plain ones anyone would recognise (the second). A model that
 * matches is left out of the model menu unless "Show adult models" is on.
 * Add a pattern here when a new one shows up; nowhere else needs to change.
 */
const ADULT_PATTERNS: readonly RegExp[] = [
  // Seen on the network: lustify-sdxl, lustify-v7, lustify-v8 (and their venice- twins), wai-Illustrious.
  /lustify/i,
  /wai[-_ ]?illustrious/i,
  // Plain markers.
  /nsfw/i,
  /uncensored/i,
  /(^|[^a-z])(adult|porn|hentai|erotic|xxx)([^a-z]|$)/i,
]

export function isAdultModel(idOrName: string): boolean {
  return ADULT_PATTERNS.some((pattern) => pattern.test(idOrName))
}
