import { describe, expect, it } from 'vitest'
import type { LiveMoney, StudioMoney } from '../../live/selectors'
import { liveLayer } from '../../live/testLayer'
import { parseSpent, spentKey, spentReadout } from './spent'

const wallet = { status: 'disconnected', address: null, chainId: null, onBase: false, walletName: null, usdc: null, eth: null, allowance: null }
const buyer = { address: null, free: null, held: null, operator: null, creditLimit: null, minFirstDeposit: null, known: false }
const live = (mode: LiveMoney['mode']) => ({ mode, wallet, buyer }) as LiveMoney
const studio = (patch: Partial<StudioMoney> = {}): StudioMoney => ({
  wallet: { connected: false, address: null, balanceUsd: 0 },
  spentUsd: 0,
  layers: [],
  ...patch,
})

describe('what was spent on this video', () => {
  it('adds up the delivered real edits, to the cent rounded up, with the exact amount beside it', () => {
    const layers = [liveLayer('a', { priceUsdc: '162500' }), liveLayer('b', { priceUsdc: '159250' })]
    expect(spentReadout(studio({ layers }), live('live'))).toEqual({ label: '$0.33', exactLabel: '0.32175 USDC' })
  })

  it('counts nothing for an edit that was not delivered', () => {
    const layers = [
      liveLayer('done', { priceUsdc: '162500' }),
      liveLayer('making', { phase: 'processing', priceUsdc: '500000' }),
      liveLayer('failed', { phase: 'failed', priceUsdc: '500000' }),
    ]
    expect(spentReadout(studio({ layers }), live('live'))?.label).toBe('$0.17')
  })

  it('is zero, and still shown, with a wallet connected and nothing bought yet', () => {
    expect(spentReadout(studio(), live('live'))).toEqual({ label: '$0.00', exactLabel: '0.0 USDC' })
  })

  it('never reads the pretend figure: without a wallet there is nothing to show', () => {
    expect(spentReadout(studio({ spentUsd: 4.5 }), live('demo'))).toBeNull()
    // And with one, the pretend figure is not what is shown.
    expect(spentReadout(studio({ spentUsd: 4.5 }), live('live'))?.label).toBe('$0.00')
  })

  it('reads back from its string, which is empty for nothing to show', () => {
    const layers = [liveLayer('a', { priceUsdc: '162500' })]
    expect(parseSpent(spentKey(studio({ layers }), live('live')))).toEqual({ label: '$0.17', exactLabel: '0.1625 USDC' })
    expect(spentKey(studio(), live('demo'))).toBe('')
    expect(parseSpent('')).toBeNull()
  })
})
