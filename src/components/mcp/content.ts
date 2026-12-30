/** The MCP page's words: what the server offers an agent, how to connect one, and the example the page opens on. */

export interface AgentTool {
  /** The name an agent calls. The same names the server registers (`mcp/src/server.ts`). */
  name: string
  title: string
  text: string
  /** True for a tool that can spend from the agent's deposit. */
  paid: boolean
}

export const AGENT_TOOLS: readonly AgentTool[] = [
  { name: 'list_models', title: 'List models and prices', text: 'Every image and video model on the network right now, cheapest first, with what each one takes.', paid: false },
  { name: 'generate_image', title: 'Generate images', text: 'One to four pictures from a prompt, with reference pictures where the model takes them.', paid: true },
  { name: 'generate_video', title: 'Start a video', text: 'A video from a prompt, a first frame or reference pictures.', paid: true },
  { name: 'edit_video', title: 'Edit a video', text: 'Change an MP4 by a prompt, extend it, upscale it or lip sync it to a sound file.', paid: true },
  { name: 'check_video', title: 'Wait for the video', text: 'Waits for the video in progress and saves it when the seller delivers it.', paid: false },
  { name: 'forget_video', title: 'Forget the video job', text: 'Drops a job that is stuck, so another can start. Asks for your agreement first.', paid: false },
  { name: 'trim_video', title: 'Trim a video', text: 'Keeps one stretch of a video. Made on your machine with ffmpeg, so it costs nothing.', paid: false },
  { name: 'cut_video', title: 'Cut parts out', text: 'Takes stretches out of a video and joins what is left. Free, on your machine.', paid: false },
  { name: 'join_videos', title: 'Join videos', text: 'Joins clips, or stretches of them, into one file in the order you give, with a hard cut or a crossfade. Free, on your machine.', paid: false },
  { name: 'set_sound', title: 'Add, replace or mute sound', text: 'Puts music or a voice under a video, mixes it with the video’s own sound, changes the volume or mutes it. Free, on your machine.', paid: false },
  { name: 'grab_frame', title: 'Save a frame as a picture', text: 'Saves any frame as a picture. The last one can start the next video, which is how shots are chained. Free, on your machine.', paid: false },
  { name: 'change_speed', title: 'Change speed or reverse', text: 'Plays a video faster, slower or backwards. Free, on your machine.', paid: false },
  { name: 'resize_video', title: 'Crop, resize or shrink', text: 'Turns 16:9 into 9:16 or square, changes the size, or brings a file under a size. Free, on your machine.', paid: false },
  { name: 'add_captions', title: 'Add a title or captions', text: 'Draws a title or timed captions onto a video, typed or from an SRT file. Free, on your machine.', paid: false },
  { name: 'make_gif', title: 'Make a GIF', text: 'Saves a stretch of a video as a looping GIF. Free, on your machine.', paid: false },
  { name: 'wallet', title: 'Wallet and limits', text: 'The agent’s deposit, its spending limits, what it spent today and where its files are.', paid: false },
]

/** Stands in for the folder the studio was cloned into. `pnpm mcp config` prints the same lines with the real path. */
export const ENTRY_PATH = '/path/to/antseed-studio/mcp/bin/antseed-studio-mcp.mjs'

export type AgentClient = 'openclaw' | 'hermes' | 'cursor' | 'prompt' | 'other'

export interface SetupStep {
  title: string
  text: string
  /** Lines to copy under the step, or null. */
  code: string | null
}

export interface ClientSetup {
  value: AgentClient
  /** The word on the tab. */
  label: string
  /** The name in the headline: "from OPENCLAW". */
  name: string
  steps: readonly SetupStep[]
  /** The page's one main button for this client: what it says, and what it copies. */
  action: { label: string; copies: string }
}

const INSTALL = 'pnpm install && pnpm relay:install && pnpm mcp:install'

