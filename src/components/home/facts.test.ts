import { describe, expect, it } from 'vitest'
import type { ModelFamily } from '../../network/modelFamilies'
import { NETWORK_FAMILIES } from '../chrome/networkFamilies'
import {
  familyBadge,
  familyFact,
  fundingAction,
  pickFamilies,
  networkNote,
  toolBadge,
} from './facts'

function family(partial: Partial<ModelFamily>): ModelFamily {
  return {
    name: 'Model',
    kind: 'video',
    monogram: 'M',
    fromText: true,
    fromImage: true,
    firstAndLastFrame: false,
    referenceImages: false,
    audioInput: false,
    maxSeconds: null,
    topResolution: null,
    ...partial,
  }
}

describe('the payment card button', () => {
  it('asks for a wallet first, whatever else is known', () => {
    expect(fundingAction({ connected: false, known: false, free: null })).toBe('connect')
    expect(fundingAction({ connected: false, known: true, free: 5_000_000n })).toBe('connect')
  })

  it('asks for funds only of a deposit known to be empty', () => {
    expect(fundingAction({ connected: true, known: true, free: 0n })).toBe('fund')
    // Still being read: not called empty.
    expect(fundingAction({ connected: true, known: false, free: null })).toBe('edit')
    expect(fundingAction({ connected: true, known: false, free: 0n })).toBe('edit')
  })

  it('leads to the editor once there is something to spend', () => {
    expect(fundingAction({ connected: true, known: true, free: 1n })).toBe('edit')
    expect(fundingAction({ connected: true, known: true, free: 840_750n })).toBe('edit')
  })
})

describe('the word about the network', () => {
  it('says nothing while the relay is asked, or once it has answered', () => {
    expect(networkNote('idle')).toBeNull()
    expect(networkNote('checking')).toBeNull()
    expect(networkNote('ready')).toBeNull()
  })

  it('says quietly that the network could not be reached', () => {
    expect(networkNote('error')).toBe('Network not reachable')
  })
})

describe('the six models', () => {
  it('takes the three most offered video families, then the three most offered image families', () => {
    const picked = pickFamilies(NETWORK_FAMILIES)
    expect(picked.map((item) => item.kind)).toEqual(['video', 'video', 'video', 'image', 'image', 'image'])
    const first = (kind: ModelFamily['kind']) => NETWORK_FAMILIES.filter((item) => item.kind === kind).slice(0, 3)
    expect(picked).toEqual([...first('video'), ...first('image')])
  })

  it('keeps the order it was given within a kind, and lists what there is when a kind is short', () => {
    const list = [
      family({ name: 'I1', kind: 'image' }),
      family({ name: 'V1' }),
      family({ name: 'I2', kind: 'image' }),
      family({ name: 'V2' }),
    ]
    expect(pickFamilies(list).map((item) => item.name)).toEqual(['V1', 'V2', 'I1', 'I2'])
    expect(pickFamilies(list, 1).map((item) => item.name)).toEqual(['V1', 'I1'])
    expect(pickFamilies([])).toEqual([])
  })
})

describe('a model card', () => {
  it('wears its largest picture size, or nothing when the catalog does not say', () => {
    expect(familyBadge(family({ topResolution: '4K' }))).toBe('4K')
    expect(familyBadge(family({ topResolution: '1080p' }))).toBe('1080p')
    expect(familyBadge(family({ kind: 'image', topResolution: null }))).toBeNull()
  })

  it('wears "Free" only when told the network has a free offer for it', () => {
    const turbo = family({ name: 'Z-Image Turbo', kind: 'image' })
    expect(familyBadge(turbo)).toBeNull()
    expect(familyBadge(turbo, new Set(['Z-Image Turbo']))).toBe('Free')
    // Free says more than a size does.
    expect(familyBadge(family({ name: 'Wan 3.0', topResolution: '4K' }), new Set(['Wan 3.0']))).toBe('Free')
    expect(familyBadge(family({ name: 'Wan 3.0', topResolution: '4K' }), new Set(['Z-Image Turbo']))).toBe('4K')
  })

  it('never wears a word of praise', () => {
    const badges = NETWORK_FAMILIES.map((item) => familyBadge(item, new Set(['Z-Image Turbo'])))
    for (const badge of badges) expect(badge === null || /^(Free|4K|2K|\d+p)$/.test(badge)).toBe(true)
  })

  it('says in one line what the model takes and how long a clip it makes', () => {
    expect(familyFact(family({ maxSeconds: 30 }))).toBe('Video · up to 30s · text or image')
    expect(familyFact(family({ fromText: false, maxSeconds: 10 }))).toBe('Video · up to 10s · image')
    expect(familyFact(family({ fromImage: false }))).toBe('Video · text')
    expect(familyFact(family({ kind: 'image', fromImage: true }))).toBe('Image · from text · edits yours')
    expect(familyFact(family({ kind: 'image', fromImage: false }))).toBe('Image · from text')
  })
})

describe('a tool card', () => {
  it('says Soon of a tool that is not connected to the network, in either mode', () => {
    expect(toolBadge({ wired: false, available: false, live: false })).toBe('soon')
    expect(toolBadge({ wired: false, available: false, live: true })).toBe('soon')
  })

  it('says Live of a connected tool, also before a wallet connects', () => {
    expect(toolBadge({ wired: true, available: true, live: true })).toBe('live')
    expect(toolBadge({ wired: true, available: false, live: false })).toBe('live')
  })

  it('says so when the studio is live and no seller offers the tool', () => {
    expect(toolBadge({ wired: true, available: false, live: true })).toBe('no-seller')
  })
})
