import { Badge as Pill, type BadgeTone } from '../../ui/Badge'
import type { MenuBadge } from './menus'

const TONES: Record<MenuBadge, BadgeTone> = { new: 'seed', top: 'pink', soon: 'quiet' }
const WORDS: Record<MenuBadge, string> = { new: 'New', top: 'Top', soon: 'Soon' }

/** The pill after a name, on the top bar and in its menus. */
export function Badge({ kind }: { kind: MenuBadge }) {
  return <Pill tone={TONES[kind]}>{WORDS[kind]}</Pill>
}
