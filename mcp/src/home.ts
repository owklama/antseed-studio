/**
 * Where the server keeps what must outlive it, all on this machine:
 *
 *   ~/.antseed-studio/          (ANTSEED_STUDIO_HOME)
 *     agent-key                 the agent's signing key, readable by its owner only
 *     state.json                the video job in progress
 *     channels.json             signed payment state
 *     ledger.json               what was spent, for the daily limit
 *     config.json               optional: the spending limits
 *   ~/antseed-studio/           (ANTSEED_STUDIO_OUTPUT) finished pictures and videos
 */
import { randomUUID } from 'node:crypto'
import { chmodSync, linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { KeyValueStore } from '../../src/network/buyerKey.ts'

export interface Home {
  /** The folder for the key and the state. */
  dir: string
  /** The folder finished pictures and videos are saved in. */
  output: string
  relayUrl: string
  path(name: string): string
}

export const DEFAULT_RELAY_URL = 'http://127.0.0.1:8917'

type Env = Record<string, string | undefined>

export function resolveHome(env: Env = process.env, userHome: string = homedir()): Home {
  const dir = resolve(env.ANTSEED_STUDIO_HOME || join(userHome, '.antseed-studio'))
  return {
    dir,
    output: resolve(env.ANTSEED_STUDIO_OUTPUT || join(userHome, 'antseed-studio')),
    relayUrl: (env.ANTSEED_RELAY_URL || DEFAULT_RELAY_URL).replace(/\/$/, ''),
    path: (name) => join(dir, name),
  }
}

/** Writes a file so that a crash leaves either the old one or the new one, never half of either. */
export function writeWhole(path: string, text: string, mode = 0o600): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const partial = `${path}.${process.pid}.tmp`
  writeFileSync(partial, text, { mode })
  renameSync(partial, path)
  // An existing file keeps its old mode through the rename on some systems.
  try {
    chmodSync(path, mode)
  } catch {
    // A file system without modes (FAT, some network shares): the folder's own protection is what there is.
  }
}

/** What a file system that has no hard links answers when asked for one (FAT, some network shares). */
const NO_LINKS = ['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS']

/**
 * Puts a new file at `path` with its text already in it, or answers false and
 * touches nothing when a file is there. The text is written under another
 * name and linked into place, which fails on an existing file: no reader ever
 * finds the file empty, and a crash leaves either no file or the whole one.
 */
export function createWhole(path: string, text: string, mode = 0o600): boolean {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const partial = `${path}.${randomUUID()}.tmp`
  writeFileSync(partial, text, { mode, flag: 'wx' })
  try {
    try {
      linkSync(partial, path)
    } catch (cause) {
      if (!NO_LINKS.includes((cause as NodeJS.ErrnoException).code ?? '')) throw cause
      // Without links the file is made in place: still never over an existing one, though a reader may catch it empty.
      writeFileSync(path, text, { mode, flag: 'wx' })
    }
    return true
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw cause
    return false
  } finally {
    rmSync(partial, { force: true })
  }
}

/** The file as JSON, or `fallback` when there is none. A file that is there and cannot be read is an error, never taken for an empty one. */
export function readJson<T>(path: string, fallback: T, revive?: (key: string, value: unknown) => unknown): T {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return fallback
    throw cause
  }
  try {
    return JSON.parse(text, revive) as T
  } catch (cause) {
    throw new Error(`${path} is not readable JSON. Move it aside to start it afresh.`, { cause })
  }
}

/** The same small store the studio keeps in the browser's localStorage, as one JSON file. */
export function fileStore(path: string): KeyValueStore {
  const read = () => readJson<Record<string, string>>(path, {})
  return {
    getItem: (key) => read()[key] ?? null,
    setItem: (key, value) => writeWhole(path, `${JSON.stringify({ ...read(), [key]: value }, null, 2)}\n`),
    removeItem: (key) => {
      const all = read()
      if (!(key in all)) return
      delete all[key]
      writeWhole(path, `${JSON.stringify(all, null, 2)}\n`)
    },
  }
}
