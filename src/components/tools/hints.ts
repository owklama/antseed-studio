import type { EditKind } from '../../studio/types'

/*
  How the composer hints at what a preset does, using the person's own frame:
  a light put on it, a camera move played over it, an angle it is tilted to.
  These are stand-ins drawn with CSS, not results, and are never captioned as
  results.
*/

/** A light laid over a frame: a filter on the picture and a wash of colour across it. */
export interface LightRecipe {
  filter: string
  /** A CSS gradient laid over the picture. */
  wash: string
  blend: 'normal' | 'soft-light' | 'screen' | 'overlay'
}

const LIGHTS: Record<string, LightRecipe> = {
  'golden-hour': {
    filter: 'sepia(0.35) saturate(1.45) brightness(1.05)',
    wash: 'linear-gradient(200deg, rgb(255 176 64 / 0.6), rgb(255 120 40 / 0.15) 70%)',
    blend: 'soft-light',
  },
  overcast: {
    filter: 'saturate(0.65) contrast(0.9) brightness(1.06)',
    wash: 'linear-gradient(rgb(205 214 224 / 0.22), rgb(205 214 224 / 0.1))',
    blend: 'normal',
  },
  night: {
    filter: 'brightness(0.55) saturate(0.8) contrast(1.1)',
    wash: 'linear-gradient(rgb(24 48 130 / 0.5), rgb(6 10 40 / 0.6))',
    blend: 'normal',
  },
  neon: {
    filter: 'saturate(1.5) contrast(1.12) brightness(0.9)',
    wash: 'linear-gradient(100deg, rgb(255 0 170 / 0.5), rgb(0 200 255 / 0.45))',
    blend: 'screen',
  },
  studio: {
    filter: 'contrast(1.12) brightness(1.08) saturate(0.95)',
    wash: 'radial-gradient(ellipse at 30% 15%, rgb(255 255 255 / 0.4), transparent 65%)',
    blend: 'soft-light',
  },
  // The hard lights lift the frame and lay a little white where they land, so they read on dark footage too, then carve the shadow out.
  // One side lit, the other gone.
  'hard-neutral-split': {
    filter: 'saturate(0.6) contrast(1.2) brightness(1.4)',
    wash: 'linear-gradient(90deg, rgb(255 255 255 / 0.2), rgb(255 255 255 / 0.08) 35%, rgb(0 0 0 / 0.72) 60%)',
    blend: 'normal',
  },
  'golden-hard-rembrandt': {
    filter: 'sepia(0.5) saturate(1.6) contrast(1.15) brightness(1.35)',
    wash: 'linear-gradient(115deg, rgb(255 178 70 / 0.34) 15%, rgb(20 10 0 / 0.7) 70%)',
    blend: 'normal',
  },
  'white-overhead-spot': {
    filter: 'saturate(0.7) contrast(1.2) brightness(1.5)',
    wash: 'radial-gradient(ellipse 65% 85% at 50% 15%, rgb(255 255 255 / 0.24), rgb(255 255 255 / 0.04) 38%, rgb(0 0 0 / 0.76) 100%)',
    blend: 'normal',
  },
  'white-grazing-side': {
    filter: 'saturate(0.75) contrast(1.35) brightness(1.45)',
    wash: 'linear-gradient(100deg, rgb(0 0 0 / 0.68) 10%, rgb(255 255 255 / 0.04) 50%, rgb(255 255 255 / 0.26) 100%)',
    blend: 'normal',
  },
  // The coloured lights are added to the frame, so they show on dark footage too.
  'amber-key-cobalt-edge': {
    filter: 'saturate(1.2) contrast(1.1) brightness(1.05)',
    wash: 'radial-gradient(ellipse at 50% 55%, rgb(255 160 50 / 0.38), rgb(20 60 235 / 0.55) 78%)',
    blend: 'screen',
  },
  'red-cyan-hard-cross': {
    filter: 'saturate(1.25) contrast(1.2) brightness(1.02)',
    wash: 'linear-gradient(90deg, rgb(255 35 35 / 0.5) 42%, rgb(0 215 230 / 0.45) 58%)',
    blend: 'screen',
  },
}

