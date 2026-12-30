/** For tests: several processes that all do one thing at the same moment. Not used by the server. */
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const STARTER = fileURLToPath(new URL('./fixtures/starter.ts', import.meta.url))
const PACKAGE = fileURLToPath(new URL('..', import.meta.url))

/** Starts `count` processes that run `what` on `path` together, and answers what each printed. */
export function startTogether(what: 'key' | 'lock', path: string, count: number): Promise<string[]> {
  // Far enough ahead for every process to have loaded its code and be waiting.
  const startAt = Date.now() + 2500
  return Promise.all(
    Array.from(
      { length: count },
      () =>
        new Promise<string>((resolve, reject) => {
          execFile(process.execPath, ['--import', 'tsx', STARTER, what, path, String(startAt)], { cwd: PACKAGE, timeout: 30_000 }, (error, stdout, stderr) => {
            if (error) reject(new Error(`${error.message}\n${stderr}`))
            else resolve(stdout.trim())
          })
        }),
    ),
  )
}
