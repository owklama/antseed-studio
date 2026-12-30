/*
  Models on the network come as many raw ids: one family is offered under
  several names, split by mode (text or image to video), speed tier and seller
  ("bytedance/seedance-2.5/text-to-video", "seedance-2-5-flash-image-to-video-basic",
  "seedance2_5"). The menus list families, not ids. This file turns a catalog
  of ids into families with the plain facts the menus print.
*/

export type ModelKind = 'video' | 'image'

/** One model id as the network's catalog lists it. Only the fields the menus read. */
export interface NetworkModel {
  kind: ModelKind
  id: string
  /** How many sellers offer it. Used to order families, never shown: it goes stale. */
  sellers: number
  /** What it takes besides a prompt: "first_frame", "last_frame", "reference_image", "audio", "video", "image", "text". */
  inputs: string[]
  resolutions: string[]
  maxSeconds: number | null
}

/** How raw ids are recognised as one family. The first rule that matches an id claims it. */
export interface FamilyRule {
  name: string
  kind: ModelKind
  /** Tested against the lower-cased id. */
  pattern: RegExp
  /** One or two letters shown where a logo would be. The makers' marks are theirs; these are ours. */
  monogram: string
}

/** A family as the menus show it: what its models can do, taken together. */
export interface ModelFamily {
  name: string
  kind: ModelKind
  monogram: string
  /** Takes a prompt alone. */
  fromText: boolean
  /** Takes a picture to start from (video) or to change (image). */
  fromImage: boolean
  firstAndLastFrame: boolean
  referenceImages: boolean
  audioInput: boolean
  /** Longest clip any of its models makes, in seconds. Null for image families and where the catalog does not say. */
  maxSeconds: number | null
  /** The largest picture any of its models makes ("4K", "1080p"), or null where the catalog does not say. */
  topResolution: string | null
}

/*
  Rules are tried in order, so a narrower one goes before the wider one it
  would otherwise lose ids to: Seedance 2.6 before 2.0, HappyWan before Wan.
*/
export const FAMILY_RULES: readonly FamilyRule[] = [
  { kind: 'video', name: 'Seedance 2.6', pattern: /seedance[-_/]?2[-._]6/, monogram: 'Sd' },
  { kind: 'video', name: 'Seedance 2.5', pattern: /seedance[-_/]?2[-._]?5/, monogram: 'Sd' },
  { kind: 'video', name: 'Seedance 2.0', pattern: /seedance[-_/]?2/, monogram: 'Sd' },
  { kind: 'video', name: 'HappyWan', pattern: /happywan/, monogram: 'Hw' },
  { kind: 'video', name: 'Wan 3.0', pattern: /wan[-_/]?3/, monogram: 'W' },
  // Not 4.5, which is a preview of something else.
  { kind: 'video', name: 'Kling 4', pattern: /kling(-video)?[-/]?v?4(?![-.]5)/, monogram: 'K' },
  { kind: 'video', name: 'Kling 3', pattern: /kling(-video)?[-/]?v?3/, monogram: 'K' },
  { kind: 'video', name: 'MiniMax H3', pattern: /minimax[-/]h3|^h3_/, monogram: 'Mm' },
  { kind: 'video', name: 'Veo 3.1', pattern: /veo[-_]?3[-._]1/, monogram: 'V' },
  { kind: 'video', name: 'Grok Imagine Video', pattern: /grok[-_]imagine/, monogram: 'Gi' },
  { kind: 'video', name: 'Gemini Omni Flash', pattern: /gemini[-_]omni[-_]flash/, monogram: 'Go' },
  { kind: 'video', name: 'MAGI-2', pattern: /magi-2/, monogram: 'M' },

  { kind: 'image', name: 'GPT Image 2.6', pattern: /gpt-image-2[-.]6/, monogram: 'Gp' },
  { kind: 'image', name: 'GPT Image 2.5', pattern: /gpt-image-2[-.]5/, monogram: 'Gp' },
  { kind: 'image', name: 'GPT Image 2', pattern: /gpt-image-2/, monogram: 'Gp' },
  { kind: 'image', name: 'Nano Banana 3', pattern: /nano-banana-3/, monogram: 'Nb' },
  { kind: 'image', name: 'Nano Banana Pro', pattern: /nano-banana-pro/, monogram: 'Nb' },
  { kind: 'image', name: 'Nano Banana 2', pattern: /nano-banana-2/, monogram: 'Nb' },
  { kind: 'image', name: 'Seedream 5.5', pattern: /seedream[-/]v5[-.]5/, monogram: 'Sr' },
  { kind: 'image', name: 'Seedream 5', pattern: /seedream[-/]v5/, monogram: 'Sr' },
  { kind: 'image', name: 'FLUX 3', pattern: /flux-3/, monogram: 'F' },
  { kind: 'image', name: 'FLUX 2', pattern: /flux-2/, monogram: 'F' },
  { kind: 'image', name: 'Qwen Image 3', pattern: /qwen-image-3/, monogram: 'Q' },
  { kind: 'image', name: 'Qwen Image 2', pattern: /qwen-image-2/, monogram: 'Q' },
  { kind: 'image', name: 'Z-Image Turbo', pattern: /z-image-turbo/, monogram: 'Z' },
  { kind: 'image', name: 'Hunyuan Image 3', pattern: /hunyuan-image-v3/, monogram: 'H' },
  { kind: 'image', name: 'Ideogram 4.6', pattern: /ideogram-v4-6/, monogram: 'I' },
  { kind: 'image', name: 'Ideogram 4.5', pattern: /ideogram-v4-5/, monogram: 'I' },
  { kind: 'image', name: 'Grok Imagine Image', pattern: /grok-imagine/, monogram: 'Gi' },
  { kind: 'image', name: 'Krea 2', pattern: /krea-v?2/, monogram: 'Kr' },
  { kind: 'image', name: 'MiniMax H3 Image', pattern: /minimax-h3-image/, monogram: 'Mm' },
  { kind: 'image', name: 'Muse Image', pattern: /muse-image/, monogram: 'Mu' },
]

