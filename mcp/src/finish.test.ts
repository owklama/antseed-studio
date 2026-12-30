import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { sniffImage } from '../../src/network/imageRequest.ts'
import { probeVideo } from '../../src/media/probe.ts'
import { createCuts } from './cuts.ts'
import { createBench, soundContainerOf } from './ffmpeg.ts'
import { assFile, createFinish, parseSrt, reframe, tempoSteps, timed } from './finish.ts'

const fixture = (name: string) => fileURLToPath(new URL(`../../src/${name}`, import.meta.url))
const SILENT = fixture('media/fixtures/good-2s.mp4') // 160x90, 24 fps, 2 s, no sound
const SOUND = fixture('media/fixtures/with-sound.mp4') // the same with a tone
const MP3 = fixture('create/fixtures/voice-2s.mp3') // 2.5 s
const WAV = fixture('create/fixtures/voice-3s.wav') // 3.2 s

const folders: string[] = []
function folder(): string {
  const made = mkdtempSync(join(tmpdir(), 'finish-'))
  folders.push(made)
  return made
}
afterAll(() => folders.forEach((each) => rmSync(each, { recursive: true, force: true })))

const read = (path: unknown) => probeVideo(new Blob([readFileSync(path as string)]))

describe('planning', () => {
  it('changes tempo in steps the filter takes', () => {
    expect(tempoSteps(1)).toEqual([])
    expect(tempoSteps(1.5)).toEqual([1.5])
    expect(tempoSteps(4)).toEqual([2, 2])
    expect(tempoSteps(0.2)).toEqual([0.5, 0.5, 0.8])
  })

  it('crops to a shape around the part asked for, or pads to it, and keeps every side even', () => {
    const wide = { width: 1280, height: 720 }
    expect(reframe(wide, { aspect_ratio: '9:16' })).toMatchObject({ width: 406, height: 720, filters: ['crop=406:720:437:0', 'scale=406:720:flags=lanczos', 'setsar=1', 'format=yuv420p'] })
    expect(reframe(wide, { aspect_ratio: '1:1', focus: 'right' }).filters[0]).toBe('crop=720:720:560:0')
    expect(reframe(wide, { aspect_ratio: '1:1', fit: 'pad', width: 480 })).toMatchObject({ width: 480, height: 480 })
    expect(reframe(wide, { aspect_ratio: '16:9' }).filters).toHaveLength(3)
    expect(reframe(wide, { height: 360 })).toMatchObject({ width: 640, height: 360 })
    // The other side comes from the shape asked for, not from a crop that was rounded to even sides.
    expect(reframe({ width: 768, height: 432 }, { aspect_ratio: '9:16', height: 640 })).toMatchObject({ width: 360, height: 640 })
    expect(() => reframe(wide, { aspect_ratio: 'tall' })).toThrow(/not a shape/)
  })

  it('reads captions from an SRT file, without its markup', () => {
    expect(parseSrt('\uFEFF1\r\n00:00:00,500 --> 00:00:02,000\r\nHello <i>there</i>\r\n\r\n2\r\n00:01:02.5 --> 00:01:04,000\r\nTwo\r\nlines\r\n\r\nnot a caption\r\n')).toEqual([
      { text: 'Hello there', start: 0.5, end: 2 },
      { text: 'Two\nlines', start: 62.5, end: 64 },
    ])
  })

  it('gives each caption an end, and drops the ones outside the video', () => {
    expect(timed([{ text: 'Title' }], 5)).toEqual([{ text: 'Title', start: 0, end: 5 }])
    expect(timed([{ text: 'One' }, { text: 'Two', start: 2 }, { text: 'Three', start: 4, end: 9 }, { text: 'Late', start: 7 }], 5)).toEqual([
      { text: 'One', start: 0, end: 2 },
      { text: 'Two', start: 2, end: 4 },
      { text: 'Three', start: 4, end: 5 },
    ])
  })

  it('writes words into the subtitle file so that nothing in them is a command', () => {
    const file = assFile({ width: 1280, height: 720 }, [{ text: 'Ant {\\an8}\nsays', start: 1, end: 62.5 }], 'top', 'large')
    expect(file).toContain('Dialogue: 0,0:00:01.00,0:01:02.50,Default,,0,0,0,,Ant (⧵an8)\\Nsays')
    expect(file).toMatch(/Style: Default,Arial,72,.*,8,77,77,43,1/)
  })

  it('knows a sound file by its first bytes', () => {
    expect(soundContainerOf(readFileSync(MP3).subarray(0, 12))).toBe('mp3')
    expect(soundContainerOf(readFileSync(WAV).subarray(0, 12))).toBe('wav')
    expect(soundContainerOf(readFileSync(SOUND).subarray(0, 12))).toBe('mov')
    expect(soundContainerOf(new TextEncoder().encode('#EXTM3U\nhttp://x/\n'))).toBeNull()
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
  const bench = createBench({ output })
  const finish = createFinish(bench)

  it('puts a sound file under a silent video, as long as the video', async () => {
    const answer = await finish.setSound({ video_path: SILENT, audio_path: WAV })
    expect(answer).toMatchObject({ ok: true, seconds: 2, sound: 'voice-3s.wav' })
    const made = await read(answer.file)
    // The picture is copied, not encoded again.
    expect(made).toMatchObject({ container: 'MP4', videoCodec: 'avc', frames: 48, audioTracks: 1 })
    expect(made.bytes).toBeGreaterThan(statSync(SILENT).size)
  })

  it('mixes, mutes and turns the volume down', async () => {
    expect(await read((await finish.setSound({ video_path: SOUND, audio_path: MP3, mode: 'mix', audio_volume: 0.2, audio_start: 0.5, loop: true })).file)).toMatchObject({ frames: 48, audioTracks: 1 })
    expect(await read((await finish.setSound({ video_path: SOUND, mute: true })).file)).toMatchObject({ frames: 48, audioTracks: 0 })
    expect(await finish.setSound({ video_path: SOUND, volume: 0.5 })).toMatchObject({ ok: true })
    expect((await finish.setSound({ video_path: SILENT, volume: 0.5 })).reason).toMatch(/no sound to change/)
    expect((await finish.setSound({ video_path: SILENT })).reason).toMatch(/audio_path.*"volume".*"mute"/)
    expect((await finish.setSound({ video_path: SILENT, audio_path: SILENT })).reason).toMatch(/no sound that could be read/)
    const script = join(folder(), 'song.mp3')
    writeFileSync(script, '#EXTM3U\nfile:///etc/passwd\n')
    expect((await finish.setSound({ video_path: SILENT, audio_path: script })).reason).toMatch(/not a sound file/)
  })

  it('saves the last frame, and any other, as a picture a video can start from', async () => {
    const last = await finish.grabFrame({ video_path: SILENT, last: true })
    expect(last).toMatchObject({ ok: true, frame: 'the last one', size: '160x90' })
    expect(sniffImage(readFileSync(last.file as string))).toBe('image/jpeg')
    const first = await finish.grabFrame({ video_path: SILENT, at: 0.5, format: 'png' })
    expect(sniffImage(readFileSync(first.file as string))).toBe('image/png')
    // A time on the last frame is the last frame.
    expect(await finish.grabFrame({ video_path: SILENT, at: 2 })).toMatchObject({ ok: true, frame: 'the last one' })
    expect((await finish.grabFrame({ video_path: SILENT, at: 30 })).reason).toMatch(/no frame at 30 s/)
  })

  it('plays faster, slower and backwards, with the sound following', async () => {
    const fast = await finish.changeSpeed({ video_path: SOUND, speed: 2 })
    expect(fast).toMatchObject({ ok: true, seconds: 1, was_seconds: 2, sound: true })
    expect(await read(fast.file)).toMatchObject({ frames: 24, audioTracks: 1 })
    const slow = await finish.changeSpeed({ video_path: SILENT, speed: 0.5, reverse: true })
    expect(await read(slow.file)).toMatchObject({ frames: 96, audioTracks: 0 })
    expect((await finish.changeSpeed({ video_path: SILENT })).reason).toMatch(/"speed".*"reverse"/)
  })

  it('crops to a shape, resizes, and holds a file under a size', async () => {
    const tall = await finish.resizeVideo({ video_path: SOUND, aspect_ratio: '9:16' })
    expect(tall).toMatchObject({ ok: true, size: '50x90', was_size: '160x90' })
    expect(await read(tall.file)).toMatchObject({ width: 50, height: 90, frames: 48, audioTracks: 1 })
    const big = await finish.resizeVideo({ video_path: SILENT, width: 320 })
    expect(await read(big.file)).toMatchObject({ width: 320, height: 180 })
    const small = await finish.resizeVideo({ video_path: big.file as string, max_megabytes: 0.03 })
    expect(small.ok).toBe(true)
    expect(statSync(small.file as string).size).toBeLessThanOrEqual(30_000)
    expect(await finish.resizeVideo({ video_path: SILENT, max_megabytes: 5 })).toMatchObject({ ok: true, file: SILENT })
    expect((await finish.resizeVideo({ video_path: SILENT })).reason).toMatch(/aspect_ratio/)
  })

  it('draws captions, typed or from a file', async () => {
    const titled = await finish.addCaptions({ video_path: SOUND, captions: [{ text: 'THE COLONY' }, { text: 'gone', start: 9 }], position: 'center', size: 'large' })
    expect(titled).toMatchObject({ ok: true, captions: 1, left_out: expect.stringMatching(/^1 /) })
    expect(await read(titled.file)).toMatchObject({ frames: 48, audioTracks: 1 })
    const srt = join(folder(), "it's.srt")
    writeFileSync(srt, '1\n00:00:00,000 --> 00:00:01,000\nHello\n')
    expect(await finish.addCaptions({ video_path: SILENT, srt_path: srt })).toMatchObject({ ok: true, captions: 1 })
    expect((await finish.addCaptions({ video_path: SILENT })).reason).toMatch(/"captions"/)
    expect((await finish.addCaptions({ video_path: SILENT, srt_path: SILENT })).reason).toMatch(/No captions were found/)
  })

  it('makes a GIF of a stretch', async () => {
    const answer = await finish.makeGif({ video_path: SILENT, start: 0.5, end: 1.5, width: 80, fps: 10 })
    expect(answer).toMatchObject({ ok: true, seconds: 1, width: 80, frames_a_second: 10 })
    expect(sniffImage(readFileSync(answer.file as string))).toBe('image/gif')
  })

  it('dissolves one clip into the next when asked', async () => {
    const cuts = createCuts(bench)
    const answer = await cuts.joinVideos({ clips: [{ video_path: SILENT }, { video_path: SOUND }, { video_path: SILENT }], crossfade: 0.5 })
    expect(answer).toMatchObject({ ok: true, seconds: 5, sound: true })
    const made = await read(answer.file)
    expect(made).toMatchObject({ frames: 120, audioTracks: 1 })
    expect((await cuts.joinVideos({ clips: [{ video_path: SILENT }, { video_path: SILENT, end: 1 }], crossfade: 0.5 })).reason).toMatch(/longer than 1 s/)
  })
})