const INSTALL_STEP: SetupStep = { title: 'Install the server', text: 'In the studio’s folder, once', code: INSTALL }
const FUND_STEP: SetupStep = { title: 'Fund the agent and ask', text: 'Open the link it prints, deposit a little USDC on Base, then ask for a picture', code: 'pnpm mcp fund 0xYourWalletAddress' }

/** What a coding agent is told to do the whole setup itself. */
export function setupPrompt(): string {
  return [
    'Set up the Antseed Studio MCP server for me so I can make images and videos from here.',
    `1. In the antseed-studio folder, run \`${INSTALL}\`.`,
    '2. Run `pnpm mcp config` and add the server it prints to your own MCP config.',
    '3. Run `pnpm mcp check` and tell me what it says. It pays nothing.',
    '4. Ask me for my wallet address, run `pnpm mcp fund <my wallet address>` and give me the link it prints, so I can fund the agent from my wallet. Never tell me to send USDC to the agent’s own address: it would not reach its deposit.',
    'Tell me when it is ready, and do not start a paid job before I ask for one.',
  ].join('\n')
}

/** One entry for each agent, with the server's path in it. `pnpm mcp config` prints the same with the real path. In a command the path is quoted: a folder with a space in its name is one argument. */
export function clientSetups(entry: string = ENTRY_PATH): readonly ClientSetup[] {
  const json = JSON.stringify({ mcpServers: { 'antseed-studio': { command: 'node', args: [entry] } } }, null, 2)
  const command = (label: string, name: string, value: AgentClient, add: string, where: string): ClientSetup => ({
    value,
    label,
    name,
    steps: [INSTALL_STEP, { title: `Add it to ${label}`, text: where, code: add }, FUND_STEP],
    action: { label: `Copy the command for ${label}`, copies: add },
  })
  return [
    command('OpenClaw', 'OpenClaw', 'openclaw', `openclaw mcp add antseed-studio --command node --arg "${entry}"`, 'One command in a terminal. OpenClaw starts the server itself'),
    {
      value: 'hermes',
      label: 'Hermes',
      name: 'Hermes',
      steps: [INSTALL_STEP, { title: 'Add it to Hermes', text: 'In ~/.hermes/config.yaml, then /reload mcp', code: ['mcp_servers:', '  antseed_studio:', '    command: "node"', `    args: ["${entry}"]`].join('\n') }, FUND_STEP],
      action: { label: 'Copy the config for Hermes', copies: ['mcp_servers:', '  antseed_studio:', '    command: "node"', `    args: ["${entry}"]`].join('\n') },
    },
    {
      value: 'cursor',
      label: 'Cursor',
      name: 'Cursor',
      steps: [INSTALL_STEP, { title: 'Add it to Cursor', text: 'In ~/.cursor/mcp.json', code: json }, FUND_STEP],
      action: { label: 'Copy the config for Cursor', copies: json },
    },
    {
      value: 'prompt',
      label: 'Any agent',
      name: 'your agent',
      steps: [
        { title: 'Send the setup prompt', text: 'Paste it to a coding agent that works in the studio’s folder. It installs the server and adds it to itself', code: setupPrompt() },
        FUND_STEP,
      ],
      action: { label: 'Copy the prompt for your agent', copies: setupPrompt() },
    },
    {
      value: 'other',
      label: 'Other',
      name: 'any MCP client',
      steps: [INSTALL_STEP, { title: 'Add it to your client', text: 'The entry most MCP clients read', code: json }, FUND_STEP],
      action: { label: 'Copy the config', copies: json },
    },
  ]
}

export function isAgentClient(value: string | null): value is AgentClient {
  return clientSetups().some((setup) => setup.value === value)
}

/** One thing to ask for, shown large: its name, a prompt to copy, the tool the agent calls for it and a picture from the studio's own samples. */
export interface Feature {
  value: string
  label: string
  title: string
  prompt: string
  tool: string
  /** A sample from `public/demo/home/`: its still, and its film when it moves. Null for a feature with nothing to picture. */
  picture: { still: string; film: string | null } | null
  /** A picture to sit dimmed behind the answer of a feature with no picture of its own. */
  backdrop?: string
  /** What the agent answers, as an example, for a feature with no picture. */
  answer: readonly string[]
}

