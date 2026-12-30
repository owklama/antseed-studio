import { describe, expect, it } from 'vitest'
import { networkNotice, tileGate, type NetworkFacts } from './toolGate'

const NOT_WIRED = 'Extend is not connected to the network yet. Connected so far: Edit with prompt, Relight, Change location, Move camera, Change angle, Upscale.'
const NO_SELLER = 'No seller is offering a model for Relight right now. Check again in a minute.'
const NO_WALLET = 'Connect a wallet to make real edits.'

describe('tileGate', () => {
  it('opens a tool that can make an edit', () => {
    expect(tileGate({ live: true, wired: true, tool: { available: true, reason: null } })).toEqual({ closed: false, reason: null })
  })

  it('keeps a tool the network cannot run closed in every mode, with the reason', () => {
    for (const live of [true, false]) {
      expect(tileGate({ live, wired: false, tool: { available: false, reason: NOT_WIRED } }), String(live)).toEqual({
        closed: true,
        reason: NOT_WIRED,
      })
    }
  })

  it('closes a tool no seller offers, once live', () => {
    expect(tileGate({ live: true, wired: true, tool: { available: false, reason: NO_SELLER } })).toEqual({ closed: true, reason: NO_SELLER })
  })

  it('leaves a tool open while only the wallet is in the way, since its composer is where that is fixed', () => {
    expect(tileGate({ live: false, wired: true, tool: { available: false, reason: NO_WALLET } })).toEqual({ closed: false, reason: null })
  })

  it('always has a reason to give when it is closed', () => {
    expect(tileGate({ live: true, wired: false, tool: undefined }).reason).toBe('This tool is not connected to the network yet.')
    expect(tileGate({ live: true, wired: true, tool: { available: false, reason: null } }).reason).toBe(
      'No seller is offering this right now. Check again in a minute.',
    )
  })
})

describe('networkNotice', () => {
  const facts = (overrides: Partial<NetworkFacts>): NetworkFacts => ({
    mode: 'demo',
    blocker: 'no-wallet',
    blockerText: NO_WALLET,
    network: { status: 'idle', error: null },
    ...overrides,
  })

  it('says nothing without a wallet, on the wrong network, or when all is well', () => {
    expect(networkNotice(facts({}))).toBeNull()
    expect(networkNotice(facts({ blocker: 'wrong-network', blockerText: 'Switch the wallet to Base.' }))).toBeNull()
    expect(networkNotice(facts({ mode: 'live', blocker: null, blockerText: null, network: { status: 'ready', error: null } }))).toBeNull()
    // A refresh in the background is not worth a line.
    expect(networkNotice(facts({ mode: 'live', blocker: null, blockerText: null, network: { status: 'checking', error: null } }))).toBeNull()
  })

  it('says the network is still loading, as a note', () => {
    expect(networkNotice(facts({ blocker: 'starting', blockerText: 'Looking for sellers…' }))).toEqual({
      text: 'Looking for sellers…',
      tone: 'note',
      retry: false,
    })
  })

  it('says the network is out of reach, why, and what to do, with a way to ask again', () => {
    expect(networkNotice(facts({ blocker: 'relay-unreachable', blockerText: 'fetch failed' }))).toEqual({
      text: 'The network could not be reached, so no seller is listed. The error was: fetch failed. Check your connection, then check again.',
      tone: 'problem',
      retry: true,
    })
    expect(networkNotice(facts({ blocker: 'relay-unreachable', blockerText: null }))?.text).toBe(
      'The network could not be reached, so no seller is listed. Check your connection, then check again.',
    )
  })

  it('passes on the store’s own line when the buyer could not be opened or another tab has it', () => {
    expect(networkNotice(facts({ blocker: 'client-error', blockerText: 'The connection to the network could not be opened.' }))).toEqual({
      text: 'The connection to the network could not be opened.',
      tone: 'problem',
      retry: true,
    })
    const otherTab = 'The studio is open in another tab. Close that tab, then reload this one.'
    expect(networkNotice(facts({ blocker: 'other-tab', blockerText: otherTab }))).toEqual({ text: otherTab, tone: 'problem', retry: false })
  })

  it('warns that prices may be old when a refresh fails while live', () => {
    expect(networkNotice(facts({ mode: 'live', blocker: null, blockerText: null, network: { status: 'error', error: 'timed out.' } }))).toEqual({
      text: 'The seller list could not be refreshed, so prices may be out of date. The error was: timed out.',
      tone: 'problem',
      retry: true,
    })
  })
})
