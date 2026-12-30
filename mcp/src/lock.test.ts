import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fileLocks } from './lock.ts'
import { startTogether } from './raceKit.ts'

const scratch = () => join(mkdtempSync(join(tmpdir(), 'antseed-mcp-')), 'buyer.lock')
// No process has this id.
const GONE = '2147483646'
const holding = () => {
  let release!: () => void
  const until = new Promise<void>((resolve) => (release = resolve))
  return { until, release }
}

describe('the lock file', () => {
  it('names its holder by process id and a token of its own, and is whole from the moment it is there', async () => {
    const path = scratch()
    const { until, release } = holding()
    const held = fileLocks(path).request('buyer', { mode: 'exclusive' }, () => until)
    expect(readFileSync(path, 'utf8')).toMatch(new RegExp(`^${process.pid} [0-9a-f-]{36}$`))
    release()
    await held
    expect(readdirSync(dirname(path))).toEqual([])
  })

  it('gives a leftover to exactly one of several that ask together', async () => {
    const path = scratch()
    writeFileSync(path, `${GONE} 6e0c9f5e-0000-4000-8000-000000000000`)
    const { until, release } = holding()
    const asked = Array.from({ length: 5 }, () => fileLocks(path).request('buyer', { mode: 'exclusive' }, async (lock) => (lock ? (await until, 'held') : 'refused')))
    await Promise.resolve()
    release()
    expect((await Promise.all(asked)).filter((answer) => answer === 'held')).toHaveLength(1)
    expect(readdirSync(dirname(path))).toEqual([])
  })

  it('gives a leftover to exactly one of several servers starting at the same moment', async () => {
    const path = scratch()
    writeFileSync(path, GONE)
    const answers = await startTogether('lock', path, 6)
    expect(answers.filter((answer) => answer === 'held')).toHaveLength(1)
    expect(answers.filter((answer) => answer === 'refused')).toHaveLength(5)
    expect(readdirSync(dirname(path))).toEqual([])
  }, 30_000)

  it('takes this process’s own id for a leftover only with a token it does not hold', async () => {
    const path = scratch()
    // An earlier process had the same id: common where every start gets the same one.
    writeFileSync(path, `${process.pid} 6e0c9f5e-0000-4000-8000-000000000000`)
    const { until, release } = holding()
    const held = fileLocks(path).request('buyer', { mode: 'exclusive' }, async (lock) => (await until, lock?.name))
    // Now the id stands with a token this process does hold, and that is no leftover.
    expect(await fileLocks(path).request('buyer', { mode: 'exclusive' }, async (lock) => lock)).toBeNull()
    release()
    expect(await held).toBe('buyer')
  })

  it('refuses while a live process holds it, in the old one-number form too', async () => {
    const path = scratch()
    writeFileSync(path, String(process.ppid))
    expect(await fileLocks(path).request('buyer', { mode: 'exclusive' }, async (lock) => lock)).toBeNull()
    expect(readFileSync(path, 'utf8')).toBe(String(process.ppid))
  })

  it('leaves somebody else’s lock alone when it lets go', async () => {
    const path = scratch()
    const theirs = `${process.ppid} 6e0c9f5e-0000-4000-8000-000000000000`
    await fileLocks(path).request('buyer', { mode: 'exclusive' }, async () => {
      // Another server took the file over while this one still thought it held it.
      writeFileSync(path, theirs)
    })
    expect(readFileSync(path, 'utf8')).toBe(theirs)
  })

  it('does not clear a leftover while another starter is clearing it, and clears after one that died doing so', async () => {
    const path = scratch()
    writeFileSync(path, GONE)
    writeFileSync(`${path}.takeover`, `${process.ppid} 6e0c9f5e-0000-4000-8000-000000000000`)
    expect(await fileLocks(path).request('buyer', { mode: 'exclusive' }, async (lock) => lock)).toBeNull()
    expect(readFileSync(path, 'utf8')).toBe(GONE)
    writeFileSync(`${path}.takeover`, `${GONE} 6e0c9f5e-0000-4000-8000-000000000000`)
    expect(await fileLocks(path).request('buyer', { mode: 'exclusive' }, async (lock) => lock?.name)).toBe('buyer')
    expect(existsSync(path)).toBe(false)
    expect(readdirSync(dirname(path))).toEqual([])
  })
})
