import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Wallet, verifyTypedData } from 'ethers'
import { describe, expect, it } from 'vitest'
import { BASE } from '../../src/network/config.ts'
import { agentAddress, loadAgentKey } from './agentKey.ts'
import { DEFAULT_LIMITS, openBudget, readLimits } from './budget.ts'
import { FileChannelStore } from './channelFile.ts'
import { fundLink } from './funding.ts'
import { DEFAULT_RELAY_URL, fileStore, resolveHome } from './home.ts'
import { fileLocks } from './lock.ts'

const scratch = () => mkdtempSync(join(tmpdir(), 'antseed-mcp-'))

describe('where things are kept', () => {
  it('defaults to the home folder and follows the environment', () => {
    expect(resolveHome({}, '/home/dana')).toMatchObject({ dir: '/home/dana/.antseed-studio', output: '/home/dana/antseed-studio', relayUrl: DEFAULT_RELAY_URL })
    const moved = resolveHome({ ANTSEED_STUDIO_HOME: '/data/agent', ANTSEED_STUDIO_OUTPUT: '/data/out', ANTSEED_RELAY_URL: 'https://relay.example/' }, '/home/dana')
    expect(moved).toMatchObject({ dir: '/data/agent', output: '/data/out', relayUrl: 'https://relay.example' })
    expect(moved.path('agent-key')).toBe('/data/agent/agent-key')
  })

  it('keeps the job store in one file that survives a restart', () => {
    const path = join(scratch(), 'state.json')
    const store = fileStore(path)
    expect(store.getItem('job')).toBeNull()
    store.setItem('job', '{"id":1}')
    store.setItem('sent', '5')
    store.removeItem('sent')
    expect(fileStore(path).getItem('job')).toBe('{"id":1}')
    expect(fileStore(path).getItem('sent')).toBeNull()
  })

  it('refuses to take a damaged file for an empty one', () => {
    const path = join(scratch(), 'state.json')
    writeFileSync(path, '{"job":')
    expect(() => fileStore(path).getItem('job')).toThrow(/is not readable JSON/)
  })
})

describe('the agent key', () => {
  it('is made once, kept for its owner only, and read back the same', () => {
    const path = join(scratch(), 'nested', 'agent-key')
    const key = loadAgentKey(path)
    expect(key).toMatch(/^0x[0-9a-f]{64}$/)
    expect(loadAgentKey(path)).toBe(key)
    expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(agentAddress(key)).toBe(new Wallet(key).address)
  })

  it('never writes over a file that is not a key', () => {
    const path = join(scratch(), 'agent-key')
    writeFileSync(path, 'something else')
    expect(() => loadAgentKey(path)).toThrow(/does not hold a key/)
    expect(readFileSync(path, 'utf8')).toBe('something else')
  })
})

describe('the limits', () => {
  it('default to 1.00 a job and 5.00 a day', () => {
    expect(readLimits(join(scratch(), 'config.json'), {})).toEqual(DEFAULT_LIMITS)
  })

  it('are read from the file, and from the environment before it', () => {
    const path = join(scratch(), 'config.json')
    writeFileSync(path, JSON.stringify({ maxPerJobUsdc: '0.25', maxPerDayUsdc: '2' }))
    expect(readLimits(path, {})).toEqual({ perJob: 250_000n, perDay: 2_000_000n })
    expect(readLimits(path, { ANTSEED_MAX_DAY_USDC: '0.5' })).toEqual({ perJob: 250_000n, perDay: 500_000n })
  })

  it('never allow one job more than the studio allows one generation', () => {
    expect(readLimits(join(scratch(), 'config.json'), { ANTSEED_MAX_JOB_USDC: '50' }).perJob).toBe(5_000_000n)
  })

  it('refuse a limit that is not an amount instead of ignoring it', () => {
    expect(() => readLimits(join(scratch(), 'config.json'), { ANTSEED_MAX_JOB_USDC: 'lots' })).toThrow(/must be an amount in USDC/)
  })

  it('count what was spent in the last 24 hours, across restarts', () => {
    const path = join(scratch(), 'ledger.json')
    let now = 1_000_000
    const budget = openBudget(path, { perJob: 100n, perDay: 250n }, () => now)
    expect(budget.refusal(101n)).toMatch(/above the limit of 0\.0001 USDC for one job/)
    budget.reserve({ id: 'a', usdc: 100n, what: 'image' })
    budget.reserve({ id: 'b', usdc: 100n, what: 'video' })
    const reopened = openBudget(path, { perJob: 100n, perDay: 250n }, () => now)
    expect(reopened.spentToday()).toBe(200n)
    expect(reopened.refusal(100n)).toMatch(/daily limit is already spent/)
    reopened.release('b')
    expect(reopened.refusal(100n)).toBeNull()
    now += 24 * 60 * 60 * 1000
    expect(reopened.spentToday()).toBe(0n)
  })
})

