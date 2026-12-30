/**
 * The rest of the local edits, each one ffmpeg run on this machine: sound
 * under a video, a frame saved as a picture, speed and reverse, crop and
 * resize, captions, and a GIF. Like the cuts they cost nothing, need no
 * deposit and leave the original file as it is.
 */
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, isAbsolute, join } from 'node:path'
import { megabytes } from '../../src/lib/format.ts'
import { reasonOf } from '../../src/lib/errors.ts'
import { SHORTEST, stretchOf } from './cuts.ts'
import { AAC_OUT, COST, LocalProblem, MP4_OUT, even, fail, mp4At, seconds, type Bench, type VideoFacts } from './ffmpeg.ts'

const PRE = ['-hide_banner', '-nostdin', '-v', 'error', '-y'] as const
const STEREO = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
/** A picture ffmpeg can encode as H.264: even on both sides. */
const EVEN = 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,format=yuv420p'

const size = (facts: Pick<VideoFacts, 'width' | 'height'>) => `${facts.width}x${facts.height}`

// ───────────────────────────── sound ─────────────────────────────

export interface SoundArgs {
  video_path: string
  audio_path?: string
  mode?: 'replace' | 'mix'
  mute?: boolean
  volume?: number
  audio_volume?: number
  audio_start?: number
  loop?: boolean
}

/** Codecs an MP4 carries as they are, so the picture is copied and loses nothing. */
const COPIED = ['h264', 'hevc']

// ───────────────────────────── speed ─────────────────────────────

/** `atempo` takes 0.5 to 2 at a time, so a larger change is made in steps. */
export function tempoSteps(speed: number): number[] {
  const steps: number[] = []
  let left = speed
  while (left > 2) {
    steps.push(2)
    left /= 2
  }
  while (left < 0.5) {
    steps.push(0.5)
    left /= 0.5
  }
  if (Math.abs(left - 1) > 1e-6) steps.push(Number(left.toFixed(4)))
  return steps
}

/** Reversing holds every frame in memory at once. Above this many bytes of pictures it is refused. */
const REVERSE_BYTES = 2_000_000_000

// ───────────────────────────── crop and resize ─────────────────────────────

export interface ResizeArgs {
  video_path: string
  aspect_ratio?: string
  fit?: 'crop' | 'pad'
  focus?: 'center' | 'left' | 'right' | 'top' | 'bottom'
  width?: number
  height?: number
  max_megabytes?: number
}

/** The filters that bring a `width` x `height` picture to what was asked for, and the size they end at. */
export function reframe(facts: Pick<VideoFacts, 'width' | 'height'>, { aspect_ratio, fit = 'crop', focus = 'center', width, height }: Omit<ResizeArgs, 'video_path' | 'max_megabytes'>): { filters: string[]; width: number; height: number } {
  let [w, h] = [facts.width, facts.height]
  // The shape the size is worked out from: the one asked for, exactly, where a crop to even sides would be a pixel off it.
  let shapeOf = w / h
  const filters: string[] = []
  if (aspect_ratio) {
    const shape = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(aspect_ratio.trim())
    const ratio = shape ? Number(shape[1]) / Number(shape[2]) : Number.NaN
    if (!(ratio >= 0.1 && ratio <= 10)) throw new LocalProblem(`"${aspect_ratio}" is not a shape. Give one such as 9:16, 1:1 or 16:9.`)
    shapeOf = ratio
    if (Math.abs(w / h - ratio) > 0.005) {
      if (fit === 'crop') {
        const [cw, ch] = [even(Math.min(w, h * ratio)), even(Math.min(h, w / ratio))]
        const x = focus === 'left' ? 0 : focus === 'right' ? w - cw : Math.floor((w - cw) / 2)
        const y = focus === 'top' ? 0 : focus === 'bottom' ? h - ch : Math.floor((h - ch) / 2)
        filters.push(`crop=${cw}:${ch}:${x}:${y}`)
        ;[w, h] = [cw, ch]
      } else {
        const [pw, ph] = [even(Math.max(w, h * ratio)), even(Math.max(h, w / ratio))]
        filters.push(`pad=${pw}:${ph}:(ow-iw)/2:(oh-ih)/2:black`)
        ;[w, h] = [pw, ph]
      }
    }
  }
  if (width || height) {
    const [tw, th] = [even(width ?? height! * shapeOf), even(height ?? width! / shapeOf)]
    ;[w, h] = [tw, th]
  }
  filters.push(`scale=${even(w)}:${even(h)}:flags=lanczos`, 'setsar=1', 'format=yuv420p')
  return { filters, width: even(w), height: even(h) }
}

