import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openBudget, type Spend } from './budget.ts'

const LIMITS = { perJob: 1_000_000n, perDay: 5_000_000n }

function ledger(rows?: unknown[]) {
  const path = join(mkdtempSync(join(tmpdir(), 'antseed-mcp-')), 'ledger.json')
  if (rows) writeFileSync(path, JSON.stringify(rows))
  const clock = { now: 1_800_000_000_000 }
  return { path, clock, budget: openBudget(path, LIMITS, () => clock.now), rows: () => JSON.parse(readFileSync(path, 'utf8')) as Spend[] }
}

describe('the ledger', () => {
  it('counts a spend from the moment it is reserved, and gives it back when released', () => {
    const { budget, rows } = ledger()
    budget.reserve({ id: 'a', usdc: 150_000n, what: 'video' })
    expect(budget.spentToday()).toBe(150_000n)
    expect(rows()).toEqual([{ id: 'a', at: 1_800_000_000_000, usdc: '150000', what: 'video', settled: false }])
    budget.release('a')
    expect(budget.spentToday()).toBe(0n)
  })

  it('refuses what would pass the daily limit together with what is reserved', () => {
    const { budget } = ledger()
    budget.reserve({ id: 'a', usdc: 4_900_000n, what: 'video' })
    expect(budget.refusal(150_000n)).toMatch(/4\.90 of the 5\.00 USDC daily limit is already spent/)
  })

  it('never gives back a spend that was settled', () => {
    const { budget } = ledger()
    budget.reserve({ id: 'a', usdc: 150_000n, what: 'video' })
    expect(budget.settled('a')).toBe(false)
    budget.settle('a')
    expect(budget.settled('a')).toBe(true)
    budget.release('a')
    expect(budget.spentToday()).toBe(150_000n)
  })

  it('releases only the open spend when an id is used a second time', () => {
    const { budget } = ledger()
    budget.reserve({ id: 'a', usdc: 150_000n, what: 'first' })
    budget.settle('a')
    budget.reserve({ id: 'a', usdc: 300_000n, what: 'second' })
    expect(budget.spentToday()).toBe(450_000n)
    budget.release('a')
    expect(budget.spentToday()).toBe(150_000n)
  })

  it('changes the amount of an open spend reserved again, and of one settled at another price', () => {
    const { budget, rows } = ledger()
    budget.reserve({ id: 'a', usdc: 150_000n, what: 'video' })
    budget.reserve({ id: 'a', usdc: 200_000n, what: 'video' })
    expect(budget.spentToday()).toBe(200_000n)
    budget.settle('a', { usdc: 180_000n, what: 'video, delivered' })
    expect(rows()).toMatchObject([{ id: 'a', usdc: '180000', what: 'video, delivered', settled: true }])
  })

  it('reads a ledger written before spends were settled, and releases its video by the seller’s id', () => {
    const at = 1_800_000_000_000 - 1000
    const { budget } = ledger([
      { id: 'image-1799999999000-0', at, usdc: '30000', what: 'image flux-2-pro' },
      { id: 'job_1', at, usdc: '150000', what: 'video seedance' },
    ])
    expect(budget.spentToday()).toBe(180_000n)
    // The job's own tag names no row in such a ledger.
    budget.release('mcp-1799999999000')
    expect(budget.spentToday()).toBe(180_000n)
    budget.release('mcp-1799999999000', 'job_1')
    expect(budget.spentToday()).toBe(30_000n)
  })

  it('does not let a seller’s id name a spend kept under an id of our own', () => {
    const { budget } = ledger()
    budget.reserve({ id: 'mcp-1', usdc: 150_000n, what: 'video' })
    budget.settle('mcp-1')
    budget.reserve({ id: 'mcp-2', usdc: 150_000n, what: 'video' })
    // A seller that named its job after one of our ids gets nothing back with it.
    budget.release('mcp-3', 'mcp-2')
    budget.release('mcp-3', 'mcp-1')
    expect(budget.spentToday()).toBe(300_000n)
  })
})
