import { describe, expect, it } from 'vitest'
import { paymentLimits } from './buyer.ts'

describe('the limits the payment code signs under', () => {
  it('accepts a seller\'s claimed cost only up to the buyer\'s own estimate', () => {
    expect(paymentLimits(1_000_000n).costToleranceMultiplier).toBe(1)
    expect(paymentLimits(null).costToleranceMultiplier).toBe(1)
  })

  it('signs no request above the limit for one job, and never loosens the usual ceiling', () => {
    expect(paymentLimits(40_000n).maxPerRequestUsdc).toBe(40_000n)
    expect(paymentLimits(1_000_000n).maxPerRequestUsdc).toBe(500_000n)
    expect(paymentLimits(null).maxPerRequestUsdc).toBe(500_000n)
  })
})
