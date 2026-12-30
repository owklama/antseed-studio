/** The tools as an agent sees them: names, what each is for, and what it takes. What they do is in `studio.ts`. */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { reasonOf } from '../../src/lib/errors.ts'
import type { Cuts } from './cuts.ts'
import type { Finish } from './finish.ts'
import type { Answer, Studio } from './studio.ts'

export const SERVER_NAME = 'antseed-studio'

export const INSTRUCTIONS = [
  'Antseed Studio makes images and video on the Antseed peer-to-peer network. Each request is paid in USDC on Base, straight to the seller that makes it, from a deposit that belongs to this agent alone.',
  'Every result is saved as a file on this machine and its full path is returned. Every answer says what it cost and what is left.',
  'Spending is limited for one job and for one day. A request above a limit is refused before it is sent; no tool changes the limits.',
  'Call list_models first to see what is offered and at what price. A video is started with generate_video or edit_video and fetched with check_video; one video is made at a time.',
  'When the deposit is too low, say so to the person and pass on the steps the answer gives. Do not retry.',
  'The other tools (trim_video, cut_video, join_videos, set_sound, grab_frame, change_speed, resize_video, add_captions, make_gif) work on files already on this machine, with ffmpeg. They cost nothing, need no deposit and leave the original files as they are. Each saves a new file and answers its path, which the next tool can take. Most encode the video again, which takes about a fifth of the length of the video: seconds for a clip, minutes for a long film.',
  'To make a sequence of shots: generate a video, grab_frame its last frame, start the next video from that picture, then join_videos.',
].join('\n')

function reply(answer: Answer) {
  const { ok, ...rest } = answer
  return { content: [{ type: 'text' as const, text: JSON.stringify(rest, null, 2) }], ...(ok ? {} : { isError: true }) }
}

/** Runs one tool. Whatever goes wrong comes back as a readable refusal, never as a broken connection. */
async function answering(work: () => Promise<Answer>) {
  try {
    return reply(await work())
  } catch (cause) {
    return reply({ ok: false, reason: reasonOf(cause) })
  }
}

const path = (what: string) => z.string().describe(`Full path of ${what} on this machine`)
const model = z.string().optional().describe('A model id from list_models. Left out: the cheapest model that can do this')
const seller = z.string().optional().describe('A seller name from list_models, to choose between sellers of one model')

/** The edits made on this machine: they are kept apart from the studio, which needs the network. */
export type Local = Cuts & Finish

