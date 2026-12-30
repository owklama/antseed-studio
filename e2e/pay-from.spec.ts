import { expect, pictureAnswer, test, WALLET } from './app'
import type { Page, Request } from '@playwright/test'

test.use({ wallet: WALLET })

const APP_BUYER = '0x9999999999999999999999999999999999999999'
const PROMPT = 'An ant carrying a green seed across wet moss'

/** The Antseed app on this computer, pretended: it names its buyer and answers a picture, and records what it was asked to pay for. */
async function pretendApp(app: Page, state = { running: true }): Promise<Request[]> {
  const asked: Request[] = []
  await app.route('**/antseed-app/**', (route) => {
    const request = route.request()
    if (!state.running) return route.fulfill({ status: 502, json: { error: { code: 'antseed_app_unreachable' } } })
    if (new URL(request.url()).pathname === '/antseed-app/_antseed/buyer-identities') {
      return route.fulfill({ json: { ok: true, identities: [{ name: 'default', address: APP_BUYER }] } })
    }
    asked.push(request)
    const answer = pictureAnswer()
    return route.fulfill('json' in answer ? { status: answer.status, json: answer.json } : { status: 502 })
  })
  return asked
}

// The top bar's own: the model chooser in the page below opens a dialog too, once the sellers are read.
const pill = (app: Page) => app.getByRole('banner').locator('button[aria-haspopup="dialog"][aria-expanded]')
const payFrom = (app: Page) => app.getByRole('radiogroup', { name: 'Pay from' })

test('without the Antseed app the wallet menu offers no choice of what pays', async ({ app }) => {
  await app.goto('/image')
  await pill(app).click()
  await expect(app.getByRole('region', { name: 'Deposit' })).toBeVisible()
  await expect(payFrom(app)).toHaveCount(0)
})

test('with the Antseed app running, choosing it sends the work through the app, and the choice is kept', async ({ app, seller }) => {
  const asked = await pretendApp(app)
  await app.goto('/image')
  await pill(app).click()
  await expect(payFrom(app).getByRole('radio', { name: 'Studio balance' })).toBeChecked()
  await payFrom(app).getByRole('radio', { name: 'Antseed app', exact: true }).click()
  await expect(payFrom(app).getByRole('radio', { name: 'Antseed app', exact: true })).toBeChecked()
  await app.keyboard.press('Escape')

  await app.getByRole('textbox').first().fill(PROMPT)
  await app.getByRole('button', { name: /^Generate/ }).click()
  await expect(app.getByRole('region', { name: 'Images' }).getByRole('img').first()).toBeVisible()

  // The app was asked once, for the seller the price was read from; the studio's own buyer sent nothing.
  expect(asked).toHaveLength(1)
  expect(new URL(asked[0].url()).pathname).toBe('/antseed-app/v1/images/generations')
  expect(asked[0].headers()['x-antseed-pin-peer']).toMatch(/^[0-9a-f]{40}$/)
  expect(asked[0].postDataJSON()).toMatchObject({ prompt: PROMPT })
  expect(seller.sent).toEqual([])

  await app.reload()
  await pill(app).click()
  await expect(payFrom(app).getByRole('radio', { name: 'Antseed app', exact: true })).toBeChecked()
})

test('once the app has been seen, the choice stays with the app marked closed, and comes back when the app is opened', async ({ app }) => {
  const state = { running: true }
  await pretendApp(app, state)
  await app.goto('/image')
  await pill(app).click()
  await expect(payFrom(app).getByRole('radio', { name: 'Antseed app', exact: true })).toBeEnabled()

  state.running = false
  await app.reload()
  await pill(app).click()
  const closed = payFrom(app).getByRole('radio', { name: 'Antseed app closed' })
  await expect(closed).toBeDisabled()
  await expect(payFrom(app).getByRole('radio', { name: 'Studio balance' })).toBeChecked()

  // The app is opened while the menu is still showing.
  state.running = true
  await expect(payFrom(app).getByRole('radio', { name: 'Antseed app', exact: true })).toBeEnabled({ timeout: 10_000 })
})

test('switching what pays does not move the wallet menu while the other balance loads', async ({ app }) => {
  // A slow app, so the moment between the two balances lasts long enough to be seen.
  await app.route('**/antseed-app/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    await route.fulfill({ json: { ok: true, identities: [{ name: 'default', address: APP_BUYER }] } })
  })
  await app.goto('/image')
  await pill(app).click()
  await expect(payFrom(app).getByRole('radio', { name: 'Antseed app', exact: true })).toBeEnabled()
  // Every frame from here on: how tall the menu is, how wide the pill is, and whether the menu ever said it was connecting.
  await app.evaluate(() => {
    const seen = { sizes: new Set<string>(), connecting: false }
    ;(window as unknown as { seen: typeof seen }).seen = seen
    const watch = () => {
      const menu = document.querySelector<HTMLElement>('[role="dialog"]')
      const button = document.querySelector<HTMLElement>('header button[aria-haspopup="dialog"][aria-expanded]')
      if (menu && button) seen.sizes.add(`${menu.offsetHeight}x${button.offsetWidth}`)
      if (menu?.innerText.includes('Connecting…')) seen.connecting = true
      requestAnimationFrame(watch)
    }
    watch()
  })
  await payFrom(app).getByRole('radio', { name: 'Antseed app', exact: true }).click()
  await expect(payFrom(app).getByRole('radio', { name: 'Antseed app', exact: true })).toBeChecked()
  await expect(app.getByText('Live on Base')).toBeVisible()
  await payFrom(app).getByRole('radio', { name: 'Studio balance' }).click()
  await expect(payFrom(app).getByRole('radio', { name: 'Studio balance' })).toBeChecked()
  await expect(app.getByText('Live on Base')).toBeVisible()
  const seen = await app.evaluate(() => {
    const { sizes, connecting } = (window as unknown as { seen: { sizes: Set<string>; connecting: boolean } }).seen
    return { sizes: [...sizes], connecting }
  })
  // The switch was really watched in between, and nothing changed size.
  expect(seen.connecting).toBe(true)
  expect(seen.sizes, seen.sizes.join(' ')).toHaveLength(1)
})

test('each side of the choice says what it means in a bubble on hover, and the row has no label of its own', async ({ app }) => {
  const state = { running: true }
  await pretendApp(app, state)
  await app.goto('/image')
  await pill(app).click()
  await expect(app.getByRole('dialog').getByText('Pay from', { exact: true })).toHaveCount(0)
  await payFrom(app).getByRole('radio', { name: 'Studio balance' }).hover()
  await expect(app.getByText('Pay from the deposit kept in this browser')).toBeVisible()
  await payFrom(app).getByRole('radio', { name: 'Antseed app', exact: true }).hover()
  await expect(app.getByText('Pay from your Antseed app balance while the app is open')).toBeVisible()

  state.running = false
  await app.reload()
  await pill(app).click()
  await payFrom(app).getByRole('radio', { name: 'Antseed app closed' }).hover()
  await expect(app.getByText('Open the Antseed app to pay from its balance')).toBeVisible()
})
