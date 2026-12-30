import { describe, expect, it } from 'vitest'
import { amountText, baseUnitsOrNull, dollars, dollarsDown, exact, parseAmount, priceWithExact } from './usdc.ts'

describe('showing USDC', () => {
  it('rounds a price up to the cent and a balance down', () => {
    expect(dollars(159_250n)).toBe('$0.16')
    expect(dollars(150_000n)).toBe('$0.15')
    expect(dollarsDown(840_750n)).toBe('$0.84')
  })

  it('names the exact amount where the cent is not enough', () => {
    expect(exact(159_250n)).toBe('0.15925 USDC')
    expect(priceWithExact(159_250n)).toBe('$0.16 (0.15925 USDC)')
  })

  it('writes an amount exactly, as it would be typed', () => {
    expect(amountText(1_000_000n)).toBe('1.00')
    expect(amountText(840_750n)).toBe('0.84075')
    expect(amountText(1n)).toBe('0.000001')
    expect(amountText(12_500_000n)).toBe('12.50')
  })
})

describe('reading USDC', () => {
  it('reads a typed amount, and refuses what is not a positive amount', () => {
    expect(parseAmount(' 1.5 ')).toBe(1_500_000n)
    expect(parseAmount('0')).toBeNull()
    expect(parseAmount('1.0000001')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
  })

  it('reads a seller’s amount only when it is a plain string of digits', () => {
    expect(baseUnitsOrNull('150000')).toBe(150_000n)
    expect(baseUnitsOrNull(150_000)).toBeNull()
    expect(baseUnitsOrNull('1.5')).toBeNull()
    expect(baseUnitsOrNull(undefined)).toBeNull()
  })
})