export function createServer(studio: Studio, local: Local, version: string): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version }, { instructions: INSTRUCTIONS })

  server.registerTool(
    'list_models',
    {
      title: 'List models and prices',
      description: 'The image and video models sellers offer right now, cheapest first, each with its price and what it takes. Costs nothing.',
      inputSchema: {
        kind: z.enum(['image', 'video']).optional().describe('Only pictures, or only video'),
        search: z.string().optional().describe('Keep rows whose model, seller or use contains this'),
        limit: z.number().int().min(1).max(200).optional().describe('Rows to return. 40 when left out'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    (args) => answering(() => studio.listModels(args)),
  )

  server.registerTool(
    'generate_image',
    {
      title: 'Generate images',
      description: 'Makes one to four pictures from a prompt and saves them as files. Paid from the agent deposit: the answer says what was charged. Refused before sending when it would pass a spending limit.',
      inputSchema: {
        prompt: z.string().min(1).describe('What the picture shows'),
        model,
        seller,
        size: z.string().optional().describe('A size such as 1024x1024, or a shape such as 16:9, from the model\'s sizes. Above 1024 on the long side needs accept_large_picture_risk'),
        count: z.number().int().min(1).max(4).optional().describe('How many pictures. Each is paid for. 1 when left out'),
        reference_image_paths: z.array(path('a picture to work from')).max(4).optional().describe('Only for a model that lists reference_pictures'),
        accept_large_picture_risk: z.boolean().optional().describe('Allow a model whose answer may be too large to arrive while still being charged'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    (args) => answering(() => studio.generateImage(args)),
  )

  const videoShape = {
    model,
    seller,
    seconds: z.number().int().min(1).optional().describe('Length in whole seconds, one of the model\'s. The shortest when left out'),
    resolution: z.string().optional().describe('One of the model\'s resolutions. The cheapest when left out'),
    aspect_ratio: z.string().optional().describe('Such as 16:9, one of the model\'s aspect_ratios'),
    silent: z.boolean().optional().describe('Ask for no sound, on a model that makes sound'),
  }

  server.registerTool(
    'generate_video',
    {
      title: 'Start a video',
      description: 'Starts one video from a prompt, optionally from a first frame or reference pictures. Answers at once with the job and its price; call check_video to wait for the file. Charged when delivered. One video at a time.',
      inputSchema: {
        prompt: z.string().min(1).describe('What happens in the video'),
        ...videoShape,
        first_frame_path: path('the picture the video starts from').optional(),
        last_frame_path: path('the picture the video ends on').optional(),
        reference_image_paths: z.array(path('a picture that guides the video')).max(30).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    (args) => answering(() => studio.generateVideo(args)),
  )

  server.registerTool(
    'edit_video',
    {
      title: 'Start a video edit',
      description: 'Starts one job on an existing MP4 (H.264 or H.265, under 24 MB): change it by a prompt, extend it, upscale it, or lip sync it to a sound file. Paid by the length of the video. Call check_video to wait for the file.',
      inputSchema: {
        video_path: path('the MP4 to work on').optional(),
        change: z.enum(['edit', 'extend', 'upscale', 'lipsync']).optional().describe('What to do with it. edit when left out'),
        prompt: z.string().optional().describe('The change to make, or what happens next. Not used by upscale'),
        ...videoShape,
        audio_path: path('the MP3 or WAV to follow, for lipsync').optional(),
        first_frame_path: path('a picture of who speaks, for a lipsync model that starts from a picture').optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    (args) => answering(() => studio.editVideo(args)),
  )

  server.registerTool(
    'check_video',
    {
      title: 'Wait for the video',
      description: 'Waits for the video that was started, and saves it when it is ready. Answers in_progress when it is not ready within the wait: call again.',
      inputSchema: { wait_seconds: z.number().int().min(0).max(600).optional().describe('How long to wait before answering. 45 when left out; keep it under the client\'s tool timeout') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    (args) => answering(() => studio.checkVideo(args)),
  )

  server.registerTool(
    'forget_video',
    {
      title: 'Forget the video job',
      description: 'Drops the video job in progress, or clears a request that got no answer, so another video can be started. A forgotten video can never be fetched. Only with the person\'s agreement.',
      inputSchema: { confirm: z.boolean().optional().describe('True once the person has agreed') },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    (args) => answering(() => studio.forgetVideo(args)),
  )

  const from = z.number().min(0).optional()
  const onThisMachine = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }

  server.registerTool(
    'trim_video',
    {
      title: 'Trim a video',
      description: 'Keeps one stretch of a video and saves it as a new MP4. Runs on this machine with ffmpeg: costs nothing, and the original is left as it is.',
      inputSchema: {
        video_path: path('the video to trim (MP4, MOV, WebM or MKV)'),
        start: from.describe('Where the kept stretch starts, in seconds. The start of the video when left out'),
        end: from.describe('Where it ends, in seconds. The end of the video when left out'),
      },
      annotations: onThisMachine,
    },
    (args) => answering(() => local.trimVideo(args)),
  )

  server.registerTool(
    'cut_video',
    {
      title: 'Cut parts out of a video',
      description: 'Takes one or more stretches out of a video and joins what is left into a new MP4. Runs on this machine with ffmpeg: costs nothing, and the original is left as it is.',
      inputSchema: {
        video_path: path('the video to cut (MP4, MOV, WebM or MKV)'),
        remove: z
          .array(z.object({ start: z.number().min(0).describe('Where the removed stretch starts, in seconds'), end: z.number().min(0).describe('Where it ends, in seconds') }))
          .min(1)
          .max(20)
          .describe('The stretches to take out'),
      },
      annotations: onThisMachine,
    },
    (args) => answering(() => local.cutVideo(args)),
  )

  server.registerTool(
    'join_videos',
    {
      title: 'Join videos',
      description: 'Joins two or more clips, in the order given, into one MP4, with a hard cut or a crossfade between them. Each clip can be given whole or as one stretch of it. The first clip sets the frame size and frame rate; a clip of another shape is fitted inside with black bars. Runs on this machine with ffmpeg: costs nothing.',
      inputSchema: {
        clips: z
          .array(
            z.object({
              video_path: path('a clip (MP4, MOV, WebM or MKV)'),
              start: from.describe('Use the clip from here, in seconds. Its start when left out'),
              end: from.describe('Use the clip up to here, in seconds. Its end when left out'),
            }),
          )
          .min(2)
          .max(40)
          .describe('The clips, first to last. The same file can be given more than once'),
        crossfade: z.number().min(0).max(5).optional().describe('Seconds over which each clip dissolves into the next, picture and sound. A hard cut when left out. Every clip must be longer than twice this'),
      },
      annotations: onThisMachine,
    },
    (args) => answering(() => local.joinVideos(args)),
  )

  const video = path('the video (MP4, MOV, WebM or MKV)')

  server.registerTool(
    'set_sound',
    {
      title: 'Add, replace or mute sound',
      description: 'Puts a music or voice file under a video, mixes it with the video\'s own sound, changes the volume, or mutes it. The result is as long as the video. Runs on this machine with ffmpeg: costs nothing.',
      inputSchema: {
        video_path: video,
        audio_path: path('the sound to add: an MP3, WAV, M4A, FLAC or OGG file, or a video whose sound is used').optional(),
        mode: z.enum(['replace', 'mix']).optional().describe('replace: only the added sound is heard. mix: it plays over the video\'s own sound. replace when left out'),
        mute: z.boolean().optional().describe('Take all sound away. Not with audio_path'),
        volume: z.number().min(0).max(4).optional().describe('Volume of the video\'s own sound: 1 is as it is, 0.5 half, 2 double'),
        audio_volume: z.number().min(0).max(4).optional().describe('Volume of the added sound, the same way. For music under a voice, about 0.2'),
        audio_start: from.describe('Where in the video the added sound starts, in seconds. At its start when left out'),
        loop: z.boolean().optional().describe('Repeat the added sound until the video ends'),
      },
      annotations: onThisMachine,
    },
    (args) => answering(() => local.setSound(args)),
  )

  server.registerTool(
    'grab_frame',
    {
      title: 'Save a frame as a picture',
      description: 'Saves one frame of a video as a picture. The last frame can start the next video (first_frame_path of generate_video), which is how shots are chained. Runs on this machine with ffmpeg: costs nothing.',
      inputSchema: {
        video_path: video,
        at: from.describe('The time of the frame, in seconds. The first frame when left out'),
        last: z.boolean().optional().describe('The last frame of the video. Not with "at"'),
        format: z.enum(['jpg', 'png']).optional().describe('jpg when left out'),
      },
      annotations: onThisMachine,
    },
    (args) => answering(() => local.grabFrame(args)),
  )

  server.registerTool(
    'change_speed',
    {
      title: 'Change speed or reverse',
      description: 'Plays a video faster, slower or backwards, and saves it as a new MP4. Its sound follows at the same pitch. Slow motion repeats frames; it does not invent new ones. Runs on this machine with ffmpeg: costs nothing.',
      inputSchema: {
        video_path: video,
        speed: z.number().min(0.1).max(10).optional().describe('2 is twice as fast, 0.5 is half speed. 1 when left out'),
        reverse: z.boolean().optional().describe('Play it backwards. For short clips: the whole video is held in memory'),
      },
      annotations: onThisMachine,
    },
    (args) => answering(() => local.changeSpeed(args)),
  )

  server.registerTool(
    'resize_video',
    {
      title: 'Crop, resize or shrink a video',
      description: 'Brings a video to another shape (16:9 to 9:16 or square, by cropping or with black bars), another size, or a smaller file, and saves it as a new MP4. edit_video takes files under 24 MB: max_megabytes gets one there. Runs on this machine with ffmpeg: costs nothing.',
      inputSchema: {
        video_path: video,
        aspect_ratio: z.string().optional().describe('The shape to end at, such as 9:16, 1:1, 4:5 or 16:9'),
        fit: z.enum(['crop', 'pad']).optional().describe('crop: cut away what is outside the shape. pad: keep everything and add black bars. crop when left out'),
        focus: z.enum(['center', 'left', 'right', 'top', 'bottom']).optional().describe('The part a crop keeps. center when left out'),
        width: z.number().int().min(16).max(7680).optional().describe('Width in pixels. With no height, the height follows the shape'),
        height: z.number().int().min(16).max(4320).optional().describe('Height in pixels. With no width, the width follows the shape'),
        max_megabytes: z.number().min(0.1).max(4000).optional().describe('The largest file to end with, in MB. The picture quality is lowered to fit'),
      },
      annotations: onThisMachine,
    },
    (args) => answering(() => local.resizeVideo(args)),
  )

  server.registerTool(
    'add_captions',
    {
      title: 'Add a title or captions',
      description: 'Draws words onto a video, white with a dark edge: a title, or captions with their times, typed here or read from an SRT file. Saves a new MP4. Runs on this machine with ffmpeg: costs nothing.',
      inputSchema: {
        video_path: video,
        captions: z
          .array(
            z.object({
              text: z.string().min(1).max(500).describe('The words. A new line in them is kept'),
              start: from.describe('When they appear, in seconds. From the start when left out'),
              end: from.describe('When they go. Left out: when the next caption appears, or at the end of the video'),
            }),
          )
          .min(1)
          .max(500)
          .optional()
          .describe('The captions. One caption with no times is a title over the whole video'),
        srt_path: path('an SRT subtitle file, instead of "captions"').optional(),
        position: z.enum(['bottom', 'top', 'center']).optional().describe('bottom when left out'),
        size: z.enum(['small', 'medium', 'large']).optional().describe('medium when left out. large suits a title'),
      },
      annotations: onThisMachine,
    },
    (args) => answering(() => local.addCaptions(args)),
  )

  server.registerTool(
    'make_gif',
    {
      title: 'Make a GIF',
      description: 'Saves a stretch of a video, 30 seconds at most, as a looping GIF. Runs on this machine with ffmpeg: costs nothing.',
      inputSchema: {
        video_path: video,
        start: from.describe('Where the GIF starts, in seconds. The start of the video when left out'),
        end: from.describe('Where it ends, in seconds. The end of the video when left out'),
        width: z.number().int().min(32).max(1280).optional().describe('Width in pixels. 480 when left out'),
        fps: z.number().int().min(1).max(30).optional().describe('Frames a second. 12 when left out; more makes a larger file'),
      },
      annotations: onThisMachine,
    },
    (args) => answering(() => local.makeGif(args)),
  )

  server.registerTool(
    'wallet',
    {
      title: 'Agent wallet and limits',
      description: 'The agent\'s own deposit: its address, what is free to spend, the spending limits, what was spent in the last 24 hours, where results are saved, and how the person adds funds. Costs nothing.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    () => answering(() => studio.wallet()),
  )

  return server
}
