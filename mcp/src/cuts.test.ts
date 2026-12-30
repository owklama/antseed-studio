import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { probeVideo } from '../../src/media/probe.ts'
import { createCuts, encodeArgs, keptRanges } from './cuts.ts'
import { containerOf, createBench, frameRate, programsFrom, sourceName, type Ran } from './ffmpeg.ts'

const fixture = (name: string) => fileURLToPath(new URL(`../../src/media/fixtures/${name}`, import.meta.url))
const SILENT = fixture('good-2s.mp4') // 160x90, 24 fps, 2 s, no sound
const SOUND = fixture('with-sound.mp4') // the same with a tone
const NTSC = fixture('original-2997.mp4') // 29.97 fps, 3 s
const MKV = fixture('not-mp4.mkv')

const folders: string[] = []
function folder(): string {
  const made = mkdtempSync(join(tmpdir(), 'cuts-'))
  folders.push(made)
  return made
}
afterAll(() => folders.forEach((each) => rmSync(each, { recursive: true, force: true })))

const read = (path: unknown) => probeVideo(new Blob([readFileSync(path as string)]))

describe('planning a cut', () => {
  it('keeps what lies between the removed stretches, in order', () => {
    expect(keptRanges(10, [{ start: 3, end: 5 }])).toEqual([
      { start: 0, end: 3 },
      { start: 5, end: 10 },
    ])
    // Given out of order, overlapping, and past the end.
    expect(
      keptRanges(10, [
        { start: 6, end: 30 },
        { start: 1, end: 3 },
        { start: 2, end: 4 },
      ]),
    ).toEqual([
      { start: 0, end: 1 },
      { start: 4, end: 6 },
    ])
    expect(keptRanges(10, [{ start: 0, end: 4 }])).toEqual([{ start: 4, end: 10 }])
    expect(keptRanges(10, [{ start: 0, end: 10 }])).toEqual([])
  })

  it('reads a container from its first bytes, and nothing else as a video', () => {
    expect(containerOf(readFileSync(SILENT).subarray(0, 12))).toBe('mov')
    expect(containerOf(readFileSync(MKV).subarray(0, 12))).toBe('matroska')
    expect(containerOf(new TextEncoder().encode('#EXTM3U\n/etc/passwd\n'))).toBeNull()
    expect(containerOf(new Uint8Array())).toBeNull()
  })

  it('keeps a real frame rate as ffmpeg wrote it, and falls back to 30', () => {
    expect(frameRate('30000/1001', '30/1')).toBe('30000/1001')
    expect(frameRate('0/0', '24/1')).toBe('24/1')
    expect(frameRate('120/1')).toBe('60')
    expect(frameRate(undefined, 'N/A')).toBe('30')
  })

  it('names a result after the clip it began as, however many edits it has been through', () => {
    expect(sourceName('/clips/march.mp4')).toBe('march')
    expect(sourceName('/out/20261226-164749-march-trimmed.mp4')).toBe('march')
    expect(sourceName('/out/20261226-164751-20261226-164749-march-trimmed-faster-2.mp4')).toBe('march')
    expect(sourceName('/out/20261226-164751-a-red-fox-in-snow.mp4')).toBe('a-red-fox-in-snow')
    expect(sourceName('/clips/trimmed.mp4')).toBe('trimmed')
  })

  it('finds ffprobe beside an ffmpeg that was named by its path', () => {
    expect(programsFrom({})).toEqual({ ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' })
    expect(programsFrom({ ANTSEED_FFMPEG: '/opt/tools/ffmpeg' })).toEqual({ ffmpeg: '/opt/tools/ffmpeg', ffprobe: '/opt/tools/ffprobe' })
    expect(programsFrom({ ANTSEED_FFMPEG: '/opt/tools/ffmpeg', ANTSEED_FFPROBE: '/elsewhere/ffprobe' }).ffprobe).toBe('/elsewhere/ffprobe')
  })

  it('names each file to ffmpeg as one argument with its reader fixed, and gives a silent clip silence', () => {
    const facts = { format: 'mov' as const, video: 0, audio: null, codec: 'h264', width: 1280, height: 720, rate: '24/1', fps: 24, duration: 5 }
    const args = encodeArgs(
      [
        { path: '/clips/a b.mp4', facts, start: 1, end: 3 },
        { path: '/clips/-i.mp4', facts: { ...facts, audio: 1, width: 720, height: 1280 }, start: 0, end: 5 },
      ],
      '/out/x.mp4',
    )
    expect(args.join(' ')).toContain('-ss 1 -t 2 -f mov -i /clips/a b.mp4')
    expect(args[args.indexOf('/clips/-i.mp4') - 1]).toBe('-i')
    const graph = args[args.indexOf('-filter_complex') + 1]
    expect(graph).toContain('anullsrc=r=48000:cl=stereo,atrim=duration=2')
    expect(graph).toContain('[1:1]aresample=48000')
    expect(graph).toContain('scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720')
    expect(graph).toContain('concat=n=2:v=1:a=1[v][a]')
    expect(args.at(-1)).toBe('/out/x.mp4')
  })
})

describe('without ffmpeg', () => {
  const gone = async (): Promise<Ran> => ({ ok: false, missing: true, stdout: '', stderr: '' })

  it('says how to install it instead of failing', async () => {
    const output = folder()
    const answer = await createCuts(createBench({ output, run: gone })).trimVideo({ video_path: SILENT, end: 1 })
    expect(answer.ok).toBe(false)
    expect(answer.reason).toMatch(/ffmpeg.*not installed.*brew install ffmpeg/)
    expect(readdirSync(output)).toEqual([])
  })

  it('refuses a path that is not a video before any program runs', async () => {
    let ran = 0
    const cuts = createCuts(
      createBench({
        output: folder(),
        run: async () => {
          ran += 1
          return gone()
        },
      }),
    )
    const playlist = join(folder(), 'list.mp4')
    writeFileSync(playlist, '#EXTM3U\nfile:///etc/passwd\n')
    expect((await cuts.trimVideo({ video_path: playlist, end: 1 })).reason).toMatch(/not a video this can read/)
    expect((await cuts.trimVideo({ video_path: 'clip.mp4', end: 1 })).reason).toMatch(/full path/)
    expect((await cuts.trimVideo({ video_path: folder(), end: 1 })).reason).toMatch(/not a file/)
    expect((await cuts.trimVideo({ video_path: '/nowhere/clip.mp4', end: 1 })).reason).toMatch(/could not be read/)
    expect(ran).toBe(0)
  })
})

function installed(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** Real files through the real ffmpeg. Left out on a machine that has none. */
describe.skipIf(!installed())('with ffmpeg', () => {
  const output = folder()
  const cuts = createCuts(createBench({ output, now: () => Date.UTC(2026, 0, 2, 3, 4, 5) }))

  it('trims to the stretch asked for, to the frame', async () => {
    const answer = await cuts.trimVideo({ video_path: SILENT, start: 0.5, end: 1.5 })
    expect(answer).toMatchObject({ ok: true, seconds: 1, size: '160x90', sound: false, made_from: ['good-2s.mp4 0.5-1.5 s'] })
    expect(answer.file).toBe(join(output, '20260102-030405-good-2s-trimmed.mp4'))
    const made = await read(answer.file)
    expect(made).toMatchObject({ container: 'MP4', videoCodec: 'avc', frames: 24, audioTracks: 0, width: 160, height: 90 })
    expect(made.duration).toBeCloseTo(1, 2)
  })

  it('never writes over a result, and leaves no half-made file behind', async () => {
    const again = await cuts.trimVideo({ video_path: SILENT, start: 0.5, end: 1.5 })
    expect(again.file).toBe(join(output, '20260102-030405-good-2s-trimmed-2.mp4'))
    expect(readdirSync(output).filter((name) => name.includes('partial'))).toEqual([])
  })

  it('keeps the sound in step when a stretch is cut out', async () => {
    const answer = await cuts.cutVideo({ video_path: SOUND, remove: [{ start: 0.5, end: 1 }] })
    expect(answer).toMatchObject({ ok: true, seconds: 1.5, sound: true, made_from: ['with-sound.mp4 0-0.5 s', 'with-sound.mp4 1-2 s'] })
    const made = await read(answer.file)
    expect(made).toMatchObject({ frames: 36, audioTracks: 1 })
  })

  it('refuses a cut that leaves nothing, or that removes nothing', async () => {
    expect((await cuts.cutVideo({ video_path: SILENT, remove: [{ start: 0, end: 9 }] })).reason).toMatch(/whole video/)
    expect((await cuts.cutVideo({ video_path: SILENT, remove: [{ start: 5, end: 9 }] })).reason).toMatch(/2 s long.*nothing to remove/)
    expect((await cuts.cutVideo({ video_path: SILENT, remove: [{ start: 1, end: 1 }] })).reason).toMatch(/end after its start/)
  })

  it('joins clips of different frame rates and containers, with silence under the ones that have no sound', async () => {
    const answer = await cuts.joinVideos({ clips: [{ video_path: SILENT }, { video_path: SOUND, end: 1 }, { video_path: NTSC, start: 1 }, { video_path: MKV }] })
    expect(answer).toMatchObject({ ok: true, size: '160x90', sound: true })
    expect(answer.seconds).toBeCloseTo(7, 1)
    const made = await read(answer.file)
    // 7 s at the first clip's 24 frames a second.
    expect(made).toMatchObject({ container: 'MP4', videoCodec: 'avc', audioTracks: 1, constantFrameRate: true })
    expect(Math.abs(made.frames - 168)).toBeLessThanOrEqual(1)
  })

  it('says plainly when a time is outside the video', async () => {
    expect((await cuts.trimVideo({ video_path: SILENT, start: 4 })).reason).toMatch(/2 s long, so nothing starts at 4 s/)
    expect((await cuts.trimVideo({ video_path: SILENT, start: 1, end: 9 })).reason).toMatch(/has no 9 s/)
    expect((await cuts.trimVideo({ video_path: SILENT, start: 1.5, end: 1 })).reason).toMatch(/must come after/)
    expect((await cuts.trimVideo({ video_path: SILENT })).reason).toMatch(/"start", "end" or both/)
    expect((await cuts.joinVideos({ clips: [{ video_path: SILENT }] })).reason).toMatch(/two clips or more/)
  })
})
