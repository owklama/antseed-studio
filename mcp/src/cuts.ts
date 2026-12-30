/**
 * The edits that need no seller: keeping a part of a video, taking parts out
 * of it, and joining clips into one file. They run in ffmpeg on this machine,
 * so they cost nothing, need no deposit and work with the network down.
 *
 * Every result is encoded afresh (H.264 and AAC in a plain MP4), never copied
 * packet by packet: a copy can only be cut at a keyframe, and the clips a
 * seller makes often have one keyframe in all. Encoding is what makes a cut
 * land on the frame that was asked for, and it is what lets clips of different
 * sizes and frame rates sit in one file.
 */
import { basename } from 'node:path'
import { AAC_OUT, COST, LocalProblem, MP4_OUT, even, fail, seconds, type Bench, type VideoFacts } from './ffmpeg.ts'
import type { Answer } from './studio.ts'

/** A stretch of one video, in seconds from its start. With no `end` it runs to the end of the file. */
export interface Part {
  video_path: string
  start?: number
  end?: number
}

export interface Range {
  start: number
  end: number
}

/** The most stretches one file is joined from. */
export const MAX_PARTS = 40
/** The shortest stretch that is kept. A shorter one is less than a frame of most video. */
export const SHORTEST = 0.04

/** The stretches left when `remove` is taken out of a video `duration` seconds long, in order. */
export function keptRanges(duration: number, remove: readonly Range[]): Range[] {
  const gone = remove
    .map(({ start, end }) => ({ start: Math.max(0, start), end: Math.min(duration, end) }))
    .filter((range) => range.end > range.start)
    .sort((a, b) => a.start - b.start)
  const kept: Range[] = []
  let from = 0
  for (const range of gone) {
    if (range.start - from >= SHORTEST) kept.push({ start: from, end: range.start })
    from = Math.max(from, range.end)
  }
  if (duration - from >= SHORTEST) kept.push({ start: from, end: duration })
  return kept
}

export interface Stretch extends Range {
  path: string
  facts: VideoFacts
}

/** The stretch a part asks for, checked against the file's real length. */
export function stretchOf(path: string, known: VideoFacts, start: number | undefined, end: number | undefined): Stretch {
  const from = start ?? 0
  const name = basename(path)
  const length = `${seconds(known.duration)} s`
  if (from < 0 || (end !== undefined && end < 0)) throw new LocalProblem('Times are in seconds from the start of the video, so they cannot be below zero.')
  if (from >= known.duration - SHORTEST) throw new LocalProblem(`${name} is ${length} long, so nothing starts at ${from} s.`)
  if (end !== undefined && end <= from) throw new LocalProblem(`The end (${end} s) must come after the start (${from} s).`)
  if (end !== undefined && end > known.duration + 0.5) throw new LocalProblem(`${name} is ${length} long, so it has no ${end} s. Leave "end" out to keep everything to its end.`)
  const to = Math.min(end ?? known.duration, known.duration)
  if (to - from < SHORTEST) throw new LocalProblem(`From ${from} s to ${to} s is less than one frame.`)
  return { path, facts: known, start: from, end: to }
}

/**
 * The whole ffmpeg command for joining `stretches` into one MP4 at `target`.
 * The first stretch sets the frame and the frame rate. With `crossfade`, each
 * clip dissolves into the next over that many seconds, picture and sound.
 */
export function encodeArgs(stretches: readonly Stretch[], target: string, crossfade = 0): string[] {
  const first = stretches[0].facts
  const [width, height] = [even(first.width), even(first.height)]
  const sound = stretches.some((stretch) => stretch.facts.audio !== null)
  const args = ['-hide_banner', '-nostdin', '-v', 'error', '-y']
  const graph: string[] = []
  stretches.forEach(({ path, start, end, facts }, at) => {
    const length = seconds(end - start)
    args.push('-ss', String(seconds(start)), '-t', String(length), '-f', facts.format, '-i', path)
    // Fitted inside the first clip's frame, with bars where the shape differs, never stretched.
    graph.push(
      `[${at}:${facts.video}]fps=${first.rate},scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,trim=duration=${length},setpts=PTS-STARTPTS[v${at}]`,
    )
    if (!sound) return
    // A clip without sound is given silence of its own length, so the sound after it stays in step.
    const source = facts.audio !== null ? `[${at}:${facts.audio}]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad` : 'anullsrc=r=48000:cl=stereo'
    graph.push(`${source},atrim=duration=${length},asetpts=PTS-STARTPTS[a${at}]`)
  })
  if (crossfade > 0 && stretches.length > 1) {
    // Each dissolve starts `crossfade` before the end of what is joined so far.
    let joined = stretches[0].end - stretches[0].start
    for (let at = 1; at < stretches.length; at++) {
      const last = at === stretches.length - 1
      graph.push(`[${at === 1 ? 'v0' : `x${at - 1}`}][v${at}]xfade=transition=fade:duration=${crossfade}:offset=${seconds(joined - crossfade)}[${last ? 'v' : `x${at}`}]`)
      if (sound) graph.push(`[${at === 1 ? 'a0' : `y${at - 1}`}][a${at}]acrossfade=d=${crossfade}[${last ? 'a' : `y${at}`}]`)
      joined += stretches[at].end - stretches[at].start - crossfade
    }
  } else {
    graph.push(`${stretches.map((_, at) => `[v${at}]${sound ? `[a${at}]` : ''}`).join('')}concat=n=${stretches.length}:v=1:a=${sound ? 1 : 0}[v]${sound ? '[a]' : ''}`)
  }
  args.push('-filter_complex', graph.join(';'), '-map', '[v]')
  if (sound) args.push('-map', '[a]', ...AAC_OUT)
  args.push(...MP4_OUT, target)
  return args
}

