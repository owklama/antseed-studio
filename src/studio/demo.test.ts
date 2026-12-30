import { describe, expect, it } from 'vitest'
import { TOOLS } from './catalog'
import { DEMO, toolPreview } from './demo'

describe('the example video', () => {
  it('gives every tool its own preview clip and first frame', () => {
    const urls = TOOLS.map((tool) => toolPreview(tool.kind).url)
    expect(new Set(urls).size).toBe(TOOLS.length)
    for (const tool of TOOLS) {
      const preview = toolPreview(tool.kind)
      expect(preview.url).toMatch(new RegExp(`demo/tools/${tool.kind}\\.mp4$`))
      expect(preview.posterUrl).toMatch(new RegExp(`demo/tools/${tool.kind}\\.jpg$`))
    }
  })

  it('shows a before and after for edits that change the picture in place, and the whole frame for moves', () => {
    expect(toolPreview('relight').split).toBe(true)
    expect(toolPreview('camera').split).toBe(false)
    expect(toolPreview('extend').split).toBe(false)
  })

  it('lists film-strip frames and timeline thumbnails', () => {
    expect(DEMO.frames).toHaveLength(12)
    expect(DEMO.thumbnails).toHaveLength(24)
    expect(DEMO.frames[0]).toMatch(/demo\/frames\/01\.jpg$/)
  })
})
