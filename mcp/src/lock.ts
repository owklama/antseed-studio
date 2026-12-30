/**
 * One server per agent wallet. Two processes signing with the same key would
 * each keep their own idea of a payment channel's running total, and the one
 * behind would sign a total the seller already has more than. The browser
 * studio keeps a second tab out the same way.
 *
 * The lock is a file holding the process id of whoever has it and a token
 * made for that one holding, so a holder knows its own lock from one that
 * only carries the same process id. A file left by a process that is gone is
 * taken over, by one starter at a time.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, linkSync, rmSync } from 'node:fs'
import type { WebLockManagerLike } from '@antseed/web-sdk'
import { createWhole } from './home.ts'

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (cause) {
    // No such process. Any other answer (not allowed to signal it) means it is there.
    return (cause as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

/** The token of each lock this process holds, by path, so a second buyer inside it is refused like one in another process. */
const mine = new Map<string, string>()

/** The file's text, or null when there is no file. */
function read(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw cause
  }
}

/** True when the text names a holder that is still there. */
function held(text: string): boolean {
  const [pid, token] = text.trim().split(/\s+/)
  const holder = Number(pid)
  if (!Number.isSafeInteger(holder) || holder <= 0) return false
  // This process's own id is live only with a token this process holds. With any other it is a leftover: an earlier process had the same id.
  if (holder === process.pid) return token !== undefined && [...mine.values()].includes(token)
  return alive(holder)
}

/**
 * Clears a gate whose starter died in the middle. Whatever is at the gate is
 * moved aside under a name of our own and looked at there: if it is not the
 * dead starter's file, a live starter put its own there meanwhile, and it is
 * put back.
 */
function clearDeadGate(gate: string, dead: string, token: string): boolean {
  const aside = `${gate}.${token}`
  try {
    renameSync(gate, aside)
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') throw cause
    return false
  }
  try {
    if (read(aside) === dead) return true
    try {
      linkSync(aside, gate)
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw cause
    }
    return false
  } finally {
    rmSync(aside, { force: true })
  }
}

/** The token the lock was taken with, or null when somebody else holds it. */
function take(path: string): string | null {
  if (mine.has(path)) return null
  const token = randomUUID()
  // The whole text is in the file from the moment it is there: an empty lock would read as a leftover.
  const text = `${process.pid} ${token}`
  const hold = () => {
    mine.set(path, token)
    return token
  }
  if (createWhole(path, text)) return hold()
  const found = read(path)
  if (found !== null && held(found)) return null

  // A leftover. Clearing it is done behind a second file, by one starter at a
  // time: two starters that both saw the leftover would otherwise each remove
  // "it", the second removing the first one's new lock, and both would hold.
  const gate = `${path}.takeover`
  if (!createWhole(gate, text)) {
    const clearing = read(gate)
    if (clearing === null || held(clearing)) return null
    if (!clearDeadGate(gate, clearing, token) || !createWhole(gate, text)) return null
  }
  try {
    // Read again behind the gate: another starter may have taken the lock over since.
    const now = read(path)
    if (now !== null && (now !== found || held(now))) return null
    rmSync(path, { force: true })
    return createWhole(path, text) ? hold() : null
  } finally {
    if (read(gate) === text) rmSync(gate, { force: true })
  }
}

/** Removes the lock when it is still the one taken with this token. A file somebody else put there is theirs and stays. */
function giveUp(path: string, token: string): void {
  if (mine.get(path) === token) mine.delete(path)
  if (read(path)?.trim().split(/\s+/)[1] === token) rmSync(path, { force: true })
}

/** The lock as the SDK asks for it: the callback runs holding it, or with null when another server has it. */
export function fileLocks(path: string): WebLockManagerLike {
  return {
    async request(name, _options, callback) {
      const token = take(path)
      if (token === null) return callback(null)
      const release = () => giveUp(path, token)
      process.once('exit', release)
      try {
        return await callback({ name, mode: 'exclusive' })
      } finally {
        process.off('exit', release)
        release()
      }
    },
  }
}