// ───────────────────────────── captions ─────────────────────────────

export interface Caption {
  text: string
  start?: number
  end?: number
}

export interface CaptionArgs {
  video_path: string
  captions?: Caption[]
  srt_path?: string
  position?: 'bottom' | 'top' | 'center'
  size?: 'small' | 'medium' | 'large'
}

const clock = (text: string) => {
  const [h, m, s, ms] = text.split(/[:,.]/).map(Number)
  return h * 3600 + m * 60 + s + ms / 10 ** text.split(/[,.]/)[1].length
}

/** The captions in an SRT file's text. Lines that are not a caption are passed over. */
export function parseSrt(text: string): Caption[] {
  const captions: Caption[] = []
  for (const block of text.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n').filter((line) => line.trim())
    const at = lines.findIndex((line) => line.includes('-->'))
    const times = at < 0 ? null : /(\d+:\d+:\d+[,.]\d+)\s*-->\s*(\d+:\d+:\d+[,.]\d+)/.exec(lines[at])
    const words = lines
      .slice(at + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim()
    if (times && words) captions.push({ text: words, start: clock(times[1]), end: clock(times[2]) })
  }
  return captions
}

function assTime(value: number): string {
  const hundredths = Math.round(value * 100)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(hundredths / 360000)}:${pad(Math.floor(hundredths / 6000) % 60)}:${pad(Math.floor(hundredths / 100) % 60)}.${pad(hundredths % 100)}`
}

/** A caption's words as the subtitle file takes them: a new line stays one, and nothing in them is read as a command. */
const assText = (text: string) => text.trim().replace(/\\/g, '⧵').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\r?\n/g, '\\N')

const FONT_SHARE = { small: 0.045, medium: 0.065, large: 0.1 }
const ALIGNMENT = { bottom: 2, center: 5, top: 8 }

/** The subtitle file ffmpeg draws from: white words with a dark edge, sized to the picture. */
export function assFile(facts: Pick<VideoFacts, 'width' | 'height'>, captions: readonly Required<Caption>[], position: keyof typeof ALIGNMENT, textSize: keyof typeof FONT_SHARE): string {
  const font = Math.round(Math.min(facts.width, facts.height) * FONT_SHARE[textSize])
  const side = Math.round(facts.width * 0.06)
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${facts.width}`,
    `PlayResY: ${facts.height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,Arial,${font},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,${(font * 0.08).toFixed(1)},${(font * 0.03).toFixed(1)},${ALIGNMENT[position]},${side},${side},${Math.round(facts.height * 0.06)},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...captions.map((caption) => `Dialogue: 0,${assTime(caption.start)},${assTime(caption.end)},Default,,0,0,0,,${assText(caption.text)}`),
    '',
  ].join('\n')
}

/** Each caption with a start and an end: one without an end stays until the next one starts, or to the end of the video. */
export function timed(captions: readonly Caption[], duration: number): Required<Caption>[] {
  const starts = captions.map((caption) => caption.start ?? 0)
  return captions
    .map((caption, at) => {
      const later = starts.filter((start) => start > starts[at])
      return { text: caption.text, start: starts[at], end: Math.min(caption.end ?? (later.length > 0 ? Math.min(...later) : duration), duration) }
    })
    .filter((caption) => caption.text.trim() && caption.end > caption.start)
}

const MAX_SRT_BYTES = 1_000_000
const MAX_CAPTIONS = 500
/** A GIF is large for its length: past this it is a video's job. */
const MAX_GIF_SECONDS = 30

export function createFinish(bench: Bench) {
  /** Puts a sound file under a video, mixes it with the video's own sound, changes the volume, or takes the sound away. */
  const setSound = ({ video_path, audio_path, mode = 'replace', mute = false, volume, audio_volume, audio_start = 0, loop = false }: SoundArgs) =>
    bench.inTurn(async () => {
      if (mute && audio_path) return fail('"mute" takes all sound away, so it does not go with audio_path. To replace the sound, give audio_path alone.')
      if (!mute && !audio_path && volume === undefined) return fail('Give audio_path (a sound file to add), "volume" (to change the video\'s own sound) or "mute".')
      const facts = await bench.video(video_path)
      const added = audio_path ? await bench.sound(audio_path) : null
      if (!mute && !added && facts.audio === null) return fail(`${basename(video_path)} has no sound to change. Give audio_path to add some.`)
      if (audio_start >= facts.duration) return fail(`${basename(video_path)} is ${seconds(facts.duration)} s long, so no sound can start at ${audio_start} s.`)
      const length = seconds(facts.duration)
      const keepsOwn = facts.audio !== null && (!added || mode === 'mix')
      const own = `[0:${facts.audio}]volume=${volume ?? 1},${STEREO}`
      const other = added ? `[1:${added.audio}]volume=${audio_volume ?? 1},${STEREO}${audio_start > 0 ? `,adelay=${Math.round(audio_start * 1000)}:all=1` : ''}` : ''
      // Whatever the sound's own length, the result is as long as the picture: cut where it runs over, silent where it runs out.
      const fitted = `apad,atrim=duration=${length}[a]`
      const graph = added && keepsOwn ? `${own}[own];${other}[new];[own][new]amix=inputs=2:duration=longest:normalize=0,${fitted}` : added ? `${other},${fitted}` : `${own},${fitted}`
      const copied = COPIED.includes(facts.codec)
      const file = await bench.make({
        from: video_path,
        kind: mute ? 'muted' : 'sound',
        extension: 'mp4',
        args: (target) => [
          ...PRE,
          '-f',
          facts.format,
          '-i',
          video_path,
          ...(added ? [...(loop ? ['-stream_loop', '-1'] : []), '-f', added.format, '-i', audio_path!] : []),
          ...(mute ? ['-an'] : ['-filter_complex', graph, '-map', '[a]', ...AAC_OUT]),
          '-map',
          `0:${facts.video}`,
          // The picture is not touched, so it is copied as it is where an MP4 can carry it.
          ...(copied ? ['-c:v', 'copy', ...(facts.codec === 'hevc' ? ['-tag:v', 'hvc1'] : []), '-movflags', '+faststart', '-f', 'mp4'] : MP4_OUT),
          '-t',
          String(length),
          target,
        ],
      })
      return {
        ok: true,
        file,
        seconds: length,
        sound: mute ? 'none' : added && keepsOwn ? `${basename(audio_path!)} mixed with the video's own sound` : added ? basename(audio_path!) : `the video's own, at ${volume} times its volume`,
        ...(added && !loop && added.duration + audio_start < facts.duration - 0.5 ? { note: `${basename(audio_path!)} is ${seconds(added.duration)} s long, shorter than the video. It is silent after that; pass "loop" to repeat it.` } : {}),
        cost: COST,
      }
    })

  /** Saves one frame of a video as a picture. */
  const grabFrame = ({ video_path, at, last = false, format = 'jpg' }: { video_path: string; at?: number; last?: boolean; format?: 'jpg' | 'png' }) =>
    bench.inTurn(async () => {
      if (last && at !== undefined) return fail('Give "at" or "last", not both.')
      const facts = await bench.video(video_path)
      if (at !== undefined && at > facts.duration + 0.5) return fail(`${basename(video_path)} is ${seconds(facts.duration)} s long, so it has no frame at ${at} s. Pass "last" for its last frame.`)
      // A time inside the last frame or two is answered with the last frame: seeking there can find none.
      const atEnd = last || (at !== undefined && at >= facts.duration - 1.5 / facts.fps)
      const picture = format === 'png' ? ['-c:v', 'png', '-pix_fmt', 'rgb24'] : ['-c:v', 'mjpeg', '-q:v', '2', '-pix_fmt', 'yuvj420p']
      const file = await bench.make({
        from: video_path,
        kind: atEnd ? 'last-frame' : 'frame',
        extension: format,
        args: (target) => [
          ...PRE,
          // For the last frame the final stretch is read through, each frame written over the one before.
          ...(atEnd ? ['-sseof', '-1.5'] : ['-ss', String(seconds(at ?? 0))]),
          '-f',
          facts.format,
          '-i',
          video_path,
          '-map',
          `0:${facts.video}`,
          ...(atEnd ? [] : ['-frames:v', '1']),
          ...picture,
          '-f',
          'image2',
          '-update',
          '1',
          target,
        ],
      })
      return {
        ok: true,
        file,
        frame: atEnd ? 'the last one' : `at ${seconds(at ?? 0)} s`,
        size: size(facts),
        next: 'Give it as first_frame_path to generate_video to start a new shot where this one stops.',
        cost: COST,
      }
    })

  /** Plays a video faster, slower or backwards. Its sound follows, at the same pitch. */
  const changeSpeed = ({ video_path, speed = 1, reverse = false }: { video_path: string; speed?: number; reverse?: boolean }) =>
    bench.inTurn(async () => {
      if (speed === 1 && !reverse) return fail('Give "speed" (2 is twice as fast, 0.5 is half speed), "reverse", or both.')
      const facts = await bench.video(video_path)
      if (reverse && facts.duration * facts.fps * facts.width * facts.height * 1.5 > REVERSE_BYTES) {
        const fits = Math.floor(REVERSE_BYTES / (facts.fps * facts.width * facts.height * 1.5))
        return fail(`Reversing holds the whole video in memory, and ${basename(video_path)} is too long for that at ${size(facts)}. Trim it to ${fits} s or less with trim_video first, or make it smaller with resize_video.`)
      }
      if (facts.duration / speed < SHORTEST * 2) return fail(`At ${speed} times the speed nothing would be left of a ${seconds(facts.duration)} s video.`)
      const sound = facts.audio !== null
      const graph = [`[0:${facts.video}]${reverse ? 'reverse,' : ''}setpts=(PTS-STARTPTS)/${speed},fps=${facts.rate},${EVEN}[v]`]
      if (sound) graph.push(`[0:${facts.audio}]${[...(reverse ? ['areverse'] : []), ...tempoSteps(speed).map((step) => `atempo=${step}`), STEREO].join(',')}[a]`)
      const file = await bench.make({
        from: video_path,
        kind: speed === 1 ? 'reversed' : speed > 1 ? 'faster' : 'slower',
        extension: 'mp4',
        args: (target) => [...PRE, '-f', facts.format, '-i', video_path, '-filter_complex', graph.join(';'), '-map', '[v]', ...(sound ? ['-map', '[a]', ...AAC_OUT] : []), ...MP4_OUT, '-t', String(seconds(facts.duration / speed)), target],
      })
      return { ok: true, file, seconds: seconds(facts.duration / speed), was_seconds: seconds(facts.duration), size: `${even(facts.width)}x${even(facts.height)}`, sound, cost: COST }
    })

  /** Crops or pads a video to a shape, changes its size, or brings its file under a size. */
  const resizeVideo = ({ video_path, max_megabytes, ...shape }: ResizeArgs) =>
    bench.inTurn(async () => {
      if (!shape.aspect_ratio && !shape.width && !shape.height && !max_megabytes) return fail('Give aspect_ratio (such as 9:16), width, height or max_megabytes.')
      const facts = await bench.video(video_path)
      const { filters, width, height } = reframe(facts, shape)
      const sound = facts.audio !== null
      const limit = max_megabytes ? max_megabytes * 1_000_000 : null
      const bytes = (await stat(video_path)).size
      if (limit && !shape.aspect_ratio && !shape.width && !shape.height && bytes <= limit) {
        return { ok: true, file: video_path, note: `It is already ${megabytes(bytes)}, under ${max_megabytes} MB. Nothing was made.`, cost: COST }
      }
      // For a size limit the picture gets the bits left after the sound, a little under the limit, and less on each try that comes out over.
      const soundRate = sound ? 128_000 : 0
      let rate = limit ? Math.floor((limit * 8 * 0.95) / facts.duration - soundRate) : 0
      if (limit && rate < 40_000) return fail(`${max_megabytes} MB is too little for ${seconds(facts.duration)} s of video. Allow more, or trim it first with trim_video.`)
      let tries = 0
      const file = await bench.make({
        from: video_path,
        kind: shape.aspect_ratio || shape.width || shape.height ? 'resized' : 'smaller',
        extension: 'mp4',
        args: (target) => [
          ...PRE,
          '-f',
          facts.format,
          '-i',
          video_path,
          '-filter_complex',
          `[0:${facts.video}]${filters.join(',')}[v]`,
          '-map',
          '[v]',
          ...(sound ? ['-map', `0:${facts.audio}`, '-c:a', 'aac', '-b:a', limit ? '128k' : '192k', '-ac', '2'] : []),
          ...(limit ? mp4At(rate) : MP4_OUT),
          // Held to the video's own length: a file whose frames are unevenly spaced would otherwise run a few frames over.
          '-t',
          String(seconds(facts.duration)),
          target,
        ],
        accept: (made) => (limit && made > limit ? `The file still came out at ${megabytes(made)}, over ${max_megabytes} MB. Ask for a smaller width as well, or trim it first.` : null),
        retry: () => {
          rate = Math.floor(rate * 0.85)
          return ++tries < 3
        },
      })
      return { ok: true, file, size: `${width}x${height}`, was_size: size(facts), seconds: seconds(facts.duration), megabytes: megabytes((await stat(file)).size), sound, cost: COST }
    })

  /** Draws words onto a video: a title, or captions with their times. */
  const addCaptions = ({ video_path, captions, srt_path, position = 'bottom', size: textSize = 'medium' }: CaptionArgs) =>
    bench.inTurn(async () => {
      if (captions?.length && srt_path) return fail('Give "captions" or srt_path, not both.')
      let wanted: Caption[] = captions ?? []
      if (srt_path) {
        if (!isAbsolute(srt_path)) return fail(`Give the full path of the subtitle file, not "${srt_path}"`)
        try {
          if ((await stat(srt_path)).size > MAX_SRT_BYTES) return fail(`${basename(srt_path)} is too large to be a subtitle file.`)
          wanted = parseSrt(await readFile(srt_path, 'utf8'))
        } catch (cause) {
          return fail(`The subtitle file at ${srt_path} could not be read (${reasonOf(cause)})`)
        }
        if (wanted.length === 0) return fail(`No captions were found in ${basename(srt_path)}. Use an SRT file.`)
      }
      if (wanted.length === 0) return fail('Give "captions" (the words, each with its start and end in seconds) or srt_path.')
      if (wanted.length > MAX_CAPTIONS) return fail(`That is ${wanted.length} captions. One video takes ${MAX_CAPTIONS} at most.`)
      const facts = await bench.video(video_path)
      const shown = timed(wanted, facts.duration)
      if (shown.length === 0) return fail(`${basename(video_path)} is ${seconds(facts.duration)} s long, and no caption falls inside it.`)
      const sound = facts.audio !== null
      // ffmpeg reads the captions from a file beside where it runs, named plainly: a path inside a filter would need escaping that differs by system.
      const folder = await mkdtemp(join(tmpdir(), 'antseed-captions-'))
      try {
        await writeFile(join(folder, 'captions.ass'), assFile({ width: even(facts.width), height: even(facts.height) }, shown, position, textSize))
        const file = await bench.make({
          from: video_path,
          kind: 'captioned',
          extension: 'mp4',
          cwd: folder,
          args: (target) => [...PRE, '-f', facts.format, '-i', video_path, '-filter_complex', `[0:${facts.video}]${EVEN},ass=captions.ass[v]`, '-map', '[v]', ...(sound ? ['-map', `0:${facts.audio}`, ...AAC_OUT] : []), ...MP4_OUT, '-t', String(seconds(facts.duration)), target],
        })
        return { ok: true, file, captions: shown.length, ...(shown.length < wanted.length ? { left_out: `${wanted.length - shown.length} that fall after the end of the video or have no words` } : {}), seconds: seconds(facts.duration), sound, cost: COST }
      } catch (cause) {
        if (cause instanceof LocalProblem && /No such filter/.test(cause.message)) {
          return fail('The ffmpeg on this machine was built without subtitle drawing (libass), so it cannot draw words. Ask the person to install a full build of ffmpeg.')
        }
        throw cause
      } finally {
        await rm(folder, { recursive: true, force: true })
      }
    })

  /** Saves a stretch of a video as a looping GIF. */
  const makeGif = ({ video_path, start, end, width = 480, fps = 12 }: { video_path: string; start?: number; end?: number; width?: number; fps?: number }) =>
    bench.inTurn(async () => {
      const facts = await bench.video(video_path)
      const stretch = stretchOf(video_path, facts, start, end)
      const length = seconds(stretch.end - stretch.start)
      if (length > MAX_GIF_SECONDS) return fail(`That is ${length} s. A GIF is made from ${MAX_GIF_SECONDS} s at most: give "start" and "end".`)
      const wide = Math.min(Math.round(width), facts.width)
      const rate = Math.min(fps, Math.ceil(facts.fps))
      // The colours are chosen from this video's own frames: a GIF holds 256, and the stock ones band.
      const graph = `[0:${facts.video}]fps=${rate},scale=${wide}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`
      const file = await bench.make({
        from: video_path,
        kind: 'gif',
        extension: 'gif',
        args: (target) => [...PRE, '-ss', String(seconds(stretch.start)), '-t', String(length), '-f', facts.format, '-i', video_path, '-filter_complex', graph, '-loop', '0', '-f', 'gif', target],
      })
      return { ok: true, file, seconds: length, width: wide, frames_a_second: rate, megabytes: megabytes((await stat(file)).size), cost: COST }
    })

  return { setSound, grabFrame, changeSpeed, resizeVideo, addCaptions, makeGif }
}

export type Finish = ReturnType<typeof createFinish>
