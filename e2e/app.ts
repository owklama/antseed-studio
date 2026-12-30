import { readFileSync } from 'node:fs'
import { test as base, expect, type Page } from '@playwright/test'
import { SAMPLE_SNAPSHOT } from '../src/network/fixtures/generationSellers.ts'
import { SELLER_SNAPSHOT } from '../src/network/fixtures/sellerSnapshot.ts'

/** Where the app looks for its relay (`RELAY_URL` in `src/network/config.ts`). */
const RELAY = 'http://127.0.0.1:8917'

/**
 * The app with a pretend relay behind it. The relay's public seller list is
 * answered from the same made-up sellers the unit tests use, so the pages show
 * models and prices. Everything else the relay is asked is refused, and any
 * request to a host that is not this machine fails the test: nothing here may
 * reach a wallet, a chain or a seller.
 */
/** What the pretend seller answers with, in the shape a real seller's answer has. */
export type Answer = { status: number; json?: unknown; headers?: Record<string, string>; stream?: Buffer } | { fails: string }

/** One request the app sent to the pretend seller. */
export interface Sent {
  seller: string
  path: string
  method: string
  /** The body read as JSON, or null when it was not JSON. */
  body: Record<string, unknown> | null
}

/**
 * A seller that answers from a list, in order, and keeps what it was sent.
 * Every entry of `sent` is a request the app believed it was paying for or
 * asking a real seller, so its length is what a test checks to know whether
 * money would have moved.
 */
export interface Seller {
  answers: Answer[]
  sent: Sent[]
}

export interface Wallet {
  address: string
  /** USDC free in the deposit, in base units (1 USDC = 1000000). */
  freeUsdc: string
}

export const WALLET: Wallet = { address: '0x00000000000000000000000000000000000A11CE', freeUsdc: '5000000' }

/** The picture and the video the pretend seller delivers: small real files, so the app can measure them. */
export const RESULT_JPEG = readFileSync(new URL('./files/result.jpg', import.meta.url))
export const RESULT_MP4 = readFileSync(new URL('./files/result.mp4', import.meta.url))

export const pictureAnswer = (): Answer => ({ status: 200, json: { data: [{ b64_json: RESULT_JPEG.toString('base64') }] } })
/** A video job taken on at a price, in USDC base units. The id is given under both names: Venice sellers call it `queue_id`, fal sellers `request_id`. */
export const accepted = (priceUsdc: string, id = 'job-1'): Answer => ({ status: 200, json: { queue_id: id, request_id: id }, headers: { 'x-antseed-video-price-usdc': priceUsdc } })
export const processing = (): Answer => ({ status: 200, json: { status: 'PROCESSING' } })
export const delivered = (): Answer => ({ status: 200, headers: { 'content-type': 'video/mp4', 'x-antseed-video-delivered': '1' }, stream: RESULT_MP4 })

/**
 * Runs in the page before the app loads. Stands in for the three things that
 * would reach a wallet, the chain or a seller (see `withStandIns` in
 * `src/live/index.ts`): the wallet is connected on Base and can send nothing,
 * the deposit is read as `freeUsdc`, and the buyer hands every request to the
 * test's pretend seller. Everything else is the app's own code.
 */
