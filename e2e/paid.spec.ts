import { accepted, delivered, expect, pictureAnswer, processing, test, WALLET } from './app'
import type { Page } from '@playwright/test'

test.use({ wallet: WALLET })

const PROMPT = 'An ant carrying a green seed across wet moss'
const generate = (app: Page) => app.getByRole('button', { name: /^Generate/ })

test('with a wallet the navbar shows the deposit and the buttons state their price', async ({ app, seller }) => {
  await app.goto('/image')
  await expect(app.getByText('$5.00')).toBeVisible()
  await expect(generate(app)).toContainText('USDC')
  await app.goto('/video')
  await expect(generate(app)).toContainText('0.25 USDC')
  // Looking costs nothing: no request has gone to a seller.
  expect(seller.sent).toEqual([])
})

test('a picture: one click sends one request, and the result is kept in Assets', async ({ app, seller }) => {
  seller.answers.push(pictureAnswer())
  await app.goto('/image')
  await app.getByRole('textbox').first().fill(PROMPT)
  await generate(app).click()

  const wall = app.getByRole('region', { name: 'Images' })
  await expect(wall.getByRole('img').first()).toBeVisible()
  expect(seller.sent).toHaveLength(1)
  expect(seller.sent[0].body).toMatchObject({ prompt: PROMPT })
  expect(typeof seller.sent[0].body?.model).toBe('string')

  await app.goto('/assets')
  await expect(app.getByRole('radio', { name: 'Generated 1' })).toBeVisible()
})

test('a picture the seller refuses for lack of funds is not kept, and is not sent twice', async ({ app, seller }) => {
  seller.answers.push({ status: 402, json: { error: 'payment_required', requiredReserve: '390000' } })
  await app.goto('/image')
  await app.getByRole('textbox').first().fill(PROMPT)
  await generate(app).click()
  await expect.poll(() => seller.sent.length).toBe(1)
  await app.waitForTimeout(1500)
  expect(seller.sent).toHaveLength(1)
  await app.goto('/assets')
  await expect(app.getByRole('radio', { name: 'Generated 0' })).toBeVisible()
})

test('a video: one create at the quoted price, then the result is kept in Assets', async ({ app, seller }) => {
  seller.answers.push(accepted('250000'), delivered())
  await app.goto('/video')
  await app.getByRole('textbox').first().fill(PROMPT)
  await generate(app).click()

  await expect(app.getByRole('region', { name: 'Videos' }).getByRole('button', { name: `Open video: ${PROMPT}` })).toBeVisible({ timeout: 20_000 })
  const creates = seller.sent.filter((request) => request.body?.prompt === PROMPT)
  expect(creates).toHaveLength(1)
  expect(creates[0].body).toMatchObject({ prompt: PROMPT })

  await app.goto('/assets')
  await expect(app.getByRole('radio', { name: 'Generated 1' })).toBeVisible()
})

test('a reload while a video is being made waits for the same job and pays for nothing new', async ({ app, seller }) => {
  test.setTimeout(60_000)
  seller.answers.push(accepted('250000'), processing())
  await app.goto('/video')
  await app.getByRole('textbox').first().fill(PROMPT)
  await generate(app).click()
  await expect.poll(() => seller.sent.length).toBe(2)

  seller.answers.push(delivered())
  await app.reload()
  await expect(app.getByRole('region', { name: 'Videos' }).getByRole('button', { name: `Open video: ${PROMPT}` })).toBeVisible({ timeout: 30_000 })
  expect(seller.sent.filter((request) => request.body?.prompt === PROMPT)).toHaveLength(1)
})

test('a seller that takes the job at more than the quote is not paid without asking', async ({ app, seller }) => {
  seller.answers.push(accepted('900000'), delivered())
  await app.goto('/video')
  await app.getByRole('textbox').first().fill(PROMPT)
  await generate(app).click()
  await expect.poll(() => seller.sent.length).toBe(1)
  await app.waitForTimeout(2000)
  // The download is what is charged: it must not have been asked for.
  expect(seller.sent).toHaveLength(1)
  await expect(app.getByText(/0\.9 USDC|0\.90 USDC/).first()).toBeVisible()
})

test('a Studio edit: the chosen seconds are cut in the browser, sent once, and the result is kept', async ({ app, seller }) => {
  test.setTimeout(90_000)
  seller.answers.push(accepted('162500'), delivered())
  await app.goto('/studio')
  await app.getByText('Try the sample video').click()
  await app.getByRole('button', { name: 'Relight', exact: true }).click()
  await app.getByRole('radio', { name: 'Golden hour' }).check({ force: true })
  await app.getByRole('button', { name: /^Generate .*0\.1625 USDC/ }).click()

  await expect(app.getByText('The video is here and kept in Assets.')).toBeVisible({ timeout: 60_000 })
  const creates = seller.sent.filter((request) => request.path.endsWith('/video/queue'))
  expect(creates).toHaveLength(1)
  // The seller is sent the five chosen seconds as a real MP4, with their length.
  expect(String(creates[0].body?.video_url)).toMatch(/^data:video\/mp4;base64,AAAA/)
  expect(String(creates[0].body?.duration)).toMatch(/^5s?$/)

  await app.goto('/assets')
  await expect(app.getByRole('radio', { name: 'Edited 1' })).toBeVisible()
})

test('a seller that takes the job without stating its price is not paid without asking', async ({ app, seller }) => {
  seller.answers.push({ status: 200, json: { queue_id: 'job-1', request_id: 'job-1' } }, delivered())
  await app.goto('/video')
  await app.getByRole('textbox').first().fill(PROMPT)
  await generate(app).click()
  await expect(app.getByText('Waiting for your yes')).toBeVisible()
  await app.waitForTimeout(1500)
  // The download is what is charged: it must not have been asked for.
  expect(seller.sent).toHaveLength(1)
  // The question holds across a reload, and a yes downloads the same job.
  await app.reload()
  await expect(app.getByText('Waiting for your yes')).toBeVisible()
  expect(seller.sent).toHaveLength(1)
  await app.getByRole('button', { name: 'Accept and download' }).click()
  await expect(app.getByRole('region', { name: 'Videos' }).getByRole('button', { name: `Open video: ${PROMPT}` })).toBeVisible({ timeout: 20_000 })
  expect(seller.sent.filter((request) => request.body?.prompt === PROMPT)).toHaveLength(1)
})
