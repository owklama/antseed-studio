import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Asset } from '../../library/index.ts'
import { MEMORY_ONLY_NOTICE } from '../../library/index.ts'
import { AssetsView, type AssetsViewHandlers, type AssetsViewState } from './AssetsView.tsx'
import { UNSUPPORTED_MESSAGE } from './uploads.ts'

/*
  The page drawn to a string, with no browser: nothing plays, loads or is
  measured here. This checks that each state of the page renders and says the
  right things.
*/

const asset = (id: string, change: Partial<Asset>): Asset => ({
  id,
  kind: 'image',
  origin: 'uploaded',
  name: `${id}.png`,
  mime: 'image/png',
  bytes: 293_017,
  width: 1024,
  height: 768,
  duration: null,
  createdAt: new Date(2026, 11, 25, 16, 5).getTime(),
  poster: `data:image/jpeg;base64,${id}`,
  hash: `full:1:${id}`,
  prompt: null,
  model: null,
  seller: null,
  priceUsdc: null,
  madeWith: null,
  madeFrom: null,
  ...change,
})

const STREET = asset('street', { kind: 'video', name: 'street.mp4', mime: 'video/mp4', bytes: 3_150_000, width: 1280, height: 720, duration: 12, createdAt: 1_000 })
const SKETCH = asset('sketch', {
  kind: 'video',
  origin: 'edited',
  name: 'street, pencil sketch',
  mime: 'video/mp4',
  width: 832,
  height: 480,
  duration: 5.2,
  createdAt: 4_000,
  prompt: 'turn it into a pencil sketch',
  model: 'HappyWan',
  seller: 'Example Seller',
  priceUsdc: '159250',
  madeWith: 'Edit with prompt',
  madeFrom: 'street',
})
const ANT = asset('ant', { origin: 'generated', name: 'green ant', createdAt: 3_000, prompt: 'a green ant carrying a seed', model: 'Z-Image Turbo', priceUsdc: '0', madeWith: 'Image page' })
const PHOTO = asset('photo', { name: 'photo.png', createdAt: 2_000, poster: null })
const MIXED = [STREET, SKETCH, ANT, PHOTO]

const READY: AssetsViewState = {
  status: 'ready',
  assets: [],
  notice: null,
  error: null,
  durable: true,
  space: { used: 1_200_000_000, quota: 48_000_000_000 },
  folder: { supported: true, name: null, access: null, busy: false, problem: null },
  search: '',
  origin: 'all',
  kind: 'all',
  sort: 'newest',
  selection: { ids: [], anchor: null },
  openId: null,
  uploads: [],
  dragging: false,
  confirming: null,
}

// Every handler does nothing; `inUse` answers from the list given.
const handlers = (inUse: readonly string[] = []): AssetsViewHandlers =>
  new Proxy({} as AssetsViewHandlers, { get: (_, name) => (name === 'inUse' ? (id: string) => inUse.includes(id) : () => {}) })

const page = (change: Partial<AssetsViewState>, inUse?: readonly string[]) =>
  renderToStaticMarkup(createElement(AssetsView, { state: { ...READY, ...change }, handlers: handlers(inUse) }))

