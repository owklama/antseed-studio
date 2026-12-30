import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BrandMark } from './BrandMark'
import { BRANDS, brandFor, type BrandId } from './brands'

/** Every drawing in this folder, by file name, as text. */
const FILES = import.meta.glob<string>('./*.svg', { query: '?raw', import: 'default', eager: true })
const drawn = Object.keys(FILES)
  .map((path) => path.replace(/^\.\/|\.svg$/g, ''))
  .sort()

describe('the marks we hold', () => {
  it('are one drawing for each brand, with none missing and none left over', () => {
    expect(drawn).toEqual(Object.keys(BRANDS).sort())
    for (const [id, brand] of Object.entries(BRANDS)) {
      expect(brand.id).toBe(id)
      expect(brand.name).not.toBe('')
      expect(brand.src, id).toMatch(new RegExp(`${id}[^/]*\\.svg|^data:image/svg\\+xml`))
    }
  })

  it('are single colour, on the common box, and carry nothing but shapes', () => {
    for (const [path, svg] of Object.entries(FILES)) {
      expect(svg, path).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><g transform="translate\([\d. -]+\) scale\([\d.]+\)">/)
      // No colour of its own anywhere, and nothing that loads or runs.
      expect(svg, path).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|stroke=|style=|gradient|<defs|<image|<script|<use|href|url\(/i)
      expect(svg.match(/fill="[^"]*"/g), path).toEqual(['fill="currentColor"'])
      expect(svg, path).toMatch(/<path /)
    }
  })
})

describe('brandFor', () => {
  const wears = (name: string) => brandFor(name)?.id ?? null

  it('finds the maker of each family the network offers', () => {
    const expected: Record<string, BrandId> = {
      'Seedance 2.6': 'bytedance',
      'Seedance 2.0': 'bytedance',
      'Seedream 5.5': 'bytedance',
      HappyWan: 'alibaba',
      'Wan 3.0': 'alibaba',
      'Z-Image Turbo': 'alibaba',
      'Qwen Image 3': 'qwen',
      'Kling 4': 'kling',
      'MiniMax H3': 'minimax',
      'MiniMax H3 Image': 'minimax',
      'Grok Imagine Video': 'grok',
      'Grok Imagine Image': 'grok',
      'Gemini Omni Flash': 'gemini',
      'Nano Banana Pro': 'gemini',
      'Veo 3.1': 'google',
      'GPT Image 2.6': 'openai',
      'FLUX 3': 'bfl',
      'Hunyuan Image 3': 'hunyuan',
      'Ideogram 4.6': 'ideogram',
      'Krea 2': 'krea',
      'Muse Image': 'meta',
    }
    for (const [name, id] of Object.entries(expected)) expect(wears(name), name).toBe(id)
  })

  it('gives nothing for a maker we hold no mark for, or a name it does not know', () => {
    expect(wears('MAGI-2')).toBeNull()
    expect(wears('Something New 1')).toBeNull()
    expect(wears('')).toBeNull()
  })

  it('reads the start of the name only, so a name that mentions a maker does not borrow its mark', () => {
    expect(wears('Not Kling')).toBeNull()
    expect(wears('Wanderer 2')).toBeNull()
    expect(wears('Klingon')).toBeNull()
  })

  it('does not mind case or how the name is spaced', () => {
    expect(wears('  seedance 2.5 ')).toBe('bytedance')
    expect(wears('gpt-image-2')).toBe('openai')
    expect(wears('nano-banana-2')).toBe('gemini')
    expect(wears('Z Image Turbo')).toBe('alibaba')
  })
})

describe('BrandMark', () => {
  it('draws the mark as a mask in the text colour, for the eye only', () => {
    const html = renderToStaticMarkup(createElement(BrandMark, { brand: BRANDS.openai, className: 'size-5 text-white' }))
    expect(html).toMatch(/^<span aria-hidden="true" data-brand="openai" class="[^"]*bg-current[^"]*size-5 text-white"/)
    expect(html).toContain('[mask:var(--mark)_center/contain_no-repeat]')
    // The drawing itself, once.
    expect(html).toMatch(/ style="--mark:url\(&quot;[^"]+&quot;\)"><\/span>$/)
    expect(html.match(/url\(/g)).toHaveLength(1)
    expect(html).not.toContain('<img')
  })
})
