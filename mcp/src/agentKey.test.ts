import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Wallet } from 'ethers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadAgentKey } from './agentKey.ts'
import { startTogether } from './raceKit.ts'

/** What the file held each time it was put in place, and something to do just before: the gap a second starter or a crash falls into. */
const gap = vi.hoisted(() => ({ before: null as null | ((partial: string, path: string) => void), linked: [] as string[] }))

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  return {
    ...real,
    linkSync: (partial: string, path: string) => {
      gap.before?.(partial, path)
      real.linkSync(partial, path)
      gap.linked.push(real.readFileSync(path, 'utf8'))
    },
  }
})

const scratch = () => join(mkdtempSync(join(tmpdir(), 'antseed-mcp-')), 'agent-key')
const KEY_LINE = /^0x[0-9a-f]{64}\n$/

afterEach(() => {
  gap.before = null
  gap.linked = []
})

describe('making the agent key', () => {
  it('puts the file in place with the key already in it', () => {
    const path = scratch()
    let seenBefore: string[] = []
    gap.before = (partial) => {
      // Until this moment there is no key file at all, and the one about to appear is whole and private.
      seenBefore = readdirSync(dirname(path))
      expect(readFileSync(partial, 'utf8')).toMatch(KEY_LINE)
      expect(statSync(partial).mode & 0o777).toBe(0o600)
    }
    const key = loadAgentKey(path)
    expect(seenBefore).toHaveLength(1)
    expect(seenBefore[0]).not.toBe('agent-key')
    expect(gap.linked).toEqual([`${key}\n`])
    expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(readdirSync(dirname(path))).toEqual(['agent-key'])
  })

  it('takes the key of a server that stored one first, and does not replace it', () => {
    const path = scratch()
    const theirs = Wallet.createRandom().privateKey
    gap.before = () => writeFileSync(path, `${theirs}\n`, { mode: 0o600 })
    expect(loadAgentKey(path)).toBe(theirs)
    expect(readFileSync(path, 'utf8')).toBe(`${theirs}\n`)
    expect(readdirSync(dirname(path))).toEqual(['agent-key'])
  })

  it('leaves no file behind when it is cut short before the key is in place', () => {
    const path = scratch()
    gap.before = () => {
      throw new Error('cut short')
    }
    expect(() => loadAgentKey(path)).toThrow('cut short')
    expect(readdirSync(dirname(path))).toEqual([])
    gap.before = null
    expect(loadAgentKey(path)).toMatch(/^0x[0-9a-f]{64}$/)
  })

  it('gives several servers starting at the same moment the same key', async () => {
    const path = scratch()
    const keys = await startTogether('key', path, 6)
    expect(keys[0]).toMatch(/^0x[0-9a-f]{64}$/)
    expect(new Set(keys).size).toBe(1)
    expect(readFileSync(path, 'utf8')).toBe(`${keys[0]}\n`)
    expect(readdirSync(dirname(path))).toEqual(['agent-key'])
  }, 30_000)
})
