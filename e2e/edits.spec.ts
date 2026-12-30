import type { Page } from '@playwright/test'
import { accepted, delivered, expect, test, WALLET, type Seller } from './app'

test.use({ wallet: WALLET })

/** The sample video with the Relight tool open and a preset chosen: one press away from a paid edit. */
async function relightReady(app: Page) {
  await app.goto('/studio')
  await app.getByText('Try the sample video').click()
  await app.getByRole('button', { name: 'Relight', exact: true }).click()
  await app.getByRole('radio', { name: 'Golden hour' }).check({ force: true })
}

const generate = (app: Page) => app.getByRole('button', { name: /^Generate .*USDC/ })
/** The requests that start a job: the only ones that can lead to a charge. */
const creates = (seller: Seller) => seller.sent.filter((request) => request.path.endsWith('/video/queue'))

test('a price above the limit for one edit: Accept says why it will not download', async ({ app, seller }) => {
  seller.answers.push(accepted('1500000'))
  await relightReady(app)
  await generate(app).click()

  await app.getByRole('button', { name: /^Accept/ }).click()
  await expect(app.getByRole('alert').filter({ hasText: 'above the limit' })).toBeVisible()
  // Nothing was downloaded: the create is the only request the seller got.
  expect(seller.sent).toHaveLength(1)
})

test('a request that got no answer can be cleared after a reload, with its video no longer open', async ({ app, seller }) => {
  test.setTimeout(90_000)
  // The request leaves, a payment was signed for it, and no answer comes back.
  seller.answers.push({ fails: 'the connection closed' })
  await relightReady(app)
  await generate(app).click()
  await expect(app.getByRole('button', { name: 'Clear and allow new edits' })).toBeVisible({ timeout: 30_000 })

  // The sample video is not opened again by a reload, so the edit's strip is nowhere to be pressed.
  await app.reload()
  const waiting = app.getByRole('region', { name: 'Edit waiting for you' })
  await waiting.getByRole('button', { name: 'Clear and allow new edits' }).click()
  await app.getByRole('dialog').getByRole('button', { name: 'Clear and allow new edits' }).click()
  await expect(waiting).toHaveCount(0)

  // New edits can start again.
  seller.answers.push(accepted('162500'))
  await relightReady(app)
  await generate(app).click()
  // The video is read again before the request leaves, which a busy machine takes as long over as the first time.
  await expect.poll(() => creates(seller).length, { timeout: 30_000 }).toBe(2)
})

test('a time still being typed does not let one press buy at a price the button never showed', async ({ app, seller }) => {
  test.setTimeout(90_000)
  await relightReady(app)
  await expect(generate(app)).toContainText('0.1625 USDC')

  // Five seconds are selected. A longer end is typed and not confirmed: pressing Generate is what takes it.
  const end = app.getByRole('textbox', { name: 'End', exact: true })
  await end.fill('0:27')
  await generate(app).click()
  await expect(generate(app)).toContainText('0.78 USDC')
  await app.waitForTimeout(1500)
  expect(seller.sent).toEqual([])

  // The new price is on the button now, and a press buys at it.
  seller.answers.push(accepted('780000'))
  await generate(app).click()
  // Cutting 24 seconds in the browser takes a while.
  await expect.poll(() => creates(seller).length, { timeout: 45_000 }).toBe(1)
  expect(String(creates(seller)[0].body?.duration)).toMatch(/^24s?$/)
})

test('a seller that states no price: nothing is downloaded until Accept, and the question survives a reload', async ({ app, seller }) => {
  test.setTimeout(90_000)
  // The job is taken, and the answer carries no price.
  seller.answers.push({ status: 200, json: { queue_id: 'job-1', request_id: 'job-1' } })
  await relightReady(app)
  await generate(app).click()

  const accept = app.getByRole('button', { name: /^Accept .*0\.1625 USDC/ })
  await expect(accept).toBeVisible({ timeout: 30_000 })
  await expect(app.getByText('Not stated')).toBeVisible()
  expect(seller.sent).toHaveLength(1)

  await app.reload()
  await expect(accept).toBeVisible({ timeout: 30_000 })
  expect(seller.sent).toHaveLength(1)

  seller.answers.push(delivered())
  await accept.click()
  await expect.poll(() => seller.sent.length).toBe(2)
  await expect(accept).toHaveCount(0)
})
