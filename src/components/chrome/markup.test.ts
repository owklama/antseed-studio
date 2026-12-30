import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudioState } from '../../studio/store'
import type { MenuPanelProps } from './MenuPanel'

// Server rendering reads a zustand store's initial state; these tests need its current one.
vi.mock('../../studio/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../studio/store')>()
  const useStudio = Object.assign(
    <T>(selector: (state: StudioState) => T) => selector(actual.useStudio.getState()),
    actual.useStudio,
  )
  return { ...actual, useStudio }
})

// The same for the store that says which page is showing.
vi.mock('../../app/page', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/page')>()
  type PageState = ReturnType<typeof actual.usePage.getState>
  const usePage = Object.assign(<T>(selector: (state: PageState) => T) => selector(actual.usePage.getState()), actual.usePage)
  return { ...actual, usePage }
})

const { usePage } = await import('../../app/page')
const { TopBar } = await import('./TopBar')
const { MenuPanel } = await import('./MenuPanel')
const { ModelCard } = await import('./ModelCard')
const { MENUS } = await import('./menus')

const render = () => renderToStaticMarkup(createElement(TopBar))

beforeEach(() => {
  usePage.getState().goTo('edit')
})

describe('the top bar', () => {
  /** The words on the bar, in reading order, each with its button's opening tag. */
  const words = (html: string) => {
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))
    return [...nav.matchAll(/(<button[^>]*>)([^<]+)<\/button>/g)].map((match) => ({ tag: match[1], word: match[2] }))
  }

  it('starts with the mark alone, a button named for the studio, and no wordmark', () => {
    const html = render()
    const first = html.slice(html.indexOf('<header'), html.indexOf('<nav'))
    expect(first).toMatch(/<button type="button" class="logo-tile" aria-label="Antseed Studio">/)
    // The ant, drawn for the eye only.
    expect(first).toMatch(/<svg[^>]*class="logo-ant"[^>]*aria-hidden="true"/)
    // Two antennae, two arms and two legs: six limbs, not more.
    expect([...first.matchAll(/data-part="([^"]+)"/g)].map((match) => match[1])).toEqual([
      'antenna-left',
      'antenna-right',
      'arm-left',
      'arm-right',
      'leg-left',
      'leg-right',
    ])
    expect(first.replace(/<[^>]+>/g, '')).toBe('')
    expect(html).not.toContain('AntSeed Studio')
  })

  it('reads Home, Image, Video, Studio, Assets, MCP, with Image and Video as menus, both closed', () => {
    const html = render()
    expect(words(html).map((item) => item.word)).toEqual(['Home', 'Image', 'Video', 'Studio', 'Assets', 'MCP'])
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Image<\/button>/)
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Video<\/button>/)
    // Home, Studio and Assets are plain words: a page and no menu.
    expect(html).not.toMatch(/<button[^>]*aria-expanded[^>]*>(Home|Edit|Assets)<\/button>/)
    // No word wears a badge yet.
    expect(html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))).not.toMatch(/>(New|Top|Soon)</)
    // Real buttons now, not greyed-out words; and a closed menu controls nothing and draws nothing.
    expect(html).not.toContain('Not built yet')
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>(Image|Video)<\/button>/)
    expect(html).not.toContain('aria-controls')
    expect(html).not.toContain('Features')
  })

  it('marks the word of the page being shown, whichever it is, and only that one', () => {
    const pages = [
      ['home', 'Home'],
      ['edit', 'Studio'],
      ['image', 'Image'],
      ['video', 'Video'],
      ['assets', 'Assets'],
    ] as const
    for (const [page, word] of pages) {
      usePage.getState().goTo(page)
      const html = render()
      expect(html, page).toMatch(new RegExp(`<button[^>]*aria-current="page"[^>]*>${word}</button>`))
      expect(html.match(/aria-current/g), page).toHaveLength(1)
    }
  })

  it('has a backdrop for its menus, clear at rest and never in the way of a press', () => {
    const backdrop = render().match(/<div data-menu-backdrop[^>]*>/)?.[0]
    expect(backdrop).toContain('pointer-events-none')
    expect(backdrop).toMatch(/ opacity-0 /)
    expect(backdrop).toContain('group-has-[nav_[aria-expanded=true]]/bar:opacity-100')
  })

  it('draws the current word white with no pill at rest, and the others grey', () => {
    usePage.getState().goTo('video')
    const html = render()
    // One pill for the whole bar, out of sight until a word is pointed at or its menu opens.
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))
    expect(nav.match(/<span[^>]*bg-white\/10[^>]*>/g)).toHaveLength(1)
    expect(nav).toMatch(/<span[^>]*bg-white\/10 opacity-0[^>]*>/)
    for (const { tag, word } of words(html)) {
      const classes = tag.match(/class="([^"]*)"/)![1].split(' ')
      expect(classes.filter((name) => name.includes('bg-')), word).toEqual([])
      expect(classes.includes('text-white'), word).toBe(word === 'Video')
      expect(classes.includes('text-[#8a8a8a]'), word).toBe(word !== 'Video')
    }
  })
})

