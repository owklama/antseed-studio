import { describe, expect, it } from 'vitest'
import { READING_BALANCES, SET_IN_APP, fundingPlan, type FundingFacts } from './funding.ts'

const WALLET = '0x1111111111111111111111111111111111111111'
const OTHER = '0x2222222222222222222222222222222222222222'

function facts(overrides: Partial<FundingFacts> = {}): FundingFacts {
  return {
    wallet: WALLET,
    walletChainId: 8453,
    walletUsdc: 5_000_000n,
    walletEth: 1_000_000_000_000_000n,
    allowance: 0n,
    operator: null,
    available: 0n,
    reserved: 0n,
    creditLimit: 500_000_000n,
    minFirstDeposit: 1_000_000n,
    amount: 1_000_000n,
    ...overrides,
  }
}

describe('funding order', () => {
  it('does nothing without a wallet', () => {
    const plan = fundingPlan(facts({ wallet: null, walletChainId: null }))
    expect(plan.setOperator).toEqual({ state: 'blocked', reason: 'Connect a wallet first' })
    expect(plan.deposit.state).toBe('blocked')
  })

  it('does nothing on another network', () => {
    const plan = fundingPlan(facts({ walletChainId: 1 }))
    expect(plan.setOperator).toEqual({ state: 'blocked', reason: 'Switch the wallet to Base' })
    expect(plan.approve.state).toBe('blocked')
  })

  it('starts with withdrawal rights: no approval or deposit before the wallet is the operator', () => {
    const plan = fundingPlan(facts())
    expect(plan.operator).toBe('unset')
    expect(plan.setOperator).toEqual({ state: 'ready' })
    expect(plan.approve).toMatchObject({ state: 'blocked', reason: expect.stringMatching(/First let this wallet withdraw/) })
    expect(plan.deposit.state).toBe('blocked')
  })

  it('then asks for approval, and holds the deposit until it is given', () => {
    const plan = fundingPlan(facts({ operator: WALLET }))
    expect(plan.setOperator).toEqual({ state: 'done' })
    expect(plan.approve).toEqual({ state: 'ready' })
    expect(plan.deposit).toEqual({ state: 'blocked', reason: 'Approve the amount first' })
  })

  it('then allows the deposit', () => {
    const plan = fundingPlan(facts({ operator: WALLET, allowance: 1_000_000n }))
    expect(plan.approve).toEqual({ state: 'done' })
    expect(plan.deposit).toEqual({ state: 'ready' })
  })

  it('matches the operator whatever the letter case of the addresses', () => {
    const mixed = '0xAbCdEf1111111111111111111111111111111111'
    expect(fundingPlan(facts({ wallet: mixed.toLowerCase(), operator: mixed })).operator).toBe('this-wallet')
  })

  it('blocks everything when another wallet is the operator, and says which', () => {
    const plan = fundingPlan(facts({ operator: OTHER, allowance: 1_000_000n, available: 2_000_000n }))
    expect(plan.operator).toBe('another-wallet')
    expect(plan.setOperator).toMatchObject({ state: 'blocked', reason: expect.stringContaining('0x2222…2222') })
    expect(plan.deposit.state).toBe('blocked')
    expect(plan.withdrawable).toBe(0n)
  })
})