/** The light a relight preset puts on the frame. Null for a preset this has no recipe for, which is shown plain. */
export function lightRecipe(presetId: string): LightRecipe | null {
  return LIGHTS[presetId] ?? null
}

/** How a frame is posed in a preset's tile. */
export interface FrameHint {
  /** The frame's transform at rest. */
  rest: string
  /** Where a move ends. The tile animates from `rest` to here and back. Absent for a still hint. */
  to?: string
  /** A dark shape in the near corner, for a shot taken past someone's shoulder. */
  shoulder?: boolean
}

// The frame is drawn larger than its tile wherever it slides or tilts, so its edges never show.
const MOVES: Record<string, FrameHint> = {
  'dolly-in': { rest: 'scale(1)', to: 'scale(1.6)' },
  'dolly-out': { rest: 'scale(1.6)', to: 'scale(1)' },
  'push-in': { rest: 'scale(1)', to: 'scale(1.4)' },
  'crash-zoom-in': { rest: 'scale(1)', to: 'scale(2.4)' },
  'slow-zoom': { rest: 'scale(1)', to: 'scale(1.18)' },
  // The subject keeps its size while the room stretches: the frame widens more than it grows.
  'dolly-zoom': { rest: 'scale(1.3, 1.3)', to: 'scale(1.85, 1.4)' },
  'pull-out': { rest: 'scale(1.4)', to: 'scale(1)' },
  // The camera turns left, so the scene slides to the right.
  'pan-left': { rest: 'scale(1.3) translateX(-8%)', to: 'scale(1.3) translateX(8%)' },
  'pan-right': { rest: 'scale(1.3) translateX(8%)', to: 'scale(1.3) translateX(-8%)' },
  orbit: {
    rest: 'perspective(320px) scale(1.35) rotateY(-16deg) translateX(-5%)',
    to: 'perspective(320px) scale(1.35) rotateY(16deg) translateX(5%)',
  },
  // The camera goes left around the subject, so the scene turns the other way.
  'orbit-left': {
    rest: 'perspective(320px) scale(1.35) rotateY(0deg) translateX(0%)',
    to: 'perspective(320px) scale(1.35) rotateY(18deg) translateX(6%)',
  },
  'orbit-right': {
    rest: 'perspective(320px) scale(1.35) rotateY(0deg) translateX(0%)',
    to: 'perspective(320px) scale(1.35) rotateY(-18deg) translateX(-6%)',
  },
  'orbit-360': {
    rest: 'perspective(320px) scale(1.7) rotateY(-32deg) translateX(-8%)',
    to: 'perspective(320px) scale(1.7) rotateY(32deg) translateX(8%)',
  },
  // An orbit on foot: the turn, with a step's rise and fall in it.
  'orbit-walk': {
    rest: 'perspective(320px) scale(1.4) rotateY(-14deg) translate(-5%, -2%)',
    to: 'perspective(320px) scale(1.4) rotateY(14deg) translate(5%, 2%)',
  },
  'crane-down': {
    rest: 'perspective(320px) scale(1.35) translateY(7%) rotateX(-14deg)',
    to: 'perspective(320px) scale(1.35) translateY(-7%) rotateX(0deg)',
  },
  // Up and over until the camera looks straight down.
  overhead: {
    rest: 'perspective(320px) scale(1.5) rotateX(0deg)',
    to: 'perspective(320px) scale(1.5) rotateX(-38deg)',
  },
  'dutch-push': { rest: 'scale(1.25) rotate(0deg)', to: 'scale(1.8) rotate(-12deg)' },
  // Large enough that the corners never show while the frame turns over.
  'barrel-roll': { rest: 'scale(1.6) rotate(0deg)', to: 'scale(2) rotate(180deg)' },
  snorricam: {
    rest: 'scale(1.5) translate(-3%, 1%) rotate(-2deg)',
    to: 'scale(1.5) translate(3%, -1%) rotate(2deg)',
  },
  handheld: {
    rest: 'scale(1.2) translate(-2%, -1.5%) rotate(-1deg)',
    to: 'scale(1.2) translate(1.5%, 2%) rotate(1deg)',
  },
  fpv: { rest: 'scale(1.3) rotate(-7deg)', to: 'scale(2.1) rotate(8deg)' },
  'robo-arm': {
    rest: 'perspective(320px) scale(1.45) rotateY(-14deg) translate(-7%, -3%)',
    to: 'perspective(320px) scale(1.8) rotateY(10deg) translate(5%, 4%)',
  },
  // The camera rises and looks down: the scene sinks and its far edge tips away.
  'crane-up': {
    rest: 'perspective(320px) scale(1.35) translateY(-7%) rotateX(0deg)',
    to: 'perspective(320px) scale(1.35) translateY(7%) rotateX(-14deg)',
  },
}

