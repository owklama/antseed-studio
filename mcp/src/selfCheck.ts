/**
 * Proves the path an agent's request takes, without paying for anything:
 * relay, seller list, a connection to one seller from this machine, and one
 * priced picture request sent with a key made for the check and thrown away.
 * That key has never held money, so the seller can only answer "payment
 * required" (the request arrived and was found fit to pay for) or turn it
 * down. Nothing is made and nothing is charged. A free model is never asked,
 * because a seller would make it for real.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Wallet } from 'ethers'
import { readFailure, readOutcome, type Outcome } from '../../src/check/plan.ts'
import { imageOffers } from '../../src/network/generationOffers.ts'
import { imageRequest, quoteImages, type ImageInput } from '../../src/network/imageRequest.ts'
import { amountText } from '../../src/network/usdc.ts'
import { openBuyer, type Buyer } from './buyer.ts'
import type { Home } from './home.ts'
import { ensureRelay } from './relay.ts'

function within<T>(work: Promise<T>, seconds: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} did not answer in ${seconds} s`)), seconds * 1000)
    work.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

/** Prints each step as it is known. Answers true when a seller read the request and asked to be paid. */
export async function selfCheck(home: Home, say: (line: string) => void, { tries = 3, waitSeconds = 180 }: { tries?: number; waitSeconds?: number } = {}): Promise<boolean> {
  const relay = await ensureRelay(home.relayUrl, say)
  if (relay.problem) {
    say(relay.problem)
    return false
  }
  // The throwaway buyer keeps its state in a folder of its own, removed at the end: the agent's wallet is not touched.
  const scratch = mkdtempSync(join(tmpdir(), 'antseed-studio-check-'))
  let buyer: Buyer | null = null
  try {
    // Opened inside the `try`: a buyer that cannot open still leaves its folder to be removed.
    buyer = await openBuyer(Wallet.createRandom().privateKey, { ...home, dir: scratch, path: (name) => join(scratch, name) })
    say(`Relay answers at ${home.relayUrl}.`)
    let sellers = await buyer.sellers().catch(() => [])
    // A relay that has just started is still finding sellers.
    for (let waited = 0; sellers.length === 0 && waited < waitSeconds; waited += 10) {
      if (waited === 0) say('Waiting for the relay to find sellers. This takes a minute or two after it starts.')
      await new Promise((resolve) => setTimeout(resolve, 10_000))
      sellers = await buyer.sellers().catch(() => [])
    }
    const input: ImageInput = { prompt: 'A single ant walking across green moss, soft daylight', size: '', format: 'jpeg' }
    const priced = imageOffers(sellers).flatMap((offer) => {
      const quote = quoteImages(offer, input, 1)
      return quote.ok && quote.each > 0n ? [{ offer, usdc: quote.each }] : []
    })
    say(`${sellers.length} sellers listed, ${priced.length} priced picture models among them.`)
    if (priced.length === 0) {
      say('No seller with a priced picture model is listed, so there is nothing to ask.')
      return false
    }
    let last: Outcome | null = null
    for (const { offer, usdc } of priced.slice(0, tries)) {
      try {
        const session = await within(buyer.connect(offer.seller), 45, offer.sellerName)
        say(`Connected to ${offer.sellerName} from this machine.`)
        last = readOutcome(await within(session.request(imageRequest(offer, input)), 45, offer.sellerName))
      } catch (cause) {
        last = readFailure(cause)
      }
      if (last.verdict === 'wants-payment') {
        say(`${offer.sellerName} read a request for ${offer.service} (${amountText(usdc)} USDC) and asked to be paid. The key holds nothing, so nothing was made or charged.`)
        say(`Payment authorizations signed: ${buyer.signatures()}.`)
        say('The path works.')
        return true
      }
      say(`${offer.sellerName}, ${offer.service}: ${last.verdict}${last.status ? ` (HTTP ${last.status})` : ''} ${last.reason}`)
    }
    say('No seller asked to be paid for the request. The lines above say what each answered.')
    return false
  } finally {
    await buyer?.close().catch(() => {})
    relay.stop()
    rmSync(scratch, { recursive: true, force: true })
  }
}