describe('deposit amounts', () => {
  const ready = { operator: WALLET, allowance: 10_000_000n }

  it('needs a typed amount', () => {
    expect(fundingPlan(facts({ ...ready, amount: null })).deposit).toEqual({ state: 'blocked', reason: 'Enter an amount in USDC' })
  })

  it('holds a first deposit to the contract minimum', () => {
    expect(fundingPlan(facts({ ...ready, amount: 999_999n })).deposit).toEqual({ state: 'blocked', reason: 'The first deposit must be at least 1.0 USDC' })
    expect(fundingPlan(facts({ ...ready, amount: 1_000_000n })).deposit).toEqual({ state: 'ready' })
  })

  it('lets a top-up be smaller than the minimum, also while funds are reserved', () => {
    expect(fundingPlan(facts({ ...ready, amount: 250_000n, available: 500_000n })).deposit).toEqual({ state: 'ready' })
    expect(fundingPlan(facts({ ...ready, amount: 250_000n, reserved: 1_000_000n })).deposit).toEqual({ state: 'ready' })
  })

  it('stays under the buyer’s limit, counting what is already deposited', () => {
    const plan = fundingPlan(facts({ ...ready, walletUsdc: 900_000_000n, allowance: 900_000_000n, available: 499_500_000n, amount: 1_000_000n }))
    expect(plan.deposit).toEqual({ state: 'blocked', reason: 'This buyer can hold at most 500.0 USDC' })
  })

  it('cannot deposit more USDC than the wallet holds', () => {
    expect(fundingPlan(facts({ ...ready, walletUsdc: 400_000n })).deposit).toEqual({ state: 'blocked', reason: 'This wallet holds 0.4 USDC on Base' })
  })

  it('needs ETH for the network fee', () => {
    expect(fundingPlan(facts({ walletEth: 0n })).setOperator).toMatchObject({ state: 'blocked', reason: expect.stringMatching(/no ETH/) })
    expect(fundingPlan(facts({ ...ready, walletEth: 0n })).deposit).toMatchObject({ state: 'blocked', reason: expect.stringMatching(/no ETH/) })
  })

  it('asks for approval again when the amount is above what was approved', () => {
    const plan = fundingPlan(facts({ operator: WALLET, allowance: 1_000_000n, amount: 2_000_000n }))
    expect(plan.approve).toEqual({ state: 'ready' })
    expect(plan.deposit.state).toBe('blocked')
  })
})

describe('withdrawing', () => {
  it('offers the operator what is free, never what is reserved', () => {
    expect(fundingPlan(facts({ operator: WALLET, available: 840_750n, reserved: 1_000_000n })).withdrawable).toBe(840_750n)
  })

  it('offers nothing to a wallet that is not the operator', () => {
    expect(fundingPlan(facts({ available: 840_750n })).withdrawable).toBe(0n)
  })
})

describe('balances that are not read yet', () => {
  it('blocks every step with "reading" instead of reasoning from zeros', () => {
    const plan = fundingPlan(facts({ known: false, walletUsdc: 0n, walletEth: 0n, operator: null, amount: 1_000_000n }))
    const reading = { state: 'blocked', reason: READING_BALANCES }
    expect(plan).toEqual({ operator: 'unset', setOperator: reading, approve: reading, deposit: reading, withdrawable: 0n, known: false })
  })

  it('still asks for a wallet and for Base first', () => {
    expect(fundingPlan(facts({ known: false, wallet: null, walletChainId: null })).setOperator).toEqual({ state: 'blocked', reason: 'Connect a wallet first' })
    expect(fundingPlan(facts({ known: false, walletChainId: 1 })).deposit).toEqual({ state: 'blocked', reason: 'Switch the wallet to Base' })
  })

  it('carries no `known` once the figures are read', () => {
    expect(fundingPlan(facts())).not.toHaveProperty('known')
    expect(fundingPlan(facts({ known: true }))).not.toHaveProperty('known')
  })
})

describe('how amounts are worded', () => {
  it('states what a wallet holds exactly, never rounded up, with the unit once', () => {
    const plan = fundingPlan(facts({ operator: WALLET, walletUsdc: 495_001n, amount: 1_000_000n }))
    expect(plan.deposit).toEqual({ state: 'blocked', reason: 'This wallet holds 0.495001 USDC on Base' })
  })
})

describe("a deposit whose key is in the Antseed app", () => {
  it('leaves the first step to the app while no wallet may withdraw', () => {
    const plan = fundingPlan(facts({ keyElsewhere: true }))
    expect(plan.setOperator).toEqual({ state: 'blocked', reason: SET_IN_APP })
    expect(plan.approve).toEqual({ state: 'blocked', reason: SET_IN_APP })
    expect(plan.deposit).toEqual({ state: 'blocked', reason: SET_IN_APP })
  })

  it('deposits and withdraws as usual once this wallet is the one that may withdraw', () => {
    const plan = fundingPlan(facts({ keyElsewhere: true, operator: WALLET, available: 2_000_000n }))
    expect(plan).toMatchObject({ operator: 'this-wallet', setOperator: { state: 'done' }, approve: { state: 'ready' }, withdrawable: 2_000_000n })
  })
})
