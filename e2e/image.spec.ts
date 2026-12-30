import { expect, test } from './app'

test('the Image page shows a model, a price and asks for a wallet', async ({ app }) => {
  await app.goto('/image')
  await expect(app.getByRole('heading', { name: 'Start creating with Antseed' })).toBeVisible()
  await expect(app.getByText(/\d+(\.\d+)? USDC/).first()).toBeVisible()
  await expect(app.getByRole('button', { name: /Connect wallet/ })).toHaveCount(2)
})

test('an example fills the prompt', async ({ app }) => {
  await app.goto('/image')
  const example = 'Product shot of a matte black espresso machine on a concrete counter, soft window light'
  await app.getByRole('button', { name: example }).click()
  await expect(app.getByRole('textbox').first()).toHaveValue(example)
})

test('the setting chips open their menus above the prompt', async ({ app }) => {
  await app.goto('/image')
  for (const name of ['Shape', 'File']) {
    await app.getByRole('button', { name: new RegExp(`^${name}`) }).click()
    const menu = app.getByRole('menu')
    await expect(menu).toBeVisible()
    await app.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  }
})

test('an uploaded picture chosen from the files stays on the Image page', async ({ app }) => {
  await app.goto('/image')
  await expect(app.getByText(/\d+(\.\d+)? USDC/).first()).toBeVisible()
  await app.getByRole('button', { name: 'Your files' }).click()
  const picker = app.getByRole('dialog', { name: 'Start from a file' })
  // Only pictures can be worked from here, so the picker offers no videos and no filter for them.
  await expect(picker.getByRole('radiogroup', { name: 'Kind of file' })).toHaveCount(0)
  await expect(picker.locator('input[type=file]')).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp')
  // Files are uploaded on the Uploads tab only.
  for (const name of ['Generations', 'Edits']) {
    await picker.getByRole('tab', { name }).click()
    await expect(picker.getByRole('button', { name: 'Upload media' })).toHaveCount(0)
  }
  await picker.getByRole('tab', { name: 'Uploads' }).click()
  await picker.locator('input[type=file]').setInputFiles('e2e/files/picture.jpg')
  await picker.getByRole('button', { name: 'Use picture.jpg' }).click()
  await expect(picker).toBeHidden()
  await expect(app).toHaveURL(/\/image$/)
  // None of the pretend sellers' image models takes a picture, and the page says so instead of leaving.
  await expect(app.getByRole('status')).toHaveText('No image model on the network takes a picture to work from right now.')
})

test('the model menu stays inside the window when "More models" makes it taller', async ({ app }) => {
  await app.goto('/image')
  await expect(app.getByText(/\d+(\.\d+)? USDC/).first()).toBeVisible()
  await app.getByRole('complementary', { name: 'Image settings' }).locator('button[aria-haspopup="dialog"]').click()
  const menu = app.getByRole('dialog', { name: 'Model' })
  await menu.getByRole('button', { name: /More models/ }).click()
  await expect(menu.getByRole('switch')).toBeInViewport({ ratio: 1 })
  await expect.poll(() => menu.evaluate((card) => card.getBoundingClientRect().bottom <= window.innerHeight)).toBe(true)
})

test('the row of settings leaves room for a focus ring on its first chip', async ({ app }) => {
  await app.goto('/image')
  const files = app.getByRole('button', { name: 'Your files' })
  await expect(files).toBeVisible()
  // The row scrolls, so it clips: a ring is 2px wide and 2px off the chip.
  const room = await files.evaluate((chip) => {
    const row = chip.closest('.overflow-x-auto')!.getBoundingClientRect()
    const box = chip.getBoundingClientRect()
    return Math.min(box.left - row.left, box.top - row.top, row.bottom - box.bottom)
  })
  expect(room).toBeGreaterThanOrEqual(4)
})