describe('a top bar menu', () => {
  const nothing = () => {}
  const panel = (id: 'image' | 'video', patch: Partial<MenuPanelProps> = {}) =>
    renderToStaticMarkup(
      createElement(MenuPanel, {
        menu: MENUS[id],
        labelledBy: `nav-${id}`,
        expanded: { features: false, models: false },
        onToggle: nothing,
        activeModel: null,
        cardId: 'model-card',
        onModel: nothing,
        onAct: nothing,
        onPick: nothing,
        ...patch,
      }),
    )
  /** The names of the rows in a column, in order. */
  const rows = (html: string, heading: 'Features' | 'Models') => {
    const from = html.indexOf(`>${heading}</h3>`)
    const column = html.slice(from, html.indexOf('</ul>', from))
    return [...column.matchAll(/<span class="truncate">([^<]+)<\/span>/g)].map((match) => match[1])
  }
  const tiles = (html: string) => html.slice(0, html.indexOf('border-t')).split('<button').slice(1)

  it('is a named region of ordinary buttons, not an ARIA menu', () => {
    const html = panel('video')
    expect(html).toMatch(/^<div role="region" aria-labelledby="nav-video"/)
    expect(html).not.toMatch(/role="menu/)
    expect(html).not.toContain('<a ')
  })

  it('shows four video tiles with our own loops, which wait to be asked for', () => {
    const html = panel('video')
    const shown = tiles(html)
    expect(shown).toHaveLength(4)
    expect(shown.map((tile) => tile.match(/>([A-Z][a-z]+ video)/)?.[1])).toEqual([
      'Create video',
      'Edit video',
      'Upscale video',
      'Extend video',
    ])
    for (const tile of shown) {
      expect(tile).toMatch(/<video[^>]*src="[^"]*demo\/tools\/[a-z-]+\.mp4"[^>]*poster="[^"]*demo\/tools\/[a-z-]+\.jpg"/)
      expect(tile).toMatch(/<video[^>]*preload="none"/)
      expect(tile).toMatch(/<video[^>]*muted=""/)
      expect(tile).toMatch(/<video[^>]*playsInline=""/)
      expect(tile).not.toMatch(/<video[^>]*autoplay/i)
    }
    // Every one of them leads somewhere now.
    for (const tile of shown) {
      expect(tile).not.toContain('aria-disabled')
      expect(tile).not.toContain('Soon')
    }
    expect(html).not.toContain('Soon')
  })

  it('lists five features and five models, with the rest behind More', () => {
    const html = panel('video')
    expect(rows(html, 'Features')).toEqual(['Editing room', 'Edit with prompt', 'Swap person', 'Change location', 'Relight'])
    expect(rows(html, 'Models')).toEqual(MENUS.video.models.slice(0, 5).map((family) => family.name))
    expect(html.indexOf('>Features</h3>')).toBeLessThan(html.indexOf('>Models</h3>'))
    const toggles = [...html.matchAll(/<button[^>]*aria-expanded="(true|false)"[^>]*aria-controls="([^"]+)"[^>]*>(More|Less)</g)]
    expect(toggles.map((match) => [match[1], match[3]])).toEqual([
      ['false', 'More'],
      ['false', 'More'],
    ])
    // Each toggle names the list it opens.
    for (const [, , list] of toggles) expect(html).toContain(`<ul id="${list}"`)
    expect(html).not.toContain('Move camera')
  })

  it('opens a column in place when its More is pressed', () => {
    const html = panel('video', { expanded: { features: true, models: false } })
    expect(rows(html, 'Features')).toEqual(MENUS.video.features.map((feature) => feature.label))
    expect(rows(html, 'Models')).toHaveLength(5)
    expect(html).toMatch(/<button[^>]*aria-expanded="true"[^>]*>Less</)
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>More</)

    const all = panel('video', { expanded: { features: true, models: true } })
    expect(rows(all, 'Models')).toEqual(MENUS.video.models.map((family) => family.name))
  })

  it('marks what is still to come in the image menu, without disabling it', () => {
    const html = panel('image')
    const shown = tiles(html)
    expect(shown).toHaveLength(2)
    expect(shown[0]).toContain('Create image')
    expect(shown[0]).not.toContain('Soon')
    expect(shown[1]).toContain('Edit image')
    expect(shown[1]).toMatch(/^[^>]*type="button"[^>]*aria-disabled="true"/)
    expect(shown[1]).toMatch(/>Soon<\/span>/)
    expect(html).toMatch(/<img src="[^"]*demo\/menu\/create-image\.jpg" alt=""/)
    expect(html).not.toContain('<video')
    expect(rows(html, 'Features')).toEqual(['Create from text', 'Edit with a prompt', 'Use reference images'])
    // Making a picture has a page. Changing one does not: a tile and two features, real buttons that say why nothing happens.
    expect(html).toMatch(/<button type="button" class="[^"]*"><svg(?:(?!<\/button>).)*>Create from text<\/span><\/button>/)
    for (const label of ['Edit with a prompt', 'Use reference images']) {
      expect(html).toMatch(
        new RegExp(`<button type="button" aria-disabled="true"(?:(?!</button>).)*>${label}</span>(?:(?!</button>).)*>Soon</span></button>`),
      )
    }
    expect(html.match(/<button type="button" aria-disabled="true"/g)).toHaveLength(3)
    expect(html.match(/>Soon<\/span>/g)).toHaveLength(3)
    expect(html).not.toContain(' disabled=""')
    // Three features need no More; the models do.
    expect(html.match(/>More</g)).toHaveLength(1)
  })

  it('points the row of the model being looked at to its card', () => {
    const [first, second] = MENUS.video.models
    const html = panel('video', { activeModel: second.name })
    expect(html).toMatch(new RegExp(`<button[^>]*data-model="${second.name}"[^>]*aria-describedby="model-card"`))
    expect(html).not.toMatch(new RegExp(`<button[^>]*data-model="${first.name}"[^>]*aria-describedby`))
    expect(html.match(/aria-describedby/g)).toHaveLength(1)
    // Model rows are not marked as coming: they show the card, and pressing one opens its page.
    expect(html).not.toMatch(/<button[^>]*data-model[^>]*aria-disabled/)
    expect(html).not.toMatch(/<button[^>]*data-model[^>]*cursor-default/)
  })

  it('hands the family of a pressed model row to whoever opens its page', () => {
    interface Node {
      props?: { children?: unknown; onClick?: () => void; 'data-model'?: string }
    }
    /** Every model row in the tree the panel returns, before anything is drawn. */
    const modelRows = (node: unknown): Node[] => {
      if (Array.isArray(node)) return node.flatMap(modelRows)
      if (typeof node !== 'object' || node === null) return []
      const { props } = node as Node
      if (!props) return []
      return props['data-model'] ? [node as Node] : modelRows(props.children)
    }
    for (const id of ['image', 'video'] as const) {
      const picked: string[] = []
      const tree = MenuPanel({
        menu: MENUS[id],
        labelledBy: `nav-${id}`,
        expanded: { features: false, models: true },
        onToggle: nothing,
        activeModel: null,
        cardId: 'model-card',
        onModel: nothing,
        onAct: nothing,
        onPick: (family) => picked.push(`${family.kind}:${family.name}`),
      })
      const found = modelRows(tree)
      expect(found).toHaveLength(MENUS[id].models.length)
      for (const row of found) row.props!.onClick!()
      expect(picked).toEqual(MENUS[id].models.map((family) => `${id}:${family.name}`))
    }
  })

  it('shows the maker\'s mark on a model row, and a monogram where we hold no mark', () => {
    const html = panel('video', { expanded: { features: false, models: true } })
    const row = (name: string) => html.match(new RegExp(`<button[^>]*data-model="${name}"[^>]*>((?:(?!</button>).)*)</button>`))![1]
    expect(row('Seedance 2.5')).toMatch(/^<span aria-hidden="true" data-brand="bytedance"[^>]*style="--mark:url\(&quot;[^"]+&quot;\)"><\/span><span class="truncate">Seedance 2\.5<\/span>$/)
    expect(row('Kling 3')).toContain('data-brand="kling"')
    expect(row('Veo 3.1')).toContain('data-brand="google"')
    // Grey at rest, the accent with its row.
    expect(row('Kling 3')).toMatch(/class="[^"]*size-5[^"]*text-\[#9a9a9a\][^"]*group-hover:text-seed/)
    // Its maker is in neither source, so it keeps the monogram and borrows nobody's logo.
    expect(row('MAGI-2')).not.toContain('data-brand')
    expect(row('MAGI-2')).toMatch(/^<span[^>]*aria-hidden="true">M<\/span>/)
    expect(html).not.toContain('<img')

    const lit = panel('video', { activeModel: 'Kling 3' })
    expect(lit).toMatch(/<span aria-hidden="true" data-brand="kling" class="[^"]*text-seed/)
  })

  it('says on the card what a model can do, and nothing about price or sellers', () => {
    const family = MENUS.video.models.find((candidate) => candidate.name === 'Seedance 2.5')!
    const html = renderToStaticMarkup(createElement(ModelCard, { id: 'model-card', family }))
    expect(html).toMatch(/^<div id="model-card"/)
    expect(html).toContain('>Seedance 2.5</p>')
    expect(html).toContain('Text or image to video, up to 30 seconds.')
    const bullets = [...html.matchAll(/<li[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)([^<]+)<\/li>/g)].map((match) => match[1])
    expect(bullets).toEqual(['First and last frame', 'Reference images', 'Audio input'])
    expect(html).toContain('>Opens the Video page with this model.</p>')
    expect(html).not.toContain('Generation screens are coming')
    expect(html).not.toMatch(/\$|seller|USD/i)
    expect(html).not.toContain('<img')
    // The maker's mark in the circle, and no monogram beside it.
    expect(html).toMatch(/<span class="[^"]*size-10[^"]*" aria-hidden="true"><span aria-hidden="true" data-brand="bytedance"[^>]*><\/span><\/span>/)
  })

  it('keeps the monogram in the circle for a family whose maker has no mark', () => {
    const family = MENUS.video.models.find((candidate) => candidate.name === 'MAGI-2')!
    const html = renderToStaticMarkup(createElement(ModelCard, { id: 'model-card', family }))
    expect(html).toMatch(/<span class="[^"]*size-10[^"]*" aria-hidden="true">M<\/span>/)
    expect(html).not.toContain('data-brand')
  })

  it('writes an image model\'s card from what it takes', () => {
    const takesPictures = MENUS.image.models.find((candidate) => candidate.fromImage)!
    const textOnly = MENUS.image.models.find((candidate) => !candidate.fromImage)!
    const card = (family: typeof takesPictures) => renderToStaticMarkup(createElement(ModelCard, { id: 'c', family }))
    expect(card(takesPictures)).toContain('Edits an image you give it')
    expect(card(takesPictures)).toContain('>Opens the Image page with this model.</p>')
    expect(card(textOnly)).toContain('Text to image')
    expect(card(textOnly)).not.toContain('Edits an image you give it')
  })
})
