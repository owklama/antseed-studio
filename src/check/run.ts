/** The seller check as it runs in a browser tab: open a buyer that holds no money, send each request, keep each answer. */
import { Wallet } from 'ethers'
import { listSellers, openClient, paymentSignatures } from '../network/client.ts'
import { checkPlan, readFailure, readOutcome, type Check, type CheckMedia, type Outcome } from './plan.ts'

export interface CheckOptions {
  media: CheckMedia
  /** List what would be sent, and send nothing. */
  dry?: boolean
  /** Keep only checks whose page, seller or model contains one of these, case ignored. */
  only?: string[]
  /** Seconds to wait for one seller's answer. */
  timeoutSeconds?: number
}

export interface CheckLine {
  page: Check['page']
  seller: string
  service: string
  path: string
  /** The request's body with its media cut short, to read what was sent. */
  body: string
  quoteUsdc: string | null
  quoteRefusal: string | null
  outcome: Outcome | null
}

export interface CheckReport {
  /** The address of the key the requests were sent with. Made for this run and thrown away after it. */
  buyer: string
  sellers: number
  lines: CheckLine[]
  /** Payment authorizations the key signed. It has nothing to pay with, so this is only told, never spent. */
  paymentSignatures: number | null
}

const shorten = (body: unknown): string => String(body ?? '').replace(/(data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]{24})[A-Za-z0-9+/=]+/g, '$1…')

function within<T>(work: Promise<T>, seconds: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} did not answer in ${seconds} s`)), seconds * 1000)
    work.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

export async function runSellerCheck({ media, dry = false, only = [], timeoutSeconds = 45 }: CheckOptions, onLine: (line: CheckLine) => void = () => {}): Promise<CheckReport> {
  // A key nobody has ever sent money to. It is never stored, so it cannot be funded later either.
  const key = Wallet.createRandom()
  const client = await openClient(key.privateKey)
  try {
    const sellers = await listSellers(client)
    const wanted = only.map((word) => word.toLowerCase())
    const plan = checkPlan(sellers, media).filter((check) => wanted.length === 0 || wanted.some((word) => `${check.page} ${check.sellerName} ${check.service}`.toLowerCase().includes(word)))
    const lines: CheckLine[] = []
    for (const check of plan) {
      const line: CheckLine = {
        page: check.page,
        seller: check.sellerName,
        service: check.service,
        path: check.request.path,
        body: shorten(typeof check.request.body === 'string' ? check.request.body : new TextDecoder().decode(check.request.body)),
        quoteUsdc: check.quote.ok ? check.quote.usdc.toString() : null,
        quoteRefusal: check.quote.ok ? null : check.quote.reason,
        outcome: null,
      }
      // Not sent: what the app itself would refuse to send, and a free model, which a seller would make for real.
      const free = check.quote.ok && check.quote.usdc === 0n
      if (free) line.quoteRefusal = 'free: a seller would make this for real, so it is not sent'
      if (!dry && check.quote.ok && !free) {
        try {
          const session = await within(client.connect(check.seller), timeoutSeconds, check.sellerName)
          line.outcome = readOutcome(await within(session.request(check.request), timeoutSeconds, check.sellerName))
        } catch (cause) {
          line.outcome = readFailure(cause)
        }
      }
      lines.push(line)
      onLine(line)
    }
    return { buyer: key.address, sellers: sellers.length, lines, paymentSignatures: paymentSignatures(client) }
  } finally {
    await client.close()
  }
}