/** The names on the tiles, in the order drawn. */
const tiles = (markup: string) => Array.from(markup.matchAll(/<li[^>]*data-asset="[^"]*"[^>]*>.*?aria-label="Open ([^"]*)"/g), (match) => match[1])

describe('with no files', () => {
  const markup = page({})

  it('says what the page is for in one line, and offers Upload', () => {
    expect(markup).toContain('<h1 class="font-display text-2xl leading-8 font-semibold text-ink">Assets</h1>')
    expect(markup).toContain('Pictures and videos you upload, generate or edit are kept here.')
    expect(markup.match(/Upload<\/button>/g)).toHaveLength(2)
  })

  it('shows no files, no bulk bar and no detail', () => {
    expect(markup).not.toContain('data-asset=')
    expect(markup).not.toContain('role="toolbar"')
    expect(markup).not.toContain('details"')
  })

  it('has the search box, the three choices and the room used', () => {
    expect(markup).toContain('placeholder="Search name or prompt"')
    for (const group of ['Where files came from', 'Kind of file', 'Order']) expect(markup).toContain(`aria-label="${group}"`)
    for (const word of ['Newest', 'Oldest', 'Largest']) expect(markup).toContain(`>${word}</button>`)
    for (const word of ['All assets', 'Generated', 'Edited', 'Uploaded', 'Images', 'Videos']) expect(markup).toContain(`truncate">${word}</span>`)
    expect(markup).toContain('Browser storage')
    expect(markup).toMatch(/>1\.2 GB of 48 GB<\/span>/)
    expect(markup).not.toContain('Keep my files')
  })

  it('offers a folder on disk where the browser can write to one, and names it once chosen', () => {
    expect(markup).toContain('Save to a folder</button>')
    const folder = { supported: true, name: 'Studio files', access: 'granted' as const, busy: false, problem: null }
    const chosen = page({ folder })
    expect(chosen).toContain('text-ink">Studio files</span>')
    expect(chosen).toContain('Every file is copied here')
    expect(chosen).toContain('aria-label="Stop saving to this folder"')
    expect(chosen).not.toContain('Save to a folder</button>')
    expect(page({ folder: { ...folder, busy: true } })).toContain('Copying files')
    expect(page({ folder: { ...folder, supported: false } })).not.toContain('Studio files')
  })

  it('warns in the side column while files have no copy on disk, with the reasons in a bubble', () => {
    const folder = { supported: true, name: 'Studio files', access: 'granted' as const, busy: false, problem: null }
    // Nothing to lose yet: the folder is offered without the warning.
    expect(markup).not.toContain('Only in this browser')
    expect(markup).toContain('Save a copy to disk')
    const unsaved = page({ assets: MIXED })
    expect(unsaved).toContain('Only in this browser')
    expect(unsaved).toMatch(/role="tooltip"[^>]*>Your files are kept only in this browser/)
    // The header holds no second button.
    expect(unsaved.match(/Save to a folder<\/button>/g)).toHaveLength(1)
    expect(page({ assets: MIXED, folder })).not.toContain('Your files are kept only in this browser')
    const paused = page({ assets: MIXED, folder: { ...folder, access: 'ask' } })
    expect(paused).toContain('Saving is paused')
    expect(paused).toContain('Allow saving</button>')
    expect(paused).toMatch(/role="tooltip"[^>]*>The browser wants your leave again before it writes to Studio files/)
    expect(page({ assets: MIXED, folder: { ...folder, name: null, supported: false } })).not.toContain('Only in this browser')
  })

  it('waits for the stored files before calling the library empty', () => {
    const loading = page({ status: 'loading' })
    expect(loading).toContain('Reading your files')
    expect(loading).not.toContain('are kept here')
  })
})

describe('a mixed grid', () => {
  const markup = page({ assets: MIXED })

  it('draws every file, newest first, and counts them', () => {
    expect(tiles(markup)).toEqual(['street, pencil sketch', 'green ant', 'photo.png', 'street.mp4'])
    // No count beside the title: the sections column counts each kind.
    expect(markup).not.toContain('4 files')
  })

  it('labels where each came from, the length of a video and the price of a made thing', () => {
    const sketch = markup.slice(markup.indexOf('data-asset="sketch"'), markup.indexOf('data-asset="ant"'))
    expect(sketch).toContain('>Edited</span>')
    expect(sketch).toContain('0:05')
    expect(sketch).toContain('$0.16')
    const ant = markup.slice(markup.indexOf('data-asset="ant"'), markup.indexOf('data-asset="photo"'))
    expect(ant).toContain('>Generated</span>')
    expect(ant).toContain('>Free</span>')
    const photo = markup.slice(markup.indexOf('data-asset="photo"'), markup.indexOf('data-asset="street"'))
    expect(photo).toContain('>Uploaded</span>')
    expect(photo).not.toContain('$')
  })

  it('keeps each tile in the shape of its file and gives each a box to tick', () => {
    expect(markup).toMatch(/<li data-asset="street" class="group relative aspect-video /)
    expect(markup.match(/type="checkbox"/g)).toHaveLength(4)
    expect(markup).toContain('aria-label="Select photo.png"')
  })

  it('loads no video until a tile is pointed at', () => {
    expect(markup).not.toContain('<video')
  })

  it('counts each section in the column, and puts the files under the day they were added', () => {
    const column = markup.slice(markup.indexOf('aria-label="Sections"'), markup.indexOf('<main'))
    expect(column).toMatch(/All assets<\/span><span[^>]*>4</)
    expect(column).toMatch(/Uploaded<\/span><span[^>]*>2</)
    expect(column).toMatch(/Videos<\/span><span[^>]*>2</)
    expect(markup).toMatch(/<h2[^>]*>[A-Z][a-z]+ \d+, 19(69|70)<\/h2>/)
    expect(page({ assets: MIXED, sort: 'largest' })).not.toContain('<h2')
  })

  it('says where the files live', () => {
    expect(markup).toContain('Files live in this browser on this device.')
    expect(markup).toContain('Nothing is uploaded anywhere.')
  })

  it('filters by origin and kind, searches names and prompts, and sorts', () => {
    expect(tiles(page({ assets: MIXED, origin: 'uploaded' }))).toEqual(['photo.png', 'street.mp4'])
    expect(tiles(page({ assets: MIXED, kind: 'video', sort: 'oldest' }))).toEqual(['street.mp4', 'street, pencil sketch'])
    expect(tiles(page({ assets: MIXED, search: 'SEED' }))).toEqual(['green ant'])
    expect(tiles(page({ assets: MIXED, sort: 'largest' }))[0]).toBe('street.mp4')
    expect(page({ assets: MIXED, origin: 'uploaded' })).not.toContain('2 of 4 files')
  })

  it('says so when nothing matches, and offers to clear the filters', () => {
    const nothing = page({ assets: MIXED, search: 'zebra' })
    expect(nothing).toContain('No assets found')
    expect(nothing).toContain('No matches for “zebra”.')
    expect(nothing).toContain('Clear filters')
    expect(nothing).not.toContain('data-asset=')
  })
})

describe('with files ticked', () => {
  const markup = page({ assets: MIXED, selection: { ids: ['ant', 'street'], anchor: 'street' } })

  it('brings up the bulk bar with the count, Download and Delete', () => {
    const bar = markup.slice(markup.indexOf('role="toolbar"'))
    expect(bar).toContain('2 selected')
    expect(bar).toContain('Select all')
    expect(bar).toMatch(/Download<\/button>/)
    expect(bar).toMatch(/Delete<\/button>/)
    expect(bar).toContain('aria-label="Clear selection"')
  })

  it('ticks the boxes of those files only', () => {
    expect(markup.match(/type="checkbox"[^>]*checked=""/g)).toHaveLength(2)
    expect(markup).toMatch(/aria-label="Select green ant"[^>]*checked=""/)
    expect(markup).not.toMatch(/aria-label="Select photo.png"[^>]*checked=""/)
  })

  it('leaves out a ticked file the filters hide, and drops "Select all" when all are ticked', () => {
    expect(page({ assets: MIXED, kind: 'image', selection: { ids: ['ant', 'street'], anchor: 'ant' } })).toContain('1 selected')
    const all = page({ assets: MIXED, selection: { ids: MIXED.map((each) => each.id), anchor: null } })
    expect(all).toContain('4 selected')
    expect(all).not.toContain('Select all')
  })
})

describe('with a file open', () => {
  const markup = page({ assets: MIXED, openId: 'sketch' })
  const detail = markup.slice(markup.indexOf('aria-label="street, pencil sketch, details"'))

  it('shows the facts of the file', () => {
    expect(detail).toContain('aria-label="Name"')
    expect(detail).toContain('value="street, pencil sketch"')
    for (const fact of ['293 KB', '832 × 480', '0:05', '>Edited</dd>']) expect(detail).toContain(fact)
    for (const label of ['Size', 'Dimensions', 'Length', 'Added', 'Origin']) expect(detail).toContain(`>${label}</dt>`)
  })

  it('shows how it was made: prompt with a copy button, model, seller, exact price, and what it was made from', () => {
    expect(detail).toContain('turn it into a pencil sketch')
    expect(detail).toMatch(/Copy<\/span><\/button>/)
    expect(detail).toContain('HappyWan')
    expect(detail).toContain('Example Seller')
    expect(detail).toContain('0.15925 USDC')
    expect(detail).toContain('Edit with prompt')
    expect(detail).toMatch(/Made from<\/dt>.*<button[^>]*>street\.mp4<\/button>/)
  })

  it('offers the editing room for a video, with Download and Delete', () => {
    expect(detail).toContain('Open in editing room')
    expect(detail).not.toContain('Animate')
    expect(detail).toMatch(/Download<\/button>/)
    expect(detail).toMatch(/Delete<\/button>/)
    expect(detail).toContain('aria-label="Close"')
  })

  it('offers Animate and the Image page for a picture, and none of the made-thing facts for an upload', () => {
    const photo = page({ assets: MIXED, openId: 'photo' })
    const panel = photo.slice(photo.indexOf('aria-label="photo.png, details"'))
    expect(panel).toContain('Animate')
    expect(panel).toContain('Use in Image page')
    expect(panel).not.toContain('Open in editing room')
    for (const label of ['Prompt', 'Model', 'Seller', 'Price', 'Made from', 'Length']) expect(panel).not.toContain(`>${label}<`)
  })

  it('says so when the source of a made thing is gone', () => {
    expect(page({ assets: [SKETCH], openId: 'sketch' })).toContain('No longer in your files')
  })

  it('steps to the next file but not past the ends', () => {
    expect(detail).toMatch(/<button[^>]*aria-label="Previous file"[^>]*disabled=""/)
    expect(detail).not.toMatch(/<button[^>]*aria-label="Next file"[^>]*disabled=""/)
  })

  it('hides the bulk bar, and shows a problem beside the actions', () => {
    const busy = page({ assets: MIXED, openId: 'street', selection: { ids: ['ant'], anchor: 'ant' }, error: 'Videos can be up to 10 minutes. This one is longer.' })
    expect(busy).not.toContain('role="toolbar"')
    expect(busy).toMatch(/role="alert"[^>]*>Videos can be up to 10 minutes/)
  })

  it('closes by itself when the open file no longer exists', () => {
    expect(page({ assets: MIXED, openId: 'deleted' })).not.toContain('details"')
  })
})

describe('deleting', () => {
  it('asks first, names the file and says it cannot be undone', () => {
    const markup = page({ assets: MIXED, confirming: ['street'] })
    expect(markup).toContain('Delete this file?')
    expect(markup).toMatch(/<span[^>]*>street\.mp4<\/span> will be removed from this browser\./)
    expect(markup).toContain('This cannot be undone')
    expect(markup).not.toContain('in use by a project')
  })

  it('counts several', () => {
    const markup = page({ assets: MIXED, confirming: ['street', 'ant', 'gone'] })
    expect(markup).toContain('Delete 2 files?')
    expect(markup).toContain('2 files will be removed from this browser.')
  })

  it('says so when an open project still uses the file', () => {
    const one = page({ assets: MIXED, confirming: ['street'] }, ['street'])
    expect(one).toMatch(/<span[^>]*>street\.mp4<\/span> is in use by a project that is open now\./)
    const two = page({ assets: MIXED, confirming: ['street', 'ant', 'photo'] }, ['street', 'ant'])
    expect(two).toContain('2 of these are in use by a project that is open now.')
  })
})

describe('adding files', () => {
  it('shows each file with its step, and each refusal with its reason', () => {
    const markup = page({
      assets: MIXED,
      uploads: [
        { key: '1', name: 'done.png', bytes: 293_017, state: 'stored', message: null },
        { key: '2', name: 'clip.mp4', bytes: 31_500_000, state: 'storing', message: null },
        { key: '3', name: 'notes.pdf', bytes: 1_000, state: 'refused', message: UNSUPPORTED_MESSAGE },
        { key: '4', name: 'later.png', bytes: 2_000, state: 'waiting', message: null },
      ],
    })
    const tray = markup.slice(markup.indexOf('aria-label="Uploads"'))
    expect(tray).toContain('Adding 3 of 4')
    expect(tray).toContain('31.5 MB')
    expect(tray).toMatch(/role="progressbar"[^>]*aria-label="Adding clip.mp4"[^>]*aria-valuenow="80"/)
    expect(tray).toContain(UNSUPPORTED_MESSAGE)
    expect(tray).toMatch(/data-state="stored"(?:(?!<\/li>).)*Added/)
    expect(tray.match(/role="progressbar"/g)).toHaveLength(2)
  })

  it('shows where to drop while files are dragged over the page', () => {
    expect(page({ dragging: true })).toContain('Drop pictures and videos to add them')
    expect(page({})).not.toContain('Drop pictures and videos')
  })
})

describe('storage', () => {
  it('says plainly when files will not outlast the tab', () => {
    const markup = page({ durable: false, notice: MEMORY_ONLY_NOTICE, space: null })
    expect(markup).toContain('last until this tab closes')
    expect(markup).toContain('Stored in this browser')
  })

  it('shows a failed action above the grid', () => {
    expect(page({ assets: MIXED, error: 'The files could not be deleted (blocked).' })).toMatch(/role="alert"[^>]*>The files could not be deleted/)
  })
})
