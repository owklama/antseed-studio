import { describe, expect, it } from 'vitest'
import { makeWagmiConfig, walletGroups } from './wagmi.ts'

describe('the wallet configuration', () => {
  it('builds with no WalletConnect project id, on Base only', () => {
    const config = makeWagmiConfig('')
    expect(config.chains.map((chain) => chain.id)).toEqual([8453])
    expect(config.connectors.length).toBeGreaterThan(0)
  })

  it('lists no WalletConnect wallet without a project id', () => {
    expect(walletGroups('')).toHaveLength(1)
    const ids = makeWagmiConfig('').connectors.map((connector) => connector.id)
    expect(ids.some((id) => /walletconnect/i.test(id))).toBe(false)
  })

  it('adds WalletConnect only when a project id is set', () => {
    expect(walletGroups('abc123').map((group) => group.wallets.length)).toEqual([2, 1])
  })
})