function standIns(wallet: Wallet) {
  type Wire = { status: number; json?: unknown; headers?: Record<string, string>; stream?: string; fails?: string }
  const page = globalThis as unknown as { __antseedStandIns: unknown; pretendSeller(seller: string, request: unknown): Promise<Wire> }
  const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  let signed = 0
  page.__antseedStandIns = (real: { chain: object; listSellers(): Promise<unknown> }) => ({
    ...real,
    wallet: {
      account: () => ({ status: 'connected', address: wallet.address, chainId: 8453, walletName: 'Pretend wallet' }),
      watch: () => () => {},
      switchToBase: async () => {},
      disconnect: async () => {},
      provider: async () => {
        throw new Error('The pretend wallet sends no transactions')
      },
    },
    chain: {
      ...real.chain,
      readBuyerAccount: async () => ({ available: BigInt(wallet.freeUsdc), reserved: 0n, operator: wallet.address, operatorNonce: 1n, creditLimit: 0n, minFirstDeposit: 0n }),
      readWalletBalances: async () => ({ usdc: 0n, eth: 0n, allowance: 0n }),
    },
    openClient: async () => ({
      sellers: () => real.listSellers(),
      connect: async (seller: { peerId: string }) => ({
        async request(input: { method?: string; path: string; body?: Uint8Array | string }, callbacks?: { onChunk?(data: Uint8Array, done: boolean): void }) {
          const body = typeof input.body === 'string' ? input.body : input.body ? new TextDecoder().decode(input.body) : ''
          // A real buyer signs a payment authorization for each request it sends.
          signed += 1
          const answer = await page.pretendSeller(seller.peerId, { method: input.method ?? 'POST', path: input.path, body })
          if (answer.fails) throw new Error(answer.fails)
          if (answer.stream) callbacks?.onChunk?.(bytes(answer.stream), false)
          const headers = { ...(answer.json === undefined ? {} : { 'content-type': 'application/json' }), ...answer.headers }
          return { requestId: 'pretend', statusCode: answer.status, headers, body: answer.json === undefined ? new Uint8Array(0) : new TextEncoder().encode(JSON.stringify(answer.json)) }
        },
      }),
      close: () => {},
      paymentSignatures: () => signed,
    }),
  })
}

interface Fixtures {
  app: Page
  /** Set with `test.use({ wallet: WALLET })` to start with a pretend wallet connected. Null: no wallet, as a visitor arrives. */
  wallet: Wallet | null
  seller: Seller
}

/**
 * The app with a pretend relay behind it. The relay's public seller list is
 * answered from the same made-up sellers the unit tests use, so the pages show
 * models and prices. Everything else the relay is asked is refused, and any
 * request to a host that is not this machine is refused too: nothing here may
 * reach a wallet, a chain or a seller.
 */
export const test = base.extend<Fixtures>({
  wallet: [null, { option: true }],
  // Playwright reads a fixture's needs from this pattern, so it has to be written even when empty.
  // oxlint-disable-next-line no-empty-pattern
  seller: async ({}, run) => {
    await run({ answers: [], sent: [] })
  },
  app: async ({ page, wallet, seller }, run) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
    await page.route(`${RELAY}/**`, (route) => {
      if (new URL(route.request().url()).pathname === '/sellers') {
        return route.fulfill({ json: { peers: [...SAMPLE_SNAPSHOT, ...SELLER_SNAPSHOT], static: [], updatedAt: new Date().toISOString() } })
      }
      return route.abort()
    })
    await page.route(
      (url) => !['127.0.0.1', 'localhost'].includes(url.hostname) && url.protocol.startsWith('http'),
      (route) => route.abort(),
    )
    if (wallet) {
      await page.exposeFunction('pretendSeller', (peerId: string, request: { method: string; path: string; body: string }) => {
        let body: Sent['body'] = null
        try {
          body = JSON.parse(request.body) as Sent['body']
        } catch {
          // Not JSON: a request with no body.
        }
        seller.sent.push({ seller: peerId, path: request.path, method: request.method, body })
        const answer = seller.answers.shift()
        if (!answer) return { fails: 'the pretend seller has no answer left for this request' }
        if ('fails' in answer) return answer
        return { ...answer, stream: answer.stream?.toString('base64') }
      })
      await page.addInitScript(standIns, wallet)
    }
    await run(page)
    expect(problems, 'the page threw while the test ran').toEqual([])
  },
})

export { expect }

/** A small real PNG, for a picture the user adds. */
export const PNG = {
  name: 'ant.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGNk+M+AFTBhFx5OEgBuKAIPvVjlYgAAAABJRU5ErkJggg==', 'base64'),
}