describe('payment state on disk', () => {
  const channel = { sessionId: 's1', peerId: 'p1', role: 'buyer', sellerEvmAddr: '0x1', buyerEvmAddr: '0x2', nonce: 1, authMax: '100', deadline: 5, previousSessionId: '', previousConsumption: '0', tokensDelivered: '0', requestCount: 1, reservedAt: 1, settledAt: null, settledAmount: null, status: 'active', latestBuyerSig: '0xsig', latestSpendingAuthSig: null, latestMetadata: null, createdAt: 1, updatedAt: 1 } as never

  it('is there again after a restart, exact amounts included', () => {
    const path = join(scratch(), 'channels.json')
    const store = new FileChannelStore(path)
    store.commitAuthorization(channel, [{ service: 'flux', cumulativeOutputImages: 3n } as never])
    const reopened = new FileChannelStore(path)
    expect(reopened.getChannel('s1')).toMatchObject({ authMax: '100', latestBuyerSig: '0xsig' })
    expect(reopened.getChannelMetadata(reopened.getChannel('s1')!).cumulativeOutputImages).toBe(3n)
    reopened.updateChannelStatus('s1', 'settled' as never, '40')
    expect(new FileChannelStore(path).getChannel('s1')).toMatchObject({ status: 'settled', settledAmount: '40' })
    expect(statSync(path).mode & 0o777).toBe(0o600)
  })
})

describe('one server per agent wallet', () => {
  it('refuses a second holder, takes over from a process that is gone, and lets go when done', async () => {
    const path = join(scratch(), 'buyer.lock')
    const locks = fileLocks(path)
    let release!: () => void
    const held = locks.request('buyer', { mode: 'exclusive' }, () => new Promise<void>((resolve) => (release = resolve)))
    expect(await locks.request('buyer', { mode: 'exclusive' }, async (lock) => lock)).toBeNull()
    release()
    await held
    expect(existsSync(path)).toBe(false)
    // No process has this id: the file is a leftover.
    writeFileSync(path, '2147483646')
    expect(await locks.request('buyer', { mode: 'exclusive' }, async (lock) => lock?.name)).toBe('buyer')
  })
})

describe('the funding link', () => {
  const key = Wallet.createRandom().privateKey
  const wallet = Wallet.createRandom().address

  it('names the wallet as the one that can withdraw, signed by the agent key for that wallet only', async () => {
    const link = await fundLink(key, wallet.toLowerCase(), { operator: null, operatorNonce: 4n }, 'http://localhost:5173/')
    expect(link.namesWallet).toBe(true)
    expect(link.url.startsWith('http://localhost:5173/mcp#')).toBe(true)
    const params = new URLSearchParams(link.url.split('#')[1])
    expect(params.get('agent')).toBe(agentAddress(key))
    expect(params.get('wallet')).toBe(wallet)
    expect(params.get('nonce')).toBe('4')
    const signer = verifyTypedData(
      { name: 'AntseedDeposits', version: '1', chainId: BASE.chainId, verifyingContract: BASE.depositsContractAddress },
      { SetOperator: [{ name: 'operator', type: 'address' }, { name: 'nonce', type: 'uint256' }] },
      { operator: wallet, nonce: 4n },
      params.get('sig')!,
    )
    expect(signer).toBe(agentAddress(key))
    // The key itself is nowhere in it.
    expect(link.url).not.toContain(key.slice(2))
  })

  it('carries no signature once that wallet can already withdraw', async () => {
    const link = await fundLink(key, wallet, { operator: wallet, operatorNonce: 5n }, 'http://localhost:5173')
    expect(link.namesWallet).toBe(false)
    expect(link.url).not.toContain('sig=')
  })

  it('refuses another wallet, the agent itself, and what is not an address', async () => {
    const other = Wallet.createRandom().address
    await expect(fundLink(key, wallet, { operator: other, operatorNonce: 5n }, 'http://x')).rejects.toThrow(/Another wallet/)
    await expect(fundLink(key, agentAddress(key), { operator: null, operatorNonce: 0n }, 'http://x')).rejects.toThrow(/agent's own address/)
    await expect(fundLink(key, 'my wallet', { operator: null, operatorNonce: 0n }, 'http://x')).rejects.toThrow(/is not a wallet address/)
  })
})