const ANGLES: Record<string, FrameHint> = {
  front: { rest: 'scale(1)' },
  // The camera stands to the subject's left or right: the picture turns on its upright.
  'three-quarter-left': { rest: 'perspective(320px) scale(1.45) rotateY(22deg)' },
  'three-quarter-right': { rest: 'perspective(320px) scale(1.45) rotateY(-22deg)' },
  'profile-left': { rest: 'perspective(320px) scale(1.9) rotateY(42deg)' },
  'profile-right': { rest: 'perspective(320px) scale(1.9) rotateY(-42deg)' },
  // From behind, left and right change places.
  back: { rest: 'scaleX(-1)' },
  'over-shoulder-left': { rest: 'scaleX(-1) scale(1.25) translateX(7%)', shoulder: true },
  'top-down': { rest: 'perspective(320px) scale(1.9) rotateX(-40deg) translateY(6%)' },
  'high-three-quarter-left': { rest: 'perspective(320px) scale(1.7) rotateX(-16deg) rotateY(22deg)' },
  'high-three-quarter-right': { rest: 'perspective(320px) scale(1.7) rotateX(-16deg) rotateY(-22deg)' },
  'low-three-quarter-left': { rest: 'perspective(320px) scale(1.7) rotateX(16deg) rotateY(22deg)' },
  'low-three-quarter-right': { rest: 'perspective(320px) scale(1.7) rotateX(16deg) rotateY(-22deg)' },
  'rear-three-quarter-right': { rest: 'perspective(320px) scaleX(-1) scale(1.45) rotateY(-22deg)' },
  // Looking up: the top of the picture leans away.
  low: { rest: 'perspective(320px) scale(1.4) rotateX(18deg) translateY(-4%)' },
  // Looking down: the bottom leans away.
  high: { rest: 'perspective(320px) scale(1.4) rotateX(-18deg) translateY(4%)' },
  'over-shoulder': { rest: 'scale(1.25) translateX(7%)', shoulder: true },
  wide: { rest: 'scale(1)' },
  'close-up': { rest: 'scale(2)' },
}

/** How a camera or angle preset's tile poses the frame. Null for a preset this has no hint for, which is shown plain. */
export function frameHint(kind: EditKind, presetId: string): FrameHint | null {
  if (kind === 'camera') return MOVES[presetId] ?? null
  if (kind === 'angle') return ANGLES[presetId] ?? null
  return null
}

/** The name of the CSS animation that plays a camera move. */
export function moveAnimationName(presetId: string): string {
  return `tool-move-${presetId}`
}

/** The keyframes for every camera move, as CSS, for the tiles to put in the page once. */
export const MOVE_KEYFRAMES = Object.entries(MOVES)
  .map(
    ([id, hint]) =>
      `@keyframes ${moveAnimationName(id)}{from{transform:${hint.rest}}to{transform:${hint.to ?? hint.rest}}}`,
  )
  .join('')
