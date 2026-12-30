import { Wallet } from 'ethers'
import { describe, expect, it } from 'vitest'
import type { BuyerAccount } from '../../network/wallet.ts'
import { agentFundingPlan, readAgentLink, type AgentLink } from './fundingPlan.ts'

const AGENT = Wallet.createRandom().address
const WALLET = Wallet.createRandom().address
const OTHER = Wallet.createRandom().address
const SIG = `0x${'ab'.repeat(65)}`

const empty: BuyerAccount = { available: 0n, reserved: 0n, operator: null, operatorNonce: 0n, creditLimit: 50_000_000n, minFirstDeposit: 1_000_000n }
const link: AgentLink = { agent: AGENT, wallet: WALLET, grant: { nonce: 0n, signature: SIG } }
const funded = { address: WALLET, chainId: 8453, usdc: 20_000_000n, eth: 10n ** 15n, allowance: 0n }

describe('the funding link', () => {
  it('is read from what follows the #', () => {
    expect(readAgentLink(`#agent=${AGENT.toLowerCase()}&wallet=${WALLET}&nonce=0&sig=${SIG}`)).toEqual(link)
  })

  it('carries no grant once the wallet can already withdraw', () => {
    expect(readAgentLink(`#agent=${AGENT}&wallet=${WALLET}`)).toEqual({ agent: AGENT, wallet: WALLET, grant: null })
  })

  it('is none when the page has none, or when an address in it is not one', () => {
    expect(readAgentLink('')).toBeNull()
    expect(readAgentLink('#/image')).toBeNull()
    expect(readAgentLink(`#agent=${AGENT}`)).toBeNull()
    expect(readAgentLink(`#agent=0x123&wallet=${WALLET}`)).toBeNull()
  })

  it('drops a signature that is not one instead of sending it to a wallet', () => {
    expect(readAgentLink(`#agent=${AGENT}&wallet=${WALLET}&nonce=0&sig=0x1234`)?.grant).toBeNull()
    expect(readAgentLink(`#agent=${AGENT}&wallet=${WALLET}&nonce=abc&sig=${SIG}`)?.grant).toBeNull()
  })
})

describe('the steps to fund an agent', () => {
  it('start with naming the wallet, then allow, then deposit', () => {
    const first = agentFundingPlan({ link, account: empty, wallet: funded, amount: 5_000_000n })
    expect(first.setOperator).toEqual({ state: 'ready' })
    expect(first.deposit.state).toBe('blocked')

    const named = { ...empty, operator: WALLET, operatorNonce: 1n }
    const second = agentFundingPlan({ link, account: named, wallet: funded, amount: 5_000_000n })
    expect(second).toMatchObject({ operator: 'this-wallet', setOperator: { state: 'done' }, approve: { state: 'ready' } })

    const third = agentFundingPlan({ link, account: named, wallet: { ...funded, allowance: 5_000_000n }, amount: 5_000_000n })
    expect(third).toMatchObject({ approve: { state: 'done' }, deposit: { state: 'ready' } })
  })

  it('wait while Base is being read', () => {
    expect(agentFundingPlan({ link, account: null, wallet: funded, amount: 5_000_000n }).known).toBe(false)
    expect(agentFundingPlan({ link, account: empty, wallet: { ...funded, usdc: null }, amount: 5_000_000n }).known).toBe(false)
  })

  it('ask for a wallet, and for Base', () => {
    const none = agentFundingPlan({ link, account: empty, wallet: { address: null, chainId: null, usdc: null, eth: null, allowance: null }, amount: null })
    expect(none.setOperator).toEqual({ state: 'blocked', reason: 'Connect a wallet first' })
    expect(agentFundingPlan({ link, account: empty, wallet: { ...funded, chainId: 1 }, amount: null }).setOperator).toEqual({ state: 'blocked', reason: 'Switch the wallet to Base' })
  })

  it('never name a wallet the agent key did not sign for', () => {
    const plan = agentFundingPlan({ link, account: empty, wallet: { ...funded, address: OTHER }, amount: 5_000_000n })
    expect(plan.setOperator.state).toBe('blocked')
    expect(plan.setOperator.state === 'blocked' && plan.setOperator.reason).toMatch(new RegExp(`made for ${WALLET}`))
    expect(plan.deposit.state).toBe('blocked')
  })

  it('refuse a link signed for an earlier state, or one with no signature', () => {
    const moved = agentFundingPlan({ link, account: { ...empty, operatorNonce: 3n }, wallet: funded, amount: 5_000_000n })
    expect(moved.setOperator).toEqual({ state: 'blocked', reason: 'This funding link is out of date. Run "pnpm mcp fund" again for a new one.' })
    expect(agentFundingPlan({ link: { ...link, grant: null }, account: empty, wallet: funded, amount: 5_000_000n }).setOperator.state).toBe('blocked')
  })

  it('keep deposits off when another wallet is the one that can withdraw', () => {
    const plan = agentFundingPlan({ link, account: { ...empty, operator: OTHER }, wallet: funded, amount: 5_000_000n })
    expect(plan.operator).toBe('another-wallet')
    expect(plan.deposit).toEqual({ state: 'blocked', reason: 'Deposits are off: the funds could only be withdrawn by another wallet' })
    expect(plan.withdrawable).toBe(0n)
  })

  it('let the naming wallet take the free deposit back', () => {
    const plan = agentFundingPlan({ link, account: { ...empty, operator: WALLET, available: 3_000_000n, reserved: 500_000n }, wallet: funded, amount: null })
    expect(plan.withdrawable).toBe(3_000_000n)
  })
})
