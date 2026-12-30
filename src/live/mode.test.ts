import { describe, expect, it } from 'vitest'
import { liveMode, type ModeFacts } from './mode.ts'

const READY: ModeFacts = { walletConnected: true, chainId: 8453, client: 'open', clientError: null, sellersKnown: true, networkError: null }

describe('demo or live', () => {
  it('is live only with a wallet on Base, the buyer open and a seller list', () => {
    expect(liveMode(READY)).toEqual({ mode: 'live', blocker: null, blockerText: null })
  })

  it('names the one thing in the way, in the order a user can fix them', () => {
    expect(liveMode({ ...READY, walletConnected: false, chainId: 1, client: 'other-tab' }).blocker).toBe('no-wallet')
    expect(liveMode({ ...READY, chainId: 1, client: 'other-tab' }).blocker).toBe('wrong-network')
    expect(liveMode({ ...READY, chainId: null }).blocker).toBe('wrong-network')
    expect(liveMode({ ...READY, client: 'opening' }).blocker).toBe('starting')
    expect(liveMode({ ...READY, client: 'closed' }).blocker).toBe('starting')
    expect(liveMode({ ...READY, sellersKnown: false }).blocker).toBe('starting')
  })

  it('says the studio is open in another tab, and never calls that live', () => {
    const result = liveMode({ ...READY, client: 'other-tab' })
    expect(result).toMatchObject({ mode: 'demo', blocker: 'other-tab' })
    expect(result.blockerText).toMatch(/open in another tab/)
  })

  it('reports a relay that never answered with its own reason', () => {
    const result = liveMode({ ...READY, sellersKnown: false, networkError: 'No relay at http://127.0.0.1:8917.' })
    expect(result).toEqual({ mode: 'demo', blocker: 'relay-unreachable', blockerText: 'No relay at http://127.0.0.1:8917.' })
  })

  it('stays live when a later check fails but sellers are already known', () => {
    expect(liveMode({ ...READY, networkError: 'timeout' }).mode).toBe('live')
  })

  it('passes on why the buyer could not be opened', () => {
    expect(liveMode({ ...READY, client: 'error', clientError: 'storage is off' })).toEqual({ mode: 'demo', blocker: 'client-error', blockerText: 'storage is off' })
  })
})
