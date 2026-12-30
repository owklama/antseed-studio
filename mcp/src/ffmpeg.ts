/**
 * What every local edit shares: finding ffmpeg, reading what a file really
 * is, and putting a finished result in the results folder.
 *
 * A file is opened only when its first bytes say it is a video, a sound or
 * a subtitle file this knows, and ffmpeg is told which reader to use. Left
 * to guess, ffmpeg would also open playlists and scripts, which name other
 * files and links for it to read; a media container names only itself.
 */
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { copyFile, mkdir, open, rm, stat } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join } from 'node:path'
import { reasonOf } from '../../src/lib/errors.ts'
import { freeName, slug, type Answer } from './studio.ts'

/** What one program run answered. `missing` is true when the program is not on this machine. */
export interface Ran {
  ok: boolean
  missing: boolean
  stdout: string
  stderr: string
}

export interface LocalDeps {
  /** The folder results are saved in. */
  output: string
  /** Where ffmpeg and ffprobe are. Left out: the ones on the PATH, or the one `ANTSEED_FFMPEG` names. */
  programs?: { ffmpeg: string; ffprobe: string }
  /** Runs a program and waits for it. Left out: the real one. */
  run?(program: string, args: readonly string[], limitMs: number, cwd?: string): Promise<Ran>
  now?(): number
}

/** How long one encode may run. A client waits for a tool about this long at most. */
export const ENCODE_LIMIT_MS = 10 * 60 * 1000
const PROBE_LIMIT_MS = 30 * 1000

export const COST = 'Nothing. It was made on this machine.'

export const fail = (reason: string, more: Record<string, unknown> = {}): Answer => ({ ok: false, reason, ...more })

/** A problem whose message is already what the agent should read. */
export class LocalProblem extends Error {}

export function programsFrom(env: Record<string, string | undefined> = process.env): { ffmpeg: string; ffprobe: string } {
  const ffmpeg = env.ANTSEED_FFMPEG || 'ffmpeg'
  // ffprobe is shipped beside ffmpeg, under the same name with "probe" in it.
  const beside = isAbsolute(ffmpeg) ? join(dirname(ffmpeg), basename(ffmpeg).replace(/ffmpeg/i, 'ffprobe')) : 'ffprobe'
  return { ffmpeg, ffprobe: env.ANTSEED_FFPROBE || beside }
}

function runProgram(program: string, args: readonly string[], limitMs: number, cwd?: string): Promise<Ran> {
  return new Promise((resolve) => {
    // No shell: a path is one argument whatever is in its name.
    execFile(program, [...args], { timeout: limitMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true, cwd }, (error, stdout, stderr) => {
      const missing = (error as NodeJS.ErrnoException | null)?.code === 'ENOENT'
      const timedOut = Boolean(error && (error as { killed?: boolean }).killed)
      resolve({ ok: !error, missing, stdout, stderr: timedOut ? `${stderr}\nStopped after ${Math.round(limitMs / 60000)} minutes.` : stderr })
    })
  })
}

export const NO_FFMPEG =
  'This needs ffmpeg, and it is not installed on this machine. Ask the person to install it (macOS: "brew install ffmpeg", Windows: "winget install ffmpeg", Linux: "sudo apt install ffmpeg") and try again. If it is installed somewhere unusual, they can set ANTSEED_FFMPEG to its full path in the server\'s MCP config.'

export type VideoContainer = 'mov' | 'matroska'
export type SoundContainer = VideoContainer | 'mp3' | 'wav' | 'flac' | 'ogg'

const word = (head: Uint8Array, from: number) => String.fromCharCode(...head.subarray(from, from + 4))

/** The reader for a video file, from its first bytes, or null when it is not one. */
export function containerOf(head: Uint8Array): VideoContainer | null {
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'matroska'
  if (head.length >= 8 && ['ftyp', 'moov', 'mdat', 'free', 'skip', 'wide', 'pnot'].includes(word(head, 4))) return 'mov'
  return null
}

/** The reader for a sound file, from its first bytes. A video file is one too: its sound is what is used. */
export function soundContainerOf(head: Uint8Array): SoundContainer | null {
  if (head.length >= 12 && word(head, 0) === 'RIFF' && word(head, 8) === 'WAVE') return 'wav'
  if (head.length >= 4 && word(head, 0) === 'fLaC') return 'flac'
  if (head.length >= 4 && word(head, 0) === 'OggS') return 'ogg'
  if (head.length >= 3 && word(head, 0).startsWith('ID3')) return 'mp3'
  if (head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0) return 'mp3'
  return containerOf(head)
}

