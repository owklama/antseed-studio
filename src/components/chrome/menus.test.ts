import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOOLS, getTool } from '../../studio/catalog'
import { KIND_LOOK } from '../../studio/kinds'
import { usePage } from '../../app/page'
import { BRANDS, brandFor } from '../../assets/brands/brands'
import { useStudio } from '../../studio/store'
import type { Clip } from '../../studio/types'
import { openEditor, openModel, runMenuAction } from './menuActions'
import { MENUS, MENU_ORDER, VISIBLE_ROWS, badgeOf } from './menus'
import { FAMILY_RULES } from '../../network/modelFamilies'
import { NETWORK_FAMILIES } from './networkFamilies'

const { video, image } = MENUS

describe('the menus', () => {
  it('stand on the bar as Image, then Video', () => {
    expect(MENU_ORDER.map((id) => MENUS[id].label)).toEqual(['Image', 'Video'])
  })

  it('give every item in a menu its own id and name', () => {
    for (const menu of [video, image]) {
      for (const list of [menu.tiles, menu.features]) {
        expect(new Set(list.map((item) => item.id)).size, menu.id).toBe(list.length)
        expect(new Set(list.map((item) => item.label)).size, menu.id).toBe(list.length)
      }
      expect(new Set(menu.models.map((family) => family.name)).size, menu.id).toBe(menu.models.length)
    }
  })
})

describe('the video menu', () => {
  it('offers the Video page and three ways into the editing room', () => {
    expect(video.tiles.map((tile) => [tile.label, tile.action])).toEqual([
      ['Create video', { type: 'page', page: 'video' }],
      ['Edit video', { type: 'editor' }],
      ['Upscale video', { type: 'tool', kind: 'upscale' }],
      ['Extend video', { type: 'tool', kind: 'extend' }],
    ])
  })

  it('shows its tiles with our own footage: a still, and a loop to play', () => {
    for (const tile of video.tiles) {
      expect(tile.posterUrl, tile.id).toMatch(/demo\/tools\/[a-z-]+\.jpg$/)
      expect(tile.loopUrl, tile.id).toMatch(/demo\/tools\/[a-z-]+\.mp4$/)
    }
  })

  it('lists the editing room, then every tool under the name and icon the tool column gives it', () => {
    expect(video.features.map((feature) => feature.label)).toEqual([
      'Editing room',
      'Edit with prompt',
      'Swap person',
      'Change location',
      'Relight',
      'Move camera',
      'Change angle',
      'Upscale',
      'Extend',
    ])
    expect(video.features[0].action).toEqual({ type: 'editor' })
    const tools = video.features.slice(1)
    expect(tools).toHaveLength(TOOLS.length)
    for (const feature of tools) {
      if (feature.action.type !== 'tool') throw new Error(`${feature.label} does not open a tool`)
      // A real tool: the catalog throws for a kind it does not have.
      expect(getTool(feature.action.kind).label).toBe(feature.label)
      expect(feature.icon).toBe(KIND_LOOK[feature.action.kind].icon)
    }
  })

  it('keeps the first five in sight and the rest under More', () => {
    expect(VISIBLE_ROWS).toBe(5)
    expect(video.features.slice(VISIBLE_ROWS).map((feature) => feature.label)).toEqual([
      'Move camera',
      'Change angle',
      'Upscale',
      'Extend',
    ])
  })

  it('lists video families from the network, none twice', () => {
    expect(video.models.length).toBeGreaterThan(VISIBLE_ROWS)
    for (const family of video.models) expect(family.kind).toBe('video')
    expect(video.models.map((family) => family.name)).toContain('Seedance 2.5')
  })
})

describe('the image menu', () => {
  it('has two tiles and three features, and invents no more', () => {
    expect(image.tiles.map((tile) => tile.label)).toEqual(['Create image', 'Edit image'])
    expect(image.features.map((feature) => feature.label)).toEqual([
      'Create from text',
      'Edit with a prompt',
      'Use reference images',
    ])
  })

  it('leads to the Image page for making a picture, and marks changing one as still to come', () => {
    const actions = Object.fromEntries([...image.tiles, ...image.features].map((item) => [item.label, item.action]))
    expect(actions).toEqual({
      'Create image': { type: 'page', page: 'image' },
      'Edit image': { type: 'soon' },
      'Create from text': { type: 'page', page: 'image' },
      'Edit with a prompt': { type: 'soon' },
      'Use reference images': { type: 'soon' },
    })
  })

  it('shows stills cut from our own trailer', () => {
    for (const tile of image.tiles) {
      expect(tile.posterUrl).toMatch(/demo\/menu\/[a-z-]+\.jpg$/)
      expect(tile.loopUrl).toBeNull()
    }
  })

  it('lists image families from the network', () => {
    expect(image.models.length).toBeGreaterThan(VISIBLE_ROWS)
    for (const family of image.models) expect(family.kind).toBe('image')
  })
})

describe('what is still to come', () => {
  it('is three things in the image menu and nothing in the video menu', () => {
    const soon = (menu: typeof video) =>
      [...menu.tiles, ...menu.features].filter((item) => badgeOf(item) === 'soon').map((item) => item.label)
    expect(soon(image)).toEqual(['Edit image', 'Edit with a prompt', 'Use reference images'])
    expect(soon(video)).toEqual([])
  })
})