/** The family an id belongs to, or null for a model the menus do not list. */
export function familyOf(model: Pick<NetworkModel, 'kind' | 'id'>, rules: readonly FamilyRule[] = FAMILY_RULES): FamilyRule | null {
  const id = model.id.toLowerCase()
  return rules.find((rule) => rule.kind === model.kind && rule.pattern.test(id)) ?? null
}

/** Sizes from largest to smallest, each with the ways the catalog spells it. */
const RESOLUTIONS: readonly { label: string; spellings: readonly string[] }[] = [
  { label: '4K', spellings: ['4k', '2160p'] },
  { label: '2K', spellings: ['2k', '1440p'] },
  { label: '1080p', spellings: ['1080p'] },
  { label: '768p', spellings: ['768p'] },
  { label: '720p', spellings: ['720p'] },
  { label: '480p', spellings: ['480p'] },
]

function topResolution(models: readonly NetworkModel[]): string | null {
  const offered = new Set(models.flatMap((model) => model.resolutions.map((value) => value.toLowerCase())))
  return RESOLUTIONS.find((size) => size.spellings.some((spelling) => offered.has(spelling)))?.label ?? null
}

const takes = (models: readonly NetworkModel[], input: string) => models.some((model) => model.inputs.includes(input))

function summarise(rule: FamilyRule, models: readonly NetworkModel[]): ModelFamily {
  const seconds = models.map((model) => model.maxSeconds).filter((value): value is number => value !== null)
  const video = rule.kind === 'video'
  return {
    name: rule.name,
    kind: rule.kind,
    monogram: rule.monogram,
    // A video model that needs no first frame starts from the prompt alone. Image models all do.
    fromText: video ? models.some((model) => /text-to-video/.test(model.id) || !model.inputs.includes('first_frame')) : true,
    fromImage: video ? takes(models, 'first_frame') : takes(models, 'image'),
    firstAndLastFrame: takes(models, 'last_frame'),
    referenceImages: takes(models, 'reference_image'),
    audioInput: takes(models, 'audio'),
    maxSeconds: video && seconds.length > 0 ? Math.max(...seconds) : null,
    topResolution: video ? topResolution(models) : null,
  }
}

/**
 * The families found in a catalog, the most offered first: by the widest
 * offer of any one of its ids, then by all its offers together, then by name.
 * A family none of whose ids appear is left out.
 */
export function collapseFamilies(catalog: readonly NetworkModel[], rules: readonly FamilyRule[] = FAMILY_RULES): ModelFamily[] {
  const members = new Map<FamilyRule, NetworkModel[]>()
  for (const model of catalog) {
    const rule = familyOf(model, rules)
    if (!rule) continue
    members.set(rule, [...(members.get(rule) ?? []), model])
  }
  const widest = (models: readonly NetworkModel[]) => Math.max(...models.map((model) => model.sellers))
  const together = (models: readonly NetworkModel[]) => models.reduce((sum, model) => sum + model.sellers, 0)
  return [...members.entries()]
    .sort(
      ([ruleA, a], [ruleB, b]) =>
        widest(b) - widest(a) || together(b) - together(a) || ruleA.name.localeCompare(ruleB.name),
    )
    .map(([rule, models]) => summarise(rule, models))
}

/** "30 seconds", "1 second". */
function seconds(count: number): string {
  return `${count} ${count === 1 ? 'second' : 'seconds'}`
}

/** One plain sentence saying what a family does, from the catalog's facts alone. */
export function familyLine(family: ModelFamily): string {
  if (family.kind === 'image') {
    return family.fromImage
      ? 'Makes an image from a prompt, or changes one you give it.'
      : 'Makes an image from a prompt.'
  }
  const from = family.fromText && family.fromImage ? 'Text or image' : family.fromImage ? 'Image' : 'Text'
  return family.maxSeconds === null ? `${from} to video.` : `${from} to video, up to ${seconds(family.maxSeconds)}.`
}

/** How many capabilities a detail card lists at most. */
const MAX_BULLETS = 3

/** A capability, with a name for what kind it is so it can be given an icon. */
export interface FamilyBullet {
  id: 'frames' | 'references' | 'audio' | 'resolution' | 'text' | 'edit'
  text: string
}

/** What a family can do, as short lines. Capabilities only: nothing about quality, price or who sells it. */
export function familyBullets(family: ModelFamily): FamilyBullet[] {
  const bullets: FamilyBullet[] = []
  if (family.kind === 'image') {
    bullets.push({ id: 'text', text: 'Text to image' })
    if (family.fromImage) bullets.push({ id: 'edit', text: 'Edits an image you give it' })
    return bullets
  }
  if (family.firstAndLastFrame) bullets.push({ id: 'frames', text: 'First and last frame' })
  if (family.referenceImages) bullets.push({ id: 'references', text: 'Reference images' })
  if (family.audioInput) bullets.push({ id: 'audio', text: 'Audio input' })
  if (family.topResolution) bullets.push({ id: 'resolution', text: `Up to ${family.topResolution}` })
  return bullets.slice(0, MAX_BULLETS)
}