export const FEATURES: readonly Feature[] = [
  { value: 'image', label: 'Generate image', title: 'Generate an image', prompt: 'Use Antseed Studio to make a wide picture of a small clay ant in a green neckerchief typing on a laptop under a tree at night, lit by the screen, shallow focus. Use the cheapest model and tell me what it cost.', tool: 'generate_image', picture: { still: '/demo/home/image.jpg', film: null }, answer: [] },
  { value: 'video', label: 'Generate video', title: 'Generate a video', prompt: 'Use Antseed Studio to make a five second video of five ants holding hands on a hilltop above a valley of glowing anthills at night, with the title THE COLONY rising in golden letters. Show me the price before you start.', tool: 'generate_video', picture: { still: '/demo/home/video.jpg', film: '/demo/home/video.mp4' }, answer: [] },
  { value: 'edit', label: 'Edit video', title: 'Edit a video', prompt: 'Use Antseed Studio to relight ~/clips/march.mp4 in teal and violet stage light, as if the ants walked into a concert. Keep the movement and the framing as they are, and save it next to the original.', tool: 'edit_video', picture: { still: '/demo/home/edit.jpg', film: '/demo/home/edit.mp4' }, answer: [] },
  { value: 'models', label: 'Models and prices', title: 'Compare models and prices', prompt: 'Use Antseed Studio to list the video models on the network right now. Give me the three cheapest for a five second clip at 720p, with the seller of each.', tool: 'list_models', backdrop: '/demo/home/video.jpg', picture: null, answer: ['seedance-2-0-text-to-video    0.15 USDC    5 s at 720p', 'wan-2-6-text-to-video         0.21 USDC    5 s at 720p', 'kling-3-0-text-to-video       0.28 USDC    5 s at 720p'] },
  { value: 'wallet', label: 'Wallet', title: 'Check the wallet', prompt: 'Use Antseed Studio to tell me what is left in your deposit, what you spent in the last 24 hours and where you saved the files.', tool: 'wallet', backdrop: '/demo/formula/shot.jpg', picture: null, answer: ['deposit          3.40 USDC', 'spent in 24 h    1.60 of 5.00 USDC', 'limit per job    1.00 USDC', 'results          ~/antseed-studio'] },
]

/** A prompt to copy and try, grouped by what it is for, with a sample from the studio or an example answer to picture it. */
export interface Recipe {
  title: string
  prompt: string
  tools: readonly string[]
  /** A sample under `public/demo/`: its still, and its film when it moves. Null for a prompt with nothing to picture. */
  picture: { still: string; film: string | null } | null
  /** What the agent answers, as an example, for a prompt with no picture. */
  answer: readonly string[]
}

const still = (path: string) => ({ still: `/demo/${path}.jpg`, film: null })
const film = (path: string) => ({ still: `/demo/${path}.jpg`, film: `/demo/${path}.mp4` })

