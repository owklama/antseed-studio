import { Clapperboard, Images, PenLine, Type, type LucideIcon } from 'lucide-react'
import { TOOLS } from '../../studio/catalog'
import { toolPreview } from '../../studio/demo'
import { KIND_LOOK } from '../../studio/kinds'
import type { EditKind } from '../../studio/types'
import type { ModelFamily } from '../../network/modelFamilies'
import { NETWORK_FAMILIES } from './networkFamilies'

/*
  What the top bar's two menus hold, in one place: the picture tiles, the
  features and the model families. The components only draw this, so when the
  studio reads the network live, this is the one file that changes.
*/

export type MenuId = 'image' | 'video'

/**
 * What pressing an item does: go to the Image or Video page, show the
 * editing room, or open one of its tools. 'soon' is a thing with no screen
 * yet: it does nothing and says so with a badge.
 */
export type MenuAction =
  | { type: 'soon' }
  | { type: 'page'; page: MenuId }
  | { type: 'editor' }
  | { type: 'tool'; kind: EditKind }

/** 'soon' is never written by hand: an item whose action is 'soon' gets it (see `badgeOf`). */
export type MenuBadge = 'new' | 'top' | 'soon'

export interface MenuTile {
  id: string
  label: string
  action: MenuAction
  /** The still shown at rest. */
  posterUrl: string
  /** A short loop that plays while the tile is pointed at or focused, or null for a still picture. */
  loopUrl: string | null
}

export interface MenuFeature {
  id: string
  label: string
  icon: LucideIcon
  action: MenuAction
  badge?: Exclude<MenuBadge, 'soon'>
}

export interface TopMenu {
  id: MenuId
  /** The word on the top bar. */
  label: string
  tiles: readonly MenuTile[]
  features: readonly MenuFeature[]
  models: readonly ModelFamily[]
}

/** How many rows a column shows before its "More". */
export const VISIBLE_ROWS = 5

/** The badge an item wears, if any. */
export function badgeOf(item: { action: MenuAction; badge?: MenuBadge }): MenuBadge | null {
  return item.action.type === 'soon' ? 'soon' : (item.badge ?? null)
}

const SOON: MenuAction = { type: 'soon' }
const still = (name: string) => `${import.meta.env.BASE_URL}demo/menu/${name}.jpg`

/** A tile showing one of the editing tools' own previews. */
function toolTile(id: string, label: string, preview: EditKind, action: MenuAction): MenuTile {
  const { url, posterUrl } = toolPreview(preview)
  return { id, label, action, posterUrl, loopUrl: url }
}

const VIDEO: TopMenu = {
  id: 'video',
  label: 'Video',
  tiles: [
    toolTile('create-video', 'Create video', 'camera', { type: 'page', page: 'video' }),
    toolTile('edit-video', 'Edit video', 'prompt', { type: 'editor' }),
    toolTile('upscale-video', 'Upscale video', 'upscale', { type: 'tool', kind: 'upscale' }),
    toolTile('extend-video', 'Extend video', 'extend', { type: 'tool', kind: 'extend' }),
  ],
  features: [
    { id: 'editor', label: 'Editing room', icon: Clapperboard, action: { type: 'editor' } },
    // The tools under the names and icons the tool column gives them, in its order.
    ...TOOLS.map(
      (tool): MenuFeature => ({
        id: tool.kind,
        label: tool.label,
        icon: KIND_LOOK[tool.kind].icon,
        action: { type: 'tool', kind: tool.kind },
      }),
    ),
  ],
  models: NETWORK_FAMILIES.filter((family) => family.kind === 'video'),
}

const IMAGE: TopMenu = {
  id: 'image',
  label: 'Image',
  // Two things, so two tiles, with stills from the trailer. Making a picture has a page; changing one does not yet.
  tiles: [
    {
      id: 'create-image',
      label: 'Create image',
      action: { type: 'page', page: 'image' },
      posterUrl: still('create-image'),
      loopUrl: null,
    },
    { id: 'edit-image', label: 'Edit image', action: SOON, posterUrl: still('edit-image'), loopUrl: null },
  ],
  features: [
    { id: 'from-text', label: 'Create from text', icon: Type, action: { type: 'page', page: 'image' } },
    { id: 'edit-with-prompt', label: 'Edit with a prompt', icon: PenLine, action: SOON },
    { id: 'reference-images', label: 'Use reference images', icon: Images, action: SOON },
  ],
  models: NETWORK_FAMILIES.filter((family) => family.kind === 'image'),
}

export const MENUS: Record<MenuId, TopMenu> = { image: IMAGE, video: VIDEO }

/** The menus in the order they stand on the top bar. */
export const MENU_ORDER: readonly MenuId[] = ['image', 'video']
