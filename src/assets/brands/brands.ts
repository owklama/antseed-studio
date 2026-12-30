/*
  The marks of the companies whose models the network offers, for the model
  lists.

  Source: the single-colour drawings of @lobehub/icons-static-svg 1.107.0
  (MIT licence, LobeHub). Each file here is one of them with nothing redrawn:
  set to currentColor and placed on a common 24 by 24 box, scaled so that a
  wide mark and a square one look the same size side by side.

  Each mark is a trademark of its owner. It is shown only to say who makes a
  model, next to that model's name, and never as a sign of partnership.
*/
import alibaba from './alibaba.svg'
import bfl from './bfl.svg'
import bytedance from './bytedance.svg'
import gemini from './gemini.svg'
import google from './google.svg'
import grok from './grok.svg'
import hunyuan from './hunyuan.svg'
import ideogram from './ideogram.svg'
import kling from './kling.svg'
import krea from './krea.svg'
import meta from './meta.svg'
import minimax from './minimax.svg'
import openai from './openai.svg'
import qwen from './qwen.svg'

export type BrandId =
  | 'alibaba'
  | 'bfl'
  | 'bytedance'
  | 'gemini'
  | 'google'
  | 'grok'
  | 'hunyuan'
  | 'ideogram'
  | 'kling'
  | 'krea'
  | 'meta'
  | 'minimax'
  | 'openai'
  | 'qwen'

export interface Brand {
  id: BrandId
  /** Whose mark it is, as that company or product writes its name. */
  name: string
  /** Address of the drawing. Single colour: draw it as a mask to give it the text colour (see `BrandMark`). */
  src: string
}

export const BRANDS: Record<BrandId, Brand> = {
  alibaba: { id: 'alibaba', name: 'Alibaba', src: alibaba },
  bfl: { id: 'bfl', name: 'Black Forest Labs', src: bfl },
  bytedance: { id: 'bytedance', name: 'ByteDance', src: bytedance },
  gemini: { id: 'gemini', name: 'Gemini', src: gemini },
  google: { id: 'google', name: 'Google', src: google },
  grok: { id: 'grok', name: 'Grok', src: grok },
  hunyuan: { id: 'hunyuan', name: 'Tencent Hunyuan', src: hunyuan },
  ideogram: { id: 'ideogram', name: 'Ideogram', src: ideogram },
  kling: { id: 'kling', name: 'Kling', src: kling },
  krea: { id: 'krea', name: 'Krea', src: krea },
  meta: { id: 'meta', name: 'Meta', src: meta },
  minimax: { id: 'minimax', name: 'MiniMax', src: minimax },
  openai: { id: 'openai', name: 'OpenAI', src: openai },
  qwen: { id: 'qwen', name: 'Qwen', src: qwen },
}

/*
  Which mark a model family wears, by how its name begins. A family whose
  maker has no mark in the source is left out on purpose and gets null: the
  lists then show a monogram, never some other company's logo. MAGI-2 is one
  (its maker, Sand AI, is in neither the source nor simple-icons).
*/
const RULES: readonly (readonly [RegExp, BrandId])[] = [
  [/^(seedance|seedream)\b/, 'bytedance'],
  [/^(happywan|wan)\b/, 'alibaba'],
  [/^z[\s-]?image\b/, 'alibaba'],
  [/^qwen\b/, 'qwen'],
  [/^kling\b/, 'kling'],
  [/^minimax\b/, 'minimax'],
  [/^grok\b/, 'grok'],
  [/^(gemini|nano[\s-]?banana)\b/, 'gemini'],
  [/^veo\b/, 'google'],
  [/^gpt[\s-]?image\b/, 'openai'],
  [/^flux\b/, 'bfl'],
  [/^hunyuan\b/, 'hunyuan'],
  [/^ideogram\b/, 'ideogram'],
  [/^krea\b/, 'krea'],
  [/^muse\b/, 'meta'],
]

/** The mark of the company behind a model family ("Seedance 2.5", "GPT Image 2"), or null when we hold none for it. */
export function brandFor(familyName: string): Brand | null {
  const name = familyName.trim().toLowerCase()
  const rule = RULES.find(([pattern]) => pattern.test(name))
  return rule ? BRANDS[rule[1]] : null
}
