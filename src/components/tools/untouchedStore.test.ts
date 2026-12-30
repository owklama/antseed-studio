import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOOLS } from '../../studio/catalog'
import type { StudioState } from '../../studio/store'
import type { Clip } from '../../studio/types'

/*
  The column on the real live store, exactly as it is before the app starts
  it: no wallet, no network, nothing loaded. The other markup tests swap the
  live store for a stand-in; this one checks that the column and the real
  store agree on the state every visitor starts in. The store is never
  started here, so it reaches no wallet and no network.
*/
vi.mock('../../studio/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../studio/store')>()
  const useStudio = Object.assign(
    <T>(selector: (state: StudioState) => T) => selector(actual.useStudio.getState()),
    actual.useStudio,
  )
  return { ...actual, useStudio }
})

const { useStudio } = await import('../../studio/store')
const { useLive } = await import('../../live')
const { SidePanel } = await import('./SidePanel')

const CLIP: Clip = { id: 'clip_room', name: 'tea-house.mp4', url: 'blob:tea-house', duration: 15, width: 1920, height: 1080, thumbnails: [] }

const studio = () => useStudio.getState()
const render = () => renderToStaticMarkup(createElement(SidePanel))

beforeEach(() => {
  vi.stubGlobal('URL', { ...URL, revokeObjectURL: vi.fn() })
  studio().closeClip()
})

afterEach(() => {
  studio().closeClip()
  vi.unstubAllGlobals()
})

describe('before the live store is started', () => {
  it('is not live, for want of a wallet', () => {
    expect(useLive.getState().mode).toBe('demo')
    expect(useLive.getState().blocker).toBe('no-wallet')
  })

  it('shows every tool, none marked: each is connected, and the sellers are not read yet', () => {
    studio().loadClip(CLIP)
    const html = render()
    for (const tool of TOOLS) expect(html, tool.kind).toContain(`>${tool.label}</span>`)
    expect(html).not.toContain('>Not available<')
    expect(html).not.toContain('not connected to the network yet')
  })

  it('opens a tool the network can run with a way to connect, and no price from nowhere', () => {
    studio().loadClip(CLIP)
    studio().setPlayhead(2)
    for (const kind of ['prompt', 'swap-person', 'location', 'relight', 'camera', 'angle', 'upscale', 'extend'] as const) {
      studio().openTool(kind)
      const html = render()
      expect(html, kind).toMatch(/<button(?![^>]*disabled="")[^>]*><span>Connect wallet<\/span><\/button>/)
      expect(html).not.toContain('$')
      expect(html).not.toContain('USDC')
    }
  })
})