export const RECIPE_GROUPS: readonly { value: string; label: string; recipes: readonly Recipe[] }[] = [
  {
    value: 'pictures',
    label: 'Pictures',
    recipes: [
      { title: 'A character sheet', prompt: 'Use Antseed Studio to make a turnaround sheet of a small clay ant in a green neckerchief: front, side and back, then four expressions, on a plain background.', tools: ['generate_image'], picture: still('formula/sheet'), answer: [] },
      { title: 'The same scene somewhere else', prompt: 'Use Antseed Studio to remake ~/shots/ant-desk.jpg in a frosty field at dawn. Keep the ant and the desk as they are. Choose a model that takes a reference picture.', tools: ['list_models', 'generate_image'], picture: still('tools/location'), answer: [] },
      { title: 'A cast for a story', prompt: 'Use Antseed Studio to make one picture of four clay ants side by side on a plain background: one in glasses and a hoodie, one in a red beanie, one in a blue scarf, one lifting a small computer over its head.', tools: ['generate_image'], picture: still('formula/crew'), answer: [] },
    ],
  },
  {
    value: 'video',
    label: 'Video',
    recipes: [
      { title: 'A slow push in', prompt: 'Use Antseed Studio to make a five second video of an ant typing at a desk under a tree root at night, lit by the laptop, slow push in. Wait for it and give me the file.', tools: ['generate_video', 'check_video'], picture: film('tools/camera'), answer: [] },
      { title: 'A picture that moves', prompt: 'Use Antseed Studio to make a picture of a tiny ant standing before a huge gate with light pouring through the gap, then turn it into a five second video that starts on that picture.', tools: ['generate_image', 'generate_video', 'check_video'], picture: still('formula/shot'), answer: [] },
      { title: 'The same shot on two models', prompt: 'Use Antseed Studio to make the same five second shot, ants marching in line with small computers on their heads, on the two cheapest models. One after the other. Tell me which cost what.', tools: ['list_models', 'generate_video', 'check_video'], picture: film('tools/angle'), answer: [] },
    ],
  },
  {
    value: 'editing',
    label: 'Editing',
    recipes: [
      { title: 'Relight a clip', prompt: 'Use Antseed Studio to change ~/clips/valley.mp4 from night to a warm sunset. Keep everything else as it is.', tools: ['edit_video', 'check_video'], picture: film('tools/relight'), answer: [] },
      { title: 'Upscale a clip', prompt: 'Use Antseed Studio to upscale ~/clips/old-footage.mp4 two times and tell me the price before you start.', tools: ['list_models', 'edit_video', 'check_video'], picture: film('tools/upscale'), answer: [] },
      { title: 'Carry a shot on', prompt: 'Use Antseed Studio to extend ~/clips/burrow.mp4 by five seconds: a hand reaches up out of the glowing hole beside the ant.', tools: ['edit_video', 'check_video'], picture: film('tools/extend'), answer: [] },
    ],
  },
  {
    value: 'cutting',
    label: 'Cutting',
    recipes: [
      { title: 'Trim a clip', prompt: 'Use Antseed Studio to keep only seconds 2 to 6 of ~/clips/march.mp4 and tell me where the new file is.', tools: ['trim_video'], picture: null, answer: ['kept      2.0 to 6.0 s', 'length    4 s', 'cost      nothing, made on this machine'] },
      { title: 'Cut out the slow part', prompt: 'Use Antseed Studio to take seconds 3 to 5 out of ~/clips/valley.mp4 and join what is left. Leave the original as it is.', tools: ['cut_video'], picture: null, answer: ['removed   3.0 to 5.0 s', 'length    8 s, was 10 s', 'cost      nothing, made on this machine'] },
      { title: 'Join shots into one film', prompt: 'Use Antseed Studio to join ~/clips/gate.mp4, the first three seconds of ~/clips/march.mp4 and ~/clips/burrow.mp4 into one video, in that order, with a half second crossfade between them.', tools: ['join_videos'], picture: null, answer: ['gate.mp4      5 s', 'march.mp4     0 to 3 s', 'burrow.mp4    5 s', 'one file      12 s, cost nothing'] },
      { title: 'A scene in three shots', prompt: 'Use Antseed Studio to make a five second video of an ant walking up to a huge gate. Save its last frame, start a second video from it where the gate opens, then a third the same way where the ant walks in. Join the three into one file.', tools: ['generate_video', 'check_video', 'grab_frame', 'join_videos'], picture: null, answer: ['shot 1    5 s    0.15 USDC', 'shot 2    5 s    0.15 USDC', 'shot 3    5 s    0.15 USDC', 'joined    15 s   cost nothing'] },
      { title: 'Slow motion, then backwards', prompt: 'Use Antseed Studio to play ~/clips/jump.mp4 at half speed, then make a second file of it playing backwards.', tools: ['change_speed'], picture: null, answer: ['half speed    10 s, was 5 s', 'reversed      5 s', 'cost          nothing, made on this machine'] },
      { title: 'A GIF to share', prompt: 'Use Antseed Studio to make a GIF of the first three seconds of ~/clips/march.mp4, 480 wide.', tools: ['make_gif'], picture: null, answer: ['length    3 s at 12 frames a second', 'width     480', 'size      1.8 MB, cost nothing'] },
    ],
  },
  {
    value: 'finishing',
    label: 'Finishing',
    recipes: [
      { title: 'Music under a clip', prompt: 'Use Antseed Studio to put ~/music/theme.mp3 under ~/clips/valley.mp4 at a fifth of its volume, over the sound the video already has. Repeat it if it is too short.', tools: ['set_sound'], picture: null, answer: ['sound     theme.mp3 mixed with the video’s own', 'length    10 s', 'cost      nothing, made on this machine'] },
      { title: 'Upright for a phone', prompt: 'Use Antseed Studio to turn ~/clips/march.mp4 into a 9:16 video for a phone, keeping the middle of the picture, and keep the file under 20 MB.', tools: ['resize_video'], picture: null, answer: ['shape     9:16, was 16:9', 'size      608x1080', 'file      6.4 MB, cost nothing'] },
      { title: 'A title and captions', prompt: 'Use Antseed Studio to write THE COLONY large in the middle of ~/clips/hilltop.mp4 for its first two seconds, then “Five ants. One hill.” at the bottom until the end.', tools: ['add_captions'], picture: null, answer: ['captions    2', 'length      5 s', 'cost        nothing, made on this machine'] },
    ],
  },
  {
    value: 'money',
    label: 'Money',
    recipes: [
      { title: 'Price it before paying', prompt: 'Use Antseed Studio to tell me what a ten second video at 720p would cost on each model. Make nothing.', tools: ['list_models'], picture: null, answer: ['seedance-2-0    0.30 USDC', 'wan-2-6         0.42 USDC', 'kling-3-0       0.56 USDC'] },
      { title: 'A day’s account', prompt: 'Use Antseed Studio to tell me what you spent in the last 24 hours, on what, and what is left in the deposit.', tools: ['wallet'], picture: null, answer: ['2 videos        0.30 USDC', '6 pictures      0.18 USDC', 'deposit left    4.52 USDC'] },
      { title: 'A budget for the job', prompt: 'Use Antseed Studio for the pictures in this task, and stop to ask me once you have spent 50 cents.', tools: ['wallet', 'generate_image'], picture: null, answer: ['spent so far    0.48 USDC', 'next picture    0.03 USDC', 'asking before going over 0.50'] },
    ],
  },
]

/** One turn of the example the page opens on: the person, a tool call and what came back, or the agent's answer. */
export type ExampleTurn =
  | { who: 'you' | 'agent'; text: string }
  | { who: 'tool'; name: string; asks: string; answers: string }

/** A made-up exchange in the server's own answer shapes. The model, the price and the file are examples. */
export const EXAMPLE: readonly ExampleTurn[] = [
  { who: 'you', text: 'Make a five second teaser of an ant carrying a leaf. Keep it under 20 cents.' },
  { who: 'tool', name: 'list_models', asks: 'kind: video', answers: 'seedance-2-0-text-to-video · 0.15 USDC for 5 s at 480p' },
  { who: 'tool', name: 'generate_video', asks: 'seconds: 5, resolution: 480p', answers: 'started · 0.15 USDC' },
  { who: 'tool', name: 'check_video', asks: 'wait_seconds: 45', answers: 'delivered · ~/antseed-studio/ant-carrying-a-leaf.mp4' },
  { who: 'agent', text: 'Done. It cost 0.15 USDC. 4.85 of today’s 5.00 is left.' },
]