export interface VideoFacts {
  format: VideoContainer
  /** The index of the picture track, and of the sound track when there is one. */
  video: number
  audio: number | null
  /** "h264", "hevc" and so on, as ffmpeg names it. */
  codec: string
  /** As shown: a video filmed on its side has these already turned. */
  width: number
  height: number
  /** Frames a second as ffmpeg writes it, "30" or "30000/1001", and as a number. */
  rate: string
  fps: number
  duration: number
}

export interface SoundFacts {
  format: SoundContainer
  audio: number
  duration: number
}

interface ProbeStream {
  index?: number
  codec_type?: string
  codec_name?: string
  width?: number
  height?: number
  avg_frame_rate?: string
  r_frame_rate?: string
  duration?: string
  disposition?: { attached_pic?: number }
  side_data_list?: { rotation?: number }[]
}

/** A frame rate ffmpeg reported, kept only when it is a real one. More than 60 a second is brought down to 60. */
export function frameRate(...reported: (string | undefined)[]): string {
  for (const text of reported) {
    const [top, bottom = '1'] = (text ?? '').split('/')
    const value = Number(top) / Number(bottom)
    if (Number.isFinite(value) && value >= 1) return value > 60 ? '60' : `${top}/${bottom}`
  }
  return '30'
}

export const even = (pixels: number) => Math.max(2, Math.round(pixels / 2) * 2)

export const seconds = (value: number) => Number(value.toFixed(3))

