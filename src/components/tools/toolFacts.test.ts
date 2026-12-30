import { describe, expect, it } from 'vitest'
import type { LiveOffer } from '../../live'
import { offersByTool } from '../../live/offers.ts'
import { TEST_OFFERS } from '../../live/testOffers.ts'
import { cheapestRate, toolFacts } from './toolFacts'

const offer = offersByTool(TEST_OFFERS).prompt![0]

const withRates = (rates: LiveOffer['rates']): LiveOffer => ({ ...offer, rates })

describe('toolFacts', () => {
  it('says how long a real edit can be and the lowest price a seller lists', () => {
    expect(toolFacts([offer])).toEqual(['2 to 45 seconds', 'From 0.0325 USDC / s'])
  })

  it('says nothing when no seller is listed, so no price is shown that nobody offers', () => {
    expect(toolFacts([])).toEqual([])
    expect(toolFacts([withRates([])])).toEqual([])
  })
})

describe('cheapestRate', () => {
  it('finds the lowest price of a second across every offer', () => {
    const dear = withRates([{ resolution: '720p', perSecond: 80_000n, perEdit: 0n, label: '0.08 USDC / s' }])
    const cheap = withRates([{ resolution: '480p', perSecond: 20_000n, perEdit: 0n, label: '0.02 USDC / s' }])
    expect(cheapestRate([dear, cheap])?.label).toBe('0.02 USDC / s')
    expect(cheapestRate([offer, dear])?.label).toBe('0.0325 USDC / s')
  })

  it('breaks a tie on the second by what is charged once', () => {
    const plus = withRates([{ resolution: '480p', perSecond: 20_000n, perEdit: 50_000n, label: '0.02 USDC / s + 0.05 USDC' }])
    const plain = withRates([{ resolution: '480p', perSecond: 20_000n, perEdit: 0n, label: '0.02 USDC / s' }])
    expect(cheapestRate([plus, plain])?.label).toBe('0.02 USDC / s')
  })

  it('is null with nothing to compare', () => {
    expect(cheapestRate([])).toBeNull()
  })
})
