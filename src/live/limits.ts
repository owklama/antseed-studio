/**
 * The limits of a real edit, with where each number comes from. Nothing here is
 * a guess dressed up as a fact: a limit nobody publishes is listed under
 * "not published" below and is not enforced.
 *
 * Published, and enforced:
 * - A request can be at most 32.5 MB (Venice's queue API); base64 adds a third,
 *   so the source file must stay under 24 MB. Source: src/network/source.ts
 *   (MAX_SOURCE_BYTES), measured against the proof run.
 * - A prompt can be at most 25,000 characters. Source: Venice's public model
 *   list (GET https://api.venice.ai/api/v1/models?type=video, field
 *   `prompt_character_limit` of `happywan-video-to-video`), read 2026-12-25.
 * - The source's length must be whole seconds and at least one. Source: the
 *   Antseed video protocol (the seller measures the file and bills
 *   floor(length)); src/network/videoRequest.ts.
 * - One edit costs at most 1.00 USDC. Ours: MAX_EDIT_USDC. At or under it a
 *   job that fails at the seller costs nothing.
 * - Lengths a seller lists for a service (`durationsSeconds`) are enforced by
 *   the quote when the seller lists any.
 *
 * Published for the model family, used as a conservative fence:
 * - 2 to 45 seconds, any whole second. Source: Venice's HappyWan model page
 *   (https://docs.venice.ai/models/happywan.md, "Durations: 2–45s, any whole
 *   second"), read 2026-12-25. That line describes the family's generated
 *   clips; the edit model itself lists its length as "Auto" (the result is as
 *   long as the source). A 5-second edit is the only length proven end to end.
 *
 * Not published, so not enforced (the seller or the model may still refuse):
 * - the longest or shortest SOURCE an edit model takes;
 * - a frame-rate, pixel-size or bitrate limit for the source;
 * - whether a source with a sound track is accepted (the strictest seller seen
 *   refuses one, so the studio always sends none).
 * Neither Venice's model list, Venice's queue API reference, nor fal's schema
 * for the same model (alibaba/happy-wan/edit-video) states any of these.
 */
/** Shortest real edit, in whole seconds. From Venice's HappyWan page (family figure, see above). */
export const MIN_LIVE_SECONDS = 2

/** Longest real edit, in whole seconds. From Venice's HappyWan page (family figure, see above). The 1.00 USDC cap usually bites first. */
export const MAX_LIVE_SECONDS = 45

/** Longest prompt, in characters. From Venice's public model list. */
export const MAX_EDIT_PROMPT_CHARACTERS = 25_000

/** The largest reference picture a real edit carries, as the characters of its data URL (about 4.5 MB of picture). The video travels in the same request. */
export const MAX_REFERENCE_CHARACTERS = 6_000_000
