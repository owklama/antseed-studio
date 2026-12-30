#!/usr/bin/env node
/**
 * Asks every seller whether it would take the requests this app builds,
 * without paying for any of them.
 *
 *   pnpm relay                 # in another terminal; give it a minute or two
 *   pnpm check:sellers         # every model of every seller
 *   pnpm check:sellers --dry   # list what would be sent, and send nothing
 *   pnpm check:sellers seedance video:create   # only lines that contain one of these words
 *   pnpm check:sellers --sample   # the dry list for the tests' made-up sellers; needs no relay
 *
 * The requests are sent with a key made for the run and thrown away after it.
 * It has never held money, so a seller can only answer "payment required"
 * (good: the request was read and found fit to pay for) or turn the request
 * down for its shape (what this is looking for). Nothing is made or charged.
 * A free model is left out, because a seller would make it for real, and so is
 * anything the app itself would refuse to send.
 * The whole report is written to seller-check.json.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const words = process.argv.slice(2).filter((word) => !word.startsWith('--'))
const sample = process.argv.includes('--sample')
const dry = sample || process.argv.includes('--dry')
const dataUrl = (path, type) => `data:${type};base64,${readFileSync(new URL(path, import.meta.url)).toString('base64')}`
const media = {
  picture: dataUrl('../e2e/files/picture.jpg', 'image/jpeg'),
  video: { dataUrl: dataUrl('../e2e/files/source-5s.mp4', 'video/mp4'), seconds: 5 },
  sound: { dataUrl: dataUrl('../src/create/fixtures/voice-3s.wav', 'audio/wav'), seconds: 3 },
}

const usdc = (units) => (units === null ? '' : `${(Number(units) / 1e6).toFixed(6).replace(/0+$/, '').replace(/\.$/, '')} USDC`)
const MARK = { 'wants-payment': 'ok     ', refused: 'REFUSED', 'took-it': 'TOOK IT', 'no-answer': 'no answer' }

function print(line) {
  const what = `${line.page.padEnd(16)} ${line.seller.slice(0, 22).padEnd(22)} ${line.service}`
  if (line.quoteRefusal) return console.log(`not sent   ${what}  ${line.quoteRefusal}`)
  if (!line.outcome) return console.log(`would send  ${what}  ${usdc(line.quoteUsdc)}`)
  const { verdict, status, reason, requiredReserveUsdc } = line.outcome
  const tail = verdict === 'wants-payment' ? `button ${usdc(line.quoteUsdc) || 'n/a'}${requiredReserveUsdc ? `, seller wants ${usdc(requiredReserveUsdc)} held` : ''}` : `${status ?? ''} ${reason}`.trim()
  console.log(`${MARK[verdict]}  ${what}  ${tail}`)
}

const server = await createServer({ server: { host: '127.0.0.1', port: 5198, strictPort: true }, logLevel: 'error', configFile: new URL('../vite.config.ts', import.meta.url).pathname })
await server.listen()
const browser = await chromium.launch()
let failed = 1
try {
  const page = await browser.newPage()
  page.on('pageerror', (error) => console.error(`page error: ${error.message}`))
  await page.exposeFunction('reportLine', print)
  if (sample) {
    const [{ SAMPLE_SNAPSHOT }, { SELLER_SNAPSHOT }] = await Promise.all([server.ssrLoadModule('/src/network/fixtures/generationSellers.ts'), server.ssrLoadModule('/src/network/fixtures/sellerSnapshot.ts')])
    await page.route('**/sellers', (route) => route.fulfill({ json: { peers: [...SAMPLE_SNAPSHOT, ...SELLER_SNAPSHOT], static: [], updatedAt: new Date().toISOString() }, headers: { 'access-control-allow-origin': '*' } }))
  }
  await page.goto('http://127.0.0.1:5198/scripts/check.html')
  await page.waitForFunction(() => typeof window.runSellerCheck === 'function')
  const report = await page.evaluate((options) => window.runSellerCheck(options), { media, dry, only: words })
  writeFileSync('seller-check.json', `${JSON.stringify(report, null, 2)}\n`)

  const count = (verdict) => report.lines.filter((line) => line.outcome?.verdict === verdict).length
  const left = report.lines.filter((line) => line.quoteRefusal).length
  console.log('')
  if (dry) console.log(`${report.lines.length - left} requests would be sent, ${left} left out, across ${report.sellers} sellers. Nothing was sent.`)
  else {
    console.log(`${report.lines.length - left} requests from throwaway buyer ${report.buyer}, which holds no money.`)
    console.log(`${count('wants-payment')} fit to pay for, ${count('refused')} refused, ${count('took-it')} started unpaid, ${count('no-answer')} unanswered.`)
  }
  console.log('The full report, with each request as sent, is in seller-check.json.')
  failed = !dry && count('refused') + count('took-it') > 0 ? 1 : 0
} catch (cause) {
  console.error(cause instanceof Error ? cause.message : cause)
} finally {
  await browser.close()
  await server.close()
}
process.exit(failed)
