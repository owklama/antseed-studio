/**
 * Everything that differs between the video protocols a seller can speak, in
 * one table. Antseed adds no format of its own: a `venice-video` seller takes
 * Venice's queue API and a `fal-video` seller fal's, on fixed paths with the
 * model in the body. A new protocol is one more entry here; nothing else in
 * the app branches on a protocol's name.
 */
export type VideoProtocol = 'venice-video' | 'fal-video'

export interface VideoProtocolTraits {
  createPath: string
  retrievePath: string
  /** The field that carries the job id, in the create answer and in the retrieve body. */
  idField: 'queue_id' | 'request_id'
  /** Job ids the buyer accepts for this protocol (the SDK ignores any other, so the job would never be tracked). */
  idShape: RegExp
  /** `duration` as an edit from the editor sends it. */
  editDuration(seconds: number): string | number
  /** `duration` as the Video page sends it. */
  createDuration(seconds: number): string
  /** The field for reference pictures when the seller names none, or null when each model names its own. */
  defaultReferenceImageField: string | null
  /** The names a reference video may travel under, as the buyer prices them. The first is used when the seller lists no fields. */
  referenceVideoFields: readonly string[]
  /** The field that turns sound on or off, for a seller that lists no fields. */
  defaultAudioField: 'audio' | 'generate_audio'
}

export const VIDEO_PROTOCOL_TRAITS: Record<VideoProtocol, VideoProtocolTraits> = {
  'venice-video': {
    createPath: '/api/v1/video/queue',
    retrievePath: '/api/v1/video/retrieve',
    idField: 'queue_id',
    idShape: /^[A-Za-z0-9_-]{1,256}$/,
    editDuration: (seconds) => `${seconds}s`,
    createDuration: (seconds) => `${seconds}s`,
    defaultReferenceImageField: 'reference_image_urls',
    referenceVideoFields: ['reference_video_urls'],
    defaultAudioField: 'audio',
  },
  'fal-video': {
    createPath: '/fal/v1/video/queue',
    retrievePath: '/fal/v1/video/retrieve',
    idField: 'request_id',
    idShape: /^[A-Za-z0-9-]{1,128}$/,
    // The editor sends fal a number and the Video page a string of digits. Both are kept as they were until a fal seller shows which it takes.
    editDuration: (seconds) => seconds,
    createDuration: (seconds) => String(seconds),
    defaultReferenceImageField: null,
    // fal's own name is `video_urls`.
    referenceVideoFields: ['reference_video_urls', 'video_urls'],
    defaultAudioField: 'generate_audio',
  },
}

/** In the order a seller that speaks more than one is read. */
export const VIDEO_PROTOCOLS = Object.keys(VIDEO_PROTOCOL_TRAITS) as readonly VideoProtocol[]

export function isVideoProtocol(value: unknown): value is VideoProtocol {
  return typeof value === 'string' && Object.hasOwn(VIDEO_PROTOCOL_TRAITS, value)
}
