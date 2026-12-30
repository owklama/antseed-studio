/**
 * The relay lists sellers and carries the first handshake to one. The studio
 * runs its own (`pnpm relay`); when that one is not up, the server starts the
 * same program itself and stops it on the way out, so an agent needs one
 * command and not two.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { DEFAULT_RELAY_URL } from './home.ts'

const RELAY_ENTRY = fileURLToPath(new URL('../../relay/node_modules/@antseed/relay/dist/index.js', import.meta.url))

async function answers(relayUrl: string): Promise<boolean> {
  try {
    return (await fetch(`${relayUrl}/sellers`, { signal: AbortSignal.timeout(2_000) })).ok
  } catch {
    return false
  }
}

export interface RelayHandle {
  /** Why no relay could be started, when one was needed; null when one answers or was started. */
  problem: string | null
  stop(): void
}

export async function ensureRelay(relayUrl: string, log: (line: string) => void): Promise<RelayHandle> {
  if (await answers(relayUrl)) return { problem: null, stop: () => {} }
  // A relay somewhere else is somebody else's to run.
  if (relayUrl !== DEFAULT_RELAY_URL) return { problem: `No relay answers at ${relayUrl}.`, stop: () => {} }
  if (!existsSync(RELAY_ENTRY)) return { problem: 'No relay is running, and the relay is not installed. Run "pnpm relay:install" in the studio folder once.', stop: () => {} }
  const { hostname, port } = new URL(relayUrl)
  let child: ChildProcess | null = spawn(process.execPath, [RELAY_ENTRY], {
    env: { ...process.env, RELAY_HOST: hostname, RELAY_PORT: port },
    // Its output must never reach stdout: that is where the agent reads the protocol.
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  child.stderr?.on('data', (data: Buffer) => log(`relay: ${data.toString().trimEnd()}`))
  child.once('exit', () => {
    child = null
  })
  const stop = () => child?.kill()
  process.once('exit', stop)
  // It listens within a second or so; its first look for sellers takes longer and is waited for by asking again.
  for (let tries = 0; tries < 40 && child !== null; tries++) {
    if (await answers(relayUrl)) {
      log('Started the relay. The first seller list takes a minute or two.')
      return { problem: null, stop }
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  stop()
  return { problem: 'The relay was started and did not come up. Run "pnpm relay" in the studio folder to see why.', stop: () => {} }
}
