/**
 * One of several processes a test starts at the same moment, to try what a
 * single process cannot: two servers starting together.
 *
 *   starter.ts key <path> <start at, epoch ms>    prints the agent key it ended up with
 *   starter.ts lock <path> <start at, epoch ms>   prints "held" or "refused", and keeps the lock a moment
 */
import { loadAgentKey } from '../agentKey.ts'
import { fileLocks } from '../lock.ts'

const [what, path, startAt] = process.argv.slice(2)
// Spinning, not sleeping: every starter leaves the loop within the same millisecond.
while (Date.now() < Number(startAt)) {
  // Waiting for the shared start.
}
if (what === 'key') {
  console.log(loadAgentKey(path))
} else {
  await fileLocks(path).request('buyer', { mode: 'exclusive' }, async (lock) => {
    console.log(lock ? 'held' : 'refused')
    // Held for longer than the others take to try.
    if (lock) await new Promise((resolve) => setTimeout(resolve, 1500))
  })
}