export function createCuts(bench: Bench) {
  async function encode(stretches: Stretch[], kind: string, crossfade = 0): Promise<Answer> {
    if (stretches.length > MAX_PARTS) return fail(`That is ${stretches.length} parts. One file is joined from ${MAX_PARTS} at most: join in two steps.`)
    const file = await bench.make({ from: stretches[0].path, kind, extension: 'mp4', args: (target) => encodeArgs(stretches, target, crossfade) })
    const first = stretches[0].facts
    const fitted = stretches.some(({ facts: each }) => even(each.width) !== even(first.width) || even(each.height) !== even(first.height))
    return {
      ok: true,
      file,
      seconds: seconds(stretches.reduce((sum, stretch) => sum + (stretch.end - stretch.start), 0) - crossfade * (stretches.length - 1)),
      size: `${even(first.width)}x${even(first.height)}`,
      sound: stretches.some((stretch) => stretch.facts.audio !== null),
      made_from: stretches.map((stretch) => `${basename(stretch.path)} ${seconds(stretch.start)}-${seconds(stretch.end)} s`),
      ...(fitted ? { note: 'The clips differ in size. Each was fitted inside the frame of the first, with black bars where its shape differs.' } : {}),
      cost: COST,
    }
  }

  /** Keeps one stretch of a video. */
  const trimVideo = ({ video_path, start, end }: Part) =>
    bench.inTurn(async () => {
      if (start === undefined && end === undefined) return fail('Give "start", "end" or both: the stretch to keep, in seconds.')
      return encode([stretchOf(video_path, await bench.video(video_path), start, end)], 'trimmed')
    })

  /** Takes stretches out of a video and joins what is left. */
  const cutVideo = ({ video_path, remove }: { video_path: string; remove: Range[] }) =>
    bench.inTurn(async () => {
      if (remove.some((range) => range.end <= range.start)) return fail('Each part to remove needs an end after its start.')
      const known = await bench.video(video_path)
      const gone = remove.filter((range) => range.start < known.duration && range.end > 0)
      if (gone.length === 0) return fail(`${basename(video_path)} is ${seconds(known.duration)} s long, so there is nothing to remove at those times.`)
      const kept = keptRanges(known.duration, gone)
      if (kept.length === 0) return fail('That would remove the whole video.')
      return encode(
        kept.map((range) => ({ path: video_path, facts: known, ...range })),
        'cut',
      )
    })

  /** Joins clips, or stretches of them, in the order given, with a hard cut or a dissolve between them. */
  const joinVideos = ({ clips, crossfade = 0 }: { clips: Part[]; crossfade?: number }) =>
    bench.inTurn(async () => {
      if (clips.length < 2) return fail('Give two clips or more to join. To keep one stretch of one video, use trim_video.')
      const read = new Map<string, VideoFacts>()
      const stretches: Stretch[] = []
      for (const clip of clips) {
        if (!read.has(clip.video_path)) read.set(clip.video_path, await bench.video(clip.video_path))
        stretches.push(stretchOf(clip.video_path, read.get(clip.video_path)!, clip.start, clip.end))
      }
      // A clip in the middle dissolves at both ends, so it must outlast two dissolves.
      const short = stretches.find((stretch) => stretch.end - stretch.start <= crossfade * 2)
      if (crossfade > 0 && short) {
        return fail(`A ${crossfade} s crossfade needs every clip to be longer than ${seconds(crossfade * 2)} s, and ${basename(short.path)} is used for ${seconds(short.end - short.start)} s. Use a shorter crossfade.`)
      }
      return encode(stretches, 'joined', crossfade)
    })

  return { trimVideo, cutVideo, joinVideos }
}

export type Cuts = ReturnType<typeof createCuts>