describe('the marks in the model lists', () => {
  it('gives every family a maker\'s mark or, failing that, a monogram', () => {
    for (const rule of FAMILY_RULES) {
      const brand = brandFor(rule.name)
      if (brand) expect(BRANDS[brand.id], rule.name).toBe(brand)
      else expect(rule.monogram, rule.name).toMatch(/^[A-Z][A-Za-z0-9]?$/)
    }
  })

  it('leaves only the family whose maker is in neither source on a monogram', () => {
    const without = [...new Set(FAMILY_RULES.filter((rule) => !brandFor(rule.name)).map((rule) => rule.name))]
    expect(without).toEqual(['MAGI-2'])
  })

  it('gives a family the same mark in both menus, and holds no mark that nothing wears', () => {
    const worn = new Set<string>()
    const byName = new Map<string, string>()
    for (const rule of FAMILY_RULES) {
      const brand = brandFor(rule.name)
      if (!brand) continue
      worn.add(brand.id)
      // "Grok Imagine Video" and "Grok Imagine Image" share a maker; a name can never have two.
      const maker = rule.name.split(' ')[0]
      expect(byName.get(maker) ?? brand.id, rule.name).toBe(brand.id)
      byName.set(maker, brand.id)
    }
    expect([...worn].sort()).toEqual(Object.keys(BRANDS).sort())
  })
})

describe('NETWORK_FAMILIES', () => {
  it('holds only families the rules know, each once', () => {
    const known = new Set(FAMILY_RULES.map((rule) => `${rule.kind}:${rule.name}`))
    const listed = NETWORK_FAMILIES.map((family) => `${family.kind}:${family.name}`)
    for (const family of listed) expect(known.has(family), family).toBe(true)
    expect(new Set(listed).size).toBe(listed.length)
  })

  it('is split between the two menus with none left over', () => {
    expect(video.models.length + image.models.length).toBe(NETWORK_FAMILIES.length)
  })
})

describe('badgeOf', () => {
  it('marks what has no screen yet, whatever else it says', () => {
    expect(badgeOf({ action: { type: 'soon' } })).toBe('soon')
    expect(badgeOf({ action: { type: 'soon' }, badge: 'new' })).toBe('soon')
  })

  it('passes on a badge that was given, and gives none otherwise', () => {
    expect(badgeOf({ action: { type: 'editor' }, badge: 'top' })).toBe('top')
    expect(badgeOf({ action: { type: 'editor' } })).toBeNull()
  })
})

describe('runMenuAction', () => {
  const CLIP: Clip = { id: 'clip_menu', name: 'street.mp4', url: 'blob:street', duration: 12, width: 1920, height: 1080, thumbnails: [] }
  const studio = () => useStudio.getState()

  const page = () => usePage.getState()

  beforeEach(() => {
    vi.stubGlobal('URL', { ...URL, revokeObjectURL: vi.fn() })
    studio().loadClip(CLIP)
    page().goTo('edit')
  })
  afterEach(() => {
    studio().closeClip()
    vi.unstubAllGlobals()
  })

  it('does nothing for a thing with no screen yet', () => {
    studio().setStageView('how-it-works')
    page().goTo('image')
    expect(runMenuAction({ type: 'soon' })).toBe(false)
    expect(studio().stageView).toBe('how-it-works')
    expect(page().page).toBe('image')
  })

  it('goes to the Image and Video pages, with no model asked for', () => {
    for (const to of ['image', 'video'] as const) {
      page().goTo('edit', 'left over')
      expect(runMenuAction({ type: 'page', page: to })).toBe(true)
      expect(page().page).toBe(to)
      expect(page().requestedModel).toBeNull()
    }
  })

  it('leads somewhere from every tile and feature that is not still to come', () => {
    for (const menu of [image, video]) {
      for (const item of [...menu.tiles, ...menu.features]) {
        // Start from the page the item does not lead to, so staying put would show.
        page().goTo(item.action.type === 'page' ? 'edit' : 'video')
        studio().setStageView('how-it-works')
        const went = runMenuAction(item.action)
        expect(went, item.label).toBe(item.action.type !== 'soon')
        if (item.action.type === 'soon') expect(page().page, item.label).toBe('video')
        else if (item.action.type === 'page') expect(page().page, item.label).toBe(item.action.page)
        else expect([page().page, studio().stageView], item.label).toEqual(['edit', 'edit'])
      }
    }
  })

  it('brings the editing room forward from another page and from a guide', () => {
    page().goTo('video')
    studio().setStageView('shortcuts')
    expect(runMenuAction({ type: 'editor' })).toBe(true)
    expect(page().page).toBe('edit')
    expect(studio().stageView).toBe('edit')
    expect(studio().activeTool).toBeNull()
  })

  it('opens every tool the video menu lists, in the editing room', () => {
    for (const feature of video.features) {
      if (feature.action.type !== 'tool') continue
      page().goTo('image')
      studio().setStageView('how-it-works')
      expect(runMenuAction(feature.action)).toBe(true)
      expect(page().page).toBe('edit')
      expect(studio().stageView).toBe('edit')
      expect(studio().activeTool, feature.label).toBe(feature.action.kind)
    }
  })

  it('goes back to the editing room from the mark and the word Studio', () => {
    page().goTo('assets')
    studio().setStageView('how-it-works')
    openEditor()
    expect(page().page).toBe('edit')
    expect(studio().stageView).toBe('edit')
  })

  it('opens the page that uses a model, and tells it which model', () => {
    for (const menu of [image, video]) {
      for (const family of menu.models) {
        page().goTo('edit')
        openModel(family)
        expect(page().page, family.name).toBe(menu.id)
        expect(page().takeRequestedModel(), family.name).toBe(family.name)
      }
    }
  })

  it('still shows the editing room when there is no video for a tool to work on', () => {
    studio().closeClip()
    studio().setStageView('how-it-works')
    expect(runMenuAction({ type: 'tool', kind: 'upscale' })).toBe(true)
    expect(studio().stageView).toBe('edit')
    expect(studio().activeTool).toBeNull()
  })
})
