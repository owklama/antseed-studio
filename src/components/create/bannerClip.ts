/** Short clips the studio ships with. None is a sample of any one model's work: they are the banner's decoration. */
const CLIPS = [
  '/demo/home/video.mp4',
  '/demo/tools/camera.mp4',
  '/demo/tools/relight.mp4',
  '/demo/tools/location.mp4',
  '/demo/tools/angle.mp4',
  '/demo/tools/extend.mp4',
  '/demo/tools/prompt.mp4',
  '/demo/home/edit.mp4',
] as const

/** The clip a model's banner plays: always the same one for the same name, and spread across the clips there are. */
export function bannerClip(model: string | null): string {
  if (!model) return CLIPS[0]
  let sum = 0
  for (const letter of model) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0
  return CLIPS[sum % CLIPS.length]
}
