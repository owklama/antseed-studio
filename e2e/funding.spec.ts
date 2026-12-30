import { expect, test, WALLET } from './app'
import type { Page } from '@playwright/test'

test.use({ wallet: WALLET })

const pill = (app: Page) => app.getByRole('button', { name: /free in the deposit|\$5\.00/ }).first()

/** Opens the Deposit window on "Add funds" from the wallet menu. */
async function openDeposit(app: Page) {
  await app.goto('/image')
  await expect(app.getByText('$5.00')).toBeVisible()
  await pill(app).click()
  await app.getByRole('button', { name: 'Add funds' }).click()
  const window = app.getByRole('dialog', { name: 'Deposit' })
  await expect(window).toBeVisible()
  return window
}

test('typing an amount with a decimal point does not shake the Deposit window', async ({ app }) => {
  const window = await openDeposit(app)
  const amount = window.getByRole('textbox', { name: 'Amount to add' })
  const hint = window.getByText('Type an amount such as 1 or 2.50.')
  // The card the field sits in: the field's row, then the card.
  const card = amount.locator('xpath=ancestor::div[2]')

  await amount.fill('')
  const before = await card.boundingBox()
  // Each of these is on the way to 0.50: none is a mistake, so nothing is said and the field keeps its height.
  for (const typed of ['0', '0.', '0.5', '0.50']) {
    await amount.fill(typed)
    await expect(hint).toBeHidden()
    expect(await card.boundingBox()).toEqual(before)
  }
  // What can never be an amount is still called out.
  await amount.fill('abc')
  await expect(hint).toBeVisible()
})

test('the Deposit window stays inside a short window and scrolls inside itself', async ({ app }) => {
  await app.setViewportSize({ width: 1120, height: 520 })
  const window = await openDeposit(app)
  const box = (await window.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(520)
  // Its last line can be brought into view without the page behind it moving.
  await window.getByText('Exact price per job').scrollIntoViewIfNeeded()
  await expect(window.getByText('Exact price per job')).toBeInViewport()
  expect(await app.evaluate(() => globalThis.scrollY)).toBe(0)
})

test('the wallet menu keeps its place and stays inside the window', async ({ app }) => {
  await app.setViewportSize({ width: 1120, height: 480 })
  await app.goto('/image')
  await pill(app).click()
  const menu = app.getByRole('region', { name: 'Deposit' }).locator('xpath=ancestor::*[@role="dialog"]')
  await expect(menu).toBeVisible()
  const first = (await menu.boundingBox())!
  expect(first.x).toBeGreaterThanOrEqual(0)
  expect(first.x + first.width).toBeLessThanOrEqual(1120)
  expect(first.y + first.height).toBeLessThanOrEqual(480)

  // The help bubble and "Copied" are drawn over the menu: neither moves or resizes it.
  await menu.getByRole('button', { name: 'About the deposit' }).hover()
  await expect(menu.getByRole('tooltip')).toBeVisible()
  expect(await menu.boundingBox()).toEqual(first)
  await menu.getByRole('button', { name: 'Copy wallet address' }).click()
  expect(await menu.boundingBox()).toEqual(first)
})

test('a button that is off does not light up under the pointer', async ({ app }) => {
  const window = await openDeposit(app)
  await window.getByRole('radio', { name: 'Withdraw' }).click()
  // The pretend wallet holds no ETH for the fee, so the withdrawal cannot go.
  const withdraw = window.getByRole('button', { name: /^Withdraw / })
  await expect(withdraw).toBeDisabled()
  const colour = () => withdraw.evaluate((button) => getComputedStyle(button).backgroundColor)
  const resting = await colour()
  await withdraw.hover({ force: true })
  // Longer than the colour's transition.
  await app.waitForTimeout(300)
  expect(await colour()).toBe(resting)
})

test('withdraw offers the same quick amounts as adding, up to what is free', async ({ app }) => {
  const window = await openDeposit(app)
  await window.getByRole('radio', { name: 'Withdraw' }).click()
  const amount = window.getByRole('textbox', { name: 'Amount to withdraw' })
  // $5.00 is free: 1.00 and 5.00 can be pressed, the two above it cannot.
  await expect(window.getByRole('button', { name: '10.00', exact: true })).toBeDisabled()
  await expect(window.getByRole('button', { name: '25.00', exact: true })).toBeDisabled()
  await window.getByRole('button', { name: '1.00', exact: true }).click()
  await expect(amount).toHaveValue('1.00')
  await expect(window.getByRole('button', { name: '1.00', exact: true })).toHaveAttribute('aria-pressed', 'true')
})
