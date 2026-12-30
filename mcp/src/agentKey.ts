/**
 * The agent's own buyer: a signing key made on this machine the first time
 * the server runs. Like the studio's buyer in the browser, it signs payment
 * authorizations and nothing else, and it never holds USDC or ETH: the money
 * sits in the Antseed deposits contract under its address, and only the wallet
 * named as its operator can take it out.
 *
 * The key is one line in a file only its owner can read. Anything that can
 * read that file can spend the deposit, up to what is in it, and cannot
 * withdraw it. So the deposit is the most that is ever at risk.
 */
import { readFileSync } from 'node:fs'
import { Wallet } from 'ethers'
import { createWhole } from './home.ts'

const KEY_SHAPE = /^0x[0-9a-f]{64}$/i

function stored(path: string): string | null {
  try {
    return readFileSync(path, 'utf8').trim()
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw cause
  }
}

/**
 * The stored key, or a new one stored before it is returned. The file appears
 * with the key already in it and never replaces one that is there, so two
 * servers starting together end up with the same key, and a start that is cut
 * short leaves no empty file behind to be taken for a damaged key.
 */
export function loadAgentKey(path: string): string {
  // A key is made only when none is stored. Whoever stores one first wins: what is read back is the key.
  if (stored(path) === null) createWhole(path, `${Wallet.createRandom().privateKey}\n`)
  const key = stored(path)
  if (key === null || !KEY_SHAPE.test(key)) throw new Error(`${path} does not hold a key. It is left as it is: move it aside to make a new agent wallet.`)
  return key
}

export function agentAddress(privateKey: string): string {
  return new Wallet(privateKey).address
}
