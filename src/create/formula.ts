/*
  The example flow on the Video page: the nine steps behind the studio's own
  example film, each with the words to type. Only words and where they go;
  the page draws them.

  In a prompt, [[double brackets]] mark the words that carry the look. They
  are highlighted on the page and left out of what is typed.
*/

/** Where a step's work is done, and so where its button leads. */
export type FormulaPlace = 'image' | 'video' | 'studio' | 'assets'

export interface FormulaStep {
  /** The heading, in two lines; the second is set quieter. */
  title: readonly [string, string]
  /** The words to type, with [[marks]] around the ones that carry the look. Null for a step done by hand. */
  prompt: string | null
  /** For a step done by hand: what to do, in one or two sentences. */
  doing: string | null
  place: FormulaPlace
  /** What the step makes, under its picture in the recap. */
  makes: string
}

export const FORMULA: readonly FormulaStep[] = [
  {
    title: ['Start with', 'a character sheet.'],
    prompt:
      'Turn this mascot into a [[Pixar-style]], [[feature-quality 3D film character]]. [[Matte clay skin]], huge white eyes, tiny black pupils. One sheet: front, three-quarter, side and back, plus 4 close-ups: hopeful, shocked, defeated, [[awestruck]]. [[Soft studio light]], plain background.',
    doing: null,
    place: 'image',
    makes: 'Character sheet',
  },
  {
    title: ['Give the hero', 'a crew.'],
    prompt:
      'Four friends of the hero in the same [[Pixar-style 3D]]: same round head, same huge eyes, [[matte clay skin]]. One in glasses and a hoodie. One in a [[chunky knitted]] red hat. A golden one with a blue scarf. A [[dark, sturdy]] one lifting a silver box.',
    doing: null,
    place: 'image',
    makes: 'The crew',
  },
  {
    title: ['Build the sets', 'with nobody in them.'],
    prompt:
      'Empty film set, no characters. One [[colossal steel gate]] over a night valley, [[as tall as a mountain]]. A [[blinding shaft of cold white light]] pours through the gap. [[Extreme low angle, 20mm lens]], [[volumetric mist]]. [[Awe and menace, epic blockbuster scale]]. [[Pixar-style 3D]].',
    doing: null,
    place: 'image',
    makes: 'Empty sets',
  },
  {
    title: ['Add props,', 'if you need them.'],
    prompt:
      'A small plain silver mini computer with one [[glowing lime green light]]. Blank metal, no logo. [[Pixar-style 3D]], [[soft global light]]. Keep it identical in every image.',
    doing: null,
    place: 'image',
    makes: 'Props',
  },
  {
    title: ['Put them together,', 'one still per shot.'],
    prompt:
      '[[Cinematic film still, Pixar-style 3D]]. The hero ant stands before the colossal steel gate. [[Extreme wide, low angle]], from behind. He is tiny, one arm reaching for the doors. Only a [[hair-thin blade of light]] is left. Dust, wind, a long shadow. [[Awe, menace, helplessness]].',
    doing: null,
    place: 'image',
    makes: 'One still per shot',
  },
  {
    title: ['Line up the stills', 'before any video.'],
    prompt: null,
    doing: 'Open Assets and read your stills in order, as shots. Start slow and lonely, then cut faster and faster, like a trailer. Make again any still that breaks the run.',
    place: 'assets',
    makes: 'Storyboard',
  },
  {
    title: ['Now make it move,', 'at the lowest resolution.'],
    prompt:
      'One continuous shot, [[Pixar-style animated blockbuster]]. Camera [[low, 20mm, slowly pushing in]]. 0-2s: the [[immense doors grind shut]], the ant runs for the light. At 2s: [[THE DOORS SLAM]]. A [[violent shockwave of dust]], the camera shakes. Then [[near-total darkness]].',
    doing: null,
    place: 'video',
    makes: 'Draft clips',
  },
  {
    title: ['Edit in Studio,', 'for nothing.'],
    prompt: null,
    doing: 'Open a clip in Studio and trim it to where it should end. Cutting on the timeline is done in your browser, so no seller is paid for it.',
    place: 'studio',
    makes: 'Edit in Studio',
  },
  {
    title: ['Upscale once,', 'at the very end.'],
    prompt: null,
    doing: 'In Studio, use Upscale on the finished clip. Keep the look and the timing exactly the same.',
    place: 'studio',
    makes: 'Upscale',
  },
]

export interface PromptPart {
  text: string
  /** One of the words that carry the look. */
  marked: boolean
}

/** A prompt cut at its [[marks]], for drawing. */
export function promptParts(prompt: string): PromptPart[] {
  return prompt
    .split(/(\[\[.*?\]\])/)
    .filter((piece) => piece !== '')
    .map((piece) => (piece.startsWith('[[') ? { text: piece.slice(2, -2), marked: true } : { text: piece, marked: false }))
}

/** The prompt as it is typed: the marks taken out. */
export function plainPrompt(prompt: string): string {
  return prompt.replace(/\[\[|\]\]/g, '')
}

/** The button under a step: what it says for the place its work is done. */
export function placeAction(place: FormulaPlace, hasPrompt: boolean): string {
  if (place === 'image') return 'Try it on the Image page'
  if (place === 'video') return hasPrompt ? 'Use this prompt here' : 'Back to the Video page'
  return place === 'studio' ? 'Open Studio' : 'Open Assets'
}