/** What every result is encoded as: H.264 in a plain MP4, the file `edit_video` takes. */
export const MP4_OUT = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-f', 'mp4'] as const
/** The same, held to a number of bits a second instead of a quality: for a file that must come out under a size. */
export const mp4At = (rate: number) => ['-c:v', 'libx264', '-preset', 'fast', '-b:v', String(rate), '-maxrate', String(rate), '-bufsize', String(rate * 2), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-f', 'mp4']
export const AAC_OUT = ['-c:a', 'aac', '-b:a', '192k'] as const

function stamp(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
}

/**
 * The name a result is called after: the file's own, without the date and the
 * word an earlier edit put on it. A clip that goes through four tools is still
 * "march-captioned", not four dates in a row.
 */
export function sourceName(path: string): string {
  const name = basename(path, extname(path))
  const own = name.replace(/^(\d{8}-\d{6}-)+/, '').replace(/(-(trimmed|cut|joined|sound|muted|faster|slower|reversed|resized|smaller|captioned|frame|last-frame|gif)(-\d+)?)+$/, '')
  return own || name
}

/** The last lines ffmpeg wrote, which is where it says what went wrong. */
export const lastWords = (stderr: string) => stderr.trim().split('\n').slice(-3).join(' ').slice(0, 400)

export interface Making {
  /** The file the result is named after, and the word added to its name: "march" and "trimmed". */
  from: string
  kind: string
  /** "mp4", "gif", "jpg" or "png". */
  extension: string
  /** The whole ffmpeg command, writing to `target`. */
  args(target: string): string[]
  /** The folder ffmpeg runs in, for a filter that reads a file beside it. */
  cwd?: string
  /** Checked on the finished file before it is put in place. A reason refuses it; `args` is then run again while `retry` allows. */
  accept?(bytes: number): string | null
  retry?(): boolean
}

export function createBench({ output, programs = programsFrom(), run = runProgram, now = Date.now }: LocalDeps) {
  async function head(path: string, what: string): Promise<Uint8Array> {
    if (!isAbsolute(path)) throw new LocalProblem(`Give the full path of the ${what}, not "${path}"`)
    try {
      if (!(await stat(path)).isFile()) throw new LocalProblem(`${path} is not a file, so it was not read as a ${what}.`)
      const file = await open(path, 'r')
      try {
        const buffer = new Uint8Array(12)
        const { bytesRead } = await file.read(buffer, 0, 12, 0)
        return buffer.subarray(0, bytesRead)
      } finally {
        await file.close()
      }
    } catch (cause) {
      if (cause instanceof LocalProblem) throw cause
      throw new LocalProblem(`The ${what} at ${path} could not be read (${reasonOf(cause)})`)
    }
  }

  async function probe(path: string, format: string): Promise<{ ok: boolean; stderr: string; streams: ProbeStream[]; duration: number }> {
    const probed = await run(
      programs.ffprobe,
      ['-v', 'error', '-f', format, '-show_entries', 'format=duration:stream=index,codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,duration:stream_disposition=attached_pic:stream_side_data=rotation', '-of', 'json', path],
      PROBE_LIMIT_MS,
    )
    if (probed.missing) throw new LocalProblem(NO_FFMPEG)
    let told: { streams?: ProbeStream[]; format?: { duration?: string } }
    try {
      told = JSON.parse(probed.stdout || '{}') as typeof told
    } catch {
      told = {}
    }
    return { ok: probed.ok, stderr: probed.stderr, streams: told.streams ?? [], duration: Number(told.format?.duration) || 0 }
  }

  const said = (stderr: string) => (stderr.trim() ? ` ffmpeg says: ${lastWords(stderr)}` : '')

  /** What a video file is, or the plain reason it cannot be used. */
  async function video(path: string): Promise<VideoFacts> {
    const format = containerOf(await head(path, 'video'))
    if (!format) throw new LocalProblem(`${basename(path)} is not a video this can read. Use an MP4, MOV, WebM or MKV file.`)
    const { ok, stderr, streams, duration: whole } = await probe(path, format)
    const picture = streams.find((stream) => stream.codec_type === 'video' && !stream.disposition?.attached_pic && stream.width && stream.height)
    if (!ok || !picture || picture.index === undefined) throw new LocalProblem(`${basename(path)} could not be read as a video.${said(stderr)}`)
    const duration = Number(picture.duration) || whole
    if (!(duration > 0)) throw new LocalProblem(`The length of ${basename(path)} could not be read.`)
    const turned = Math.abs(picture.side_data_list?.find((data) => data.rotation !== undefined)?.rotation ?? 0) % 180 === 90
    const rate = frameRate(picture.avg_frame_rate, picture.r_frame_rate)
    const [top, bottom = '1'] = rate.split('/')
    return {
      format,
      video: picture.index,
      audio: streams.find((stream) => stream.codec_type === 'audio')?.index ?? null,
      codec: picture.codec_name ?? '',
      width: turned ? picture.height! : picture.width!,
      height: turned ? picture.width! : picture.height!,
      rate,
      fps: Number(top) / Number(bottom),
      duration,
    }
  }

  /** What a sound file is, or the plain reason it cannot be used. */
  async function sound(path: string): Promise<SoundFacts> {
    const format = soundContainerOf(await head(path, 'sound file'))
    if (!format) throw new LocalProblem(`${basename(path)} is not a sound file this can read. Use an MP3, WAV, M4A, FLAC or OGG file, or a video with sound.`)
    const { ok, stderr, streams, duration: whole } = await probe(path, format)
    const track = streams.find((stream) => stream.codec_type === 'audio')
    if (!ok || !track || track.index === undefined) throw new LocalProblem(`${basename(path)} has no sound that could be read.${said(stderr)}`)
    const duration = Number(track.duration) || whole
    if (!(duration > 0)) throw new LocalProblem(`The length of ${basename(path)} could not be read.`)
    return { format, audio: track.index, duration }
  }

  /** One encode at a time: two side by side would each take twice as long, and a client's patience is counted per call. */
  let turn: Promise<unknown> = Promise.resolve()
  function inTurn(work: () => Promise<Answer>): Promise<Answer> {
    const guarded = async () => {
      try {
        return await work()
      } catch (cause) {
        if (cause instanceof LocalProblem) return fail(cause.message)
        throw cause
      }
    }
    const next = turn.then(guarded, guarded)
    turn = next.catch(() => {})
    return next
  }

  /** Runs ffmpeg and puts what it made in the results folder under a free name. Answers the file's full path. */
  async function make({ from, kind, extension, args, cwd, accept, retry }: Making): Promise<string> {
    try {
      await mkdir(output, { recursive: true })
    } catch (cause) {
      throw new LocalProblem(`The results folder ${output} could not be made (${reasonOf(cause)})`)
    }
    // Made under a name nothing else has, then put in place: a result is never a half-written file.
    const partial = join(output, `.${crypto.randomUUID()}.partial.${extension}`)
    try {
      for (;;) {
        const made = await run(programs.ffmpeg, args(partial), ENCODE_LIMIT_MS, cwd)
        if (made.missing) throw new LocalProblem(NO_FFMPEG)
        if (!made.ok) throw new LocalProblem(`ffmpeg could not make the file. It says: ${lastWords(made.stderr) || 'nothing'}`)
        const refused = accept?.((await stat(partial)).size) ?? null
        if (refused === null) break
        if (!retry?.()) throw new LocalProblem(refused)
      }
      const stem = slug(sourceName(from))
      for (let taken: string[] = []; ; ) {
        const file = join(output, freeName(`${stamp(now())}-${stem}-${kind}.${extension}`, (candidate) => taken.includes(candidate)))
        try {
          // Refuses to write over a file, including one that appeared meanwhile.
          await copyFile(partial, file, constants.COPYFILE_EXCL)
          return file
        } catch (cause) {
          if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw new LocalProblem(`The file could not be saved in ${output} (${reasonOf(cause)})`)
          taken = [...taken, basename(file)]
        }
      }
    } finally {
      await rm(partial, { force: true })
    }
  }

  return { video, sound, head, make, inTurn }
}

export type Bench = ReturnType<typeof createBench>
