import { describe, expect, it } from 'vitest'
import { RESULT_FILE_DELETED, balanceView, layerPriceLabel, layerStatusText, spentUsdc, spentView, type LiveMoney, type StudioMoney } from './selectors.ts'
import { liveLayer } from './testLayer.ts'

const DEMO_LIVE: LiveMoney = {
  mode: 'demo',
  wallet: { status: 'disconnected', address: null, chainId: null, onBase: false, walletName: null, usdc: null, eth: null, allowance: null },
  buyer: { address: null, free: null, held: null, operator: null, creditLimit: null, minFirstDeposit: null, known: false },
}
const WALLET = '0x1111111111111111111111111111111111111111'
const LIVE: LiveMoney = {
  mode: 'live',
  wallet: { ...DEMO_LIVE.wallet, status: 'connected', address: WALLET, chainId: 8453, onBase: true },
  buyer: { ...DEMO_LIVE.buyer, address: '0x2222222222222222222222222222222222222222', free: 840_750n, held: 159_250n, known: true },
}
const studio = (change: Partial<StudioMoney> = {}): StudioMoney => ({ wallet: { connected: true, address: '0xdemo', balanceUsd: 12 }, spentUsd: 1.3, layers: [], ...change })

describe('the balance to show', () => {
  it('is the pretend wallet in demo mode, marked as pretend', () => {
    expect(balanceView(studio(), DEMO_LIVE)).toEqual({ connected: true, pretend: true, address: '0xdemo', label: '$12.00', exactLabel: '$12.00', freeUsdc: null, heldUsdc: null })
    expect(balanceView(studio({ wallet: { connected: false, address: '0xdemo', balanceUsd: 12 } }), DEMO_LIVE)).toMatchObject({ connected: false, label: null, address: null })
  })

  it('is the real free deposit in live mode, rounded down, with the exact amount beside it', () => {
    expect(balanceView(studio(), LIVE)).toEqual({ connected: true, pretend: false, address: WALLET, label: '$0.84', exactLabel: '0.84075 USDC', freeUsdc: 840_750n, heldUsdc: 159_250n })
  })

  it('never shows pretend funds once a real wallet is connected, even before it is live', () => {
    const wrongNetwork: LiveMoney = { ...LIVE, mode: 'demo', wallet: { ...LIVE.wallet, chainId: 1, onBase: false }, buyer: { ...LIVE.buyer, free: null, held: null, known: false } }
    expect(balanceView(studio(), wrongNetwork)).toMatchObject({ pretend: false, address: WALLET, label: '…', exactLabel: null, freeUsdc: null })
  })
})

describe('what was spent', () => {
  const layers = [
    liveLayer('a', { priceUsdc: '159250' }),
    liveLayer('b', { priceUsdc: '162500' }),
    liveLayer('running', { phase: 'processing', priceUsdc: '500000' }),
    liveLayer('failed', { phase: 'failed', priceUsdc: '500000' }),
    { ...liveLayer('sample'), live: undefined, priceUsd: 3 },
  ]

  it('counts delivered real edits only, exactly', () => {
    expect(spentUsdc(layers)).toBe(321_750n)
    expect(spentView(studio({ layers }), LIVE)).toEqual({ pretend: false, label: '$0.33', exactLabel: '0.32175 USDC' })
  })

  it('is the pretend total in demo mode', () => {
    expect(spentView(studio({ layers }), DEMO_LIVE)).toEqual({ pretend: true, label: '$1.30', exactLabel: '$1.30' })
  })
})

describe('labels for one layer', () => {
  it('prices a real edit exactly and a sample in dollars', () => {
    expect(layerPriceLabel(liveLayer('a', { priceUsdc: '159250' }))).toBe('0.15925 USDC')
    expect(layerPriceLabel({ priceUsd: 0.65 })).toBe('$0.65')
  })

  it('names the phase of a real edit instead of a percentage', () => {
    expect(layerStatusText(liveLayer('a', { phase: 'preparing' }))).toBe('Preparing')
    expect(layerStatusText(liveLayer('a', { phase: 'processing' }))).toBe('Making the video')
    expect(layerStatusText(liveLayer('a', { phase: 'price-check' }))).toBe('Price changed')
    expect(layerStatusText(liveLayer('a'))).toBe('Ready')
    expect(layerStatusText(liveLayer('a', {}, { enabled: false }))).toBe('Hidden')
    expect(layerStatusText(liveLayer('a', { phase: 'failed' }))).toBe('Failed')
  })

  it('says how much has arrived while downloading, the same way everywhere', () => {
    expect(layerStatusText(liveLayer('a', { phase: 'downloading', bytes: 0 }))).toBe('Downloading')
    expect(layerStatusText(liveLayer('a', { phase: 'downloading', bytes: 99_999 }))).toBe('Downloading')
    expect(layerStatusText(liveLayer('a', { phase: 'downloading', bytes: 100_000 }))).toBe('Downloading 0.1 MB')
    expect(layerStatusText(liveLayer('a', { phase: 'downloading', bytes: 1_240_000 }))).toBe('Downloading 1.2 MB')
    expect(layerStatusText(liveLayer('a', { phase: 'downloading', bytes: 12_960_000 }))).toBe('Downloading 13.0 MB')
    // Only while downloading: a delivered edit does not carry its size in the status.
    expect(layerStatusText(liveLayer('a', { phase: 'delivered', bytes: 1_240_000 }))).toBe('Ready')
  })

  it('says a delivered edit lost its file, shown or hidden, without calling it failed', () => {
    expect(layerStatusText(liveLayer('a', { missing: true, resultId: null }))).toBe('The file was deleted from Assets')
    expect(layerStatusText(liveLayer('a', { missing: true, resultId: null }, { enabled: false }))).toBe('The file was deleted from Assets')
    expect(layerStatusText(liveLayer('a', { missing: false }))).toBe('Ready')
    expect(RESULT_FILE_DELETED).toBe('The file was deleted from Assets')
  })

  it('keeps the percentage for a sample edit', () => {
    expect(layerStatusText({ status: 'rendering', progress: 0.425, enabled: true })).toBe('Rendering 42%')
    expect(layerStatusText({ status: 'ready', progress: 1, enabled: false })).toBe('Hidden')
  })
})
