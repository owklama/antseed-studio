import { describe, expect, it } from 'vitest'
import { pageFromOldHash, pageFromPath, pathForPage, usePage } from './page'

describe('the address of a page', () => {
  it('reads the page from the path and falls back to home', () => {
    expect(pageFromPath('/image')).toBe('image')
    expect(pageFromPath('/video/')).toBe('video')
    expect(pageFromPath('/assets')).toBe('assets')
    expect(pageFromPath('/studio')).toBe('edit')
    expect(pageFromPath('/Studio')).toBe('edit')
    // The editing room's older name still lands on it.
    expect(pageFromPath('/edit')).toBe('edit')
    expect(pageFromPath('/')).toBe('home')
    expect(pageFromPath('')).toBe('home')
    expect(pageFromPath('/home')).toBe('home')
    expect(pageFromPath('/nowhere')).toBe('home')
  })

  it('gives every page a plain path, with no hash in it', () => {
    expect(pathForPage('home')).toBe('/')
    expect(pathForPage('edit')).toBe('/studio')
    expect(pathForPage('image')).toBe('/image')
    for (const page of ['home', 'edit', 'image', 'video', 'assets', 'mcp'] as const) expect(pageFromPath(pathForPage(page))).toBe(page)
  })

  it('still understands a saved address of the old kind, and nothing else in a hash', () => {
    expect(pageFromOldHash('#/image')).toBe('image')
    expect(pageFromOldHash('#video')).toBe('video')
    expect(pageFromOldHash('#/edit')).toBe('edit')
    expect(pageFromOldHash('#/video?x=1')).toBe('video')
    expect(pageFromOldHash('')).toBeNull()
    expect(pageFromOldHash('#')).toBeNull()
    expect(pageFromOldHash('#/nowhere')).toBeNull()
  })
})

describe('going to a page', () => {
  it('shows the page and hands over a requested model once', () => {
    usePage.getState().goTo('video', 'Seedance 2.5')
    expect(usePage.getState().page).toBe('video')
    expect(usePage.getState().takeRequestedModel()).toBe('Seedance 2.5')
    expect(usePage.getState().takeRequestedModel()).toBeNull()
    usePage.getState().goTo('edit')
    expect(usePage.getState().page).toBe('edit')
    expect(usePage.getState().requestedModel).toBeNull()
  })
})
