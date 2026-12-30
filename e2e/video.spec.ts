import { expect, PNG, test } from './app'
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'

const modes = (app: Page) => app.getByRole('radiogroup', { name: 'What to make' })

/** Upload a picture through the library window that a slot opens, and choose it. */
async function chooseUpload(app: Page) {
  const picker = app.getByRole('dialog')
  await expect(picker).toBeVisible()
  const uploaded = picker.getByRole('button', { name: new RegExp(PNG.name) })
  if ((await uploaded.count()) === 0) {
    const chooser = app.waitForEvent('filechooser')
    await picker.getByRole('button', { name: 'Upload media' }).click()
    await (await chooser).setFiles(PNG)
  }
  // An upload may be taken at once, or wait to be chosen from the list.
  await uploaded.first().click({ timeout: 3000 }).catch(() => {})
  await expect(picker).toBeHidden()
}

test('the Video page lists a model, its price and the modes sellers offer', async ({ app }) => {
  await app.goto('/video')
  await expect(modes(app).getByRole('radio', { name: 'Create' })).toBeChecked()
  for (const name of ['Reference', 'Edit', 'Extend', 'Upscale']) await expect(modes(app).getByRole('radio', { name })).toBeVisible()
  await expect(app.getByText(/^\d+(\.\d+)? USDC$/).first()).toBeVisible()
  // No wallet: the priced button asks for one, and nothing can be sent.
  await expect(app.getByRole('button', { name: /Connect wallet/ })).toHaveCount(2)
})

test('every mode opens without an error', async ({ app }) => {
  await app.goto('/video')
  await expect(modes(app)).toBeVisible()
  const names = await modes(app).getByRole('radio').allInnerTexts()
  expect(names.length).toBeGreaterThan(1)
  for (const name of names) {
    await modes(app).getByRole('radio', { name, exact: true }).click()
    await expect(modes(app).getByRole('radio', { name, exact: true })).toBeChecked()
    await expect(app.getByText('Model', { exact: true })).toBeVisible()
  }
})

test('on Create the Frames card takes a first frame and a last frame', async ({ app }) => {
  await app.goto('/video')
  await app.getByText('Frames', { exact: true }).click()
  await chooseUpload(app)
  const card = app.getByRole('region', { name: 'Frames' })
  await expect(card.getByRole('img', { name: `First frame: ${PNG.name}` })).toBeVisible()

  await card.getByRole('button', { name: 'Add a picture' }).click()
  await chooseUpload(app)
  await expect(card.getByRole('img')).toHaveCount(2)

  // Removing the first frame leaves one picture, which is then the first frame.
  await card.getByRole('button', { name: 'Remove first frame' }).click()
  await expect(card.getByRole('img')).toHaveCount(1)
  await expect(card.getByRole('img', { name: `First frame: ${PNG.name}` })).toBeVisible()

  await card.getByRole('button', { name: 'Remove first frame' }).click()
  await expect(card).toBeHidden()
  await expect(app.getByText('Frames', { exact: true })).toBeVisible()
})

test('references are on the Reference tab, and Create has only frames', async ({ app }) => {
  await app.goto('/video')
  await expect(app.getByText('Frames', { exact: true })).toBeVisible()
  await expect(app.getByText('References', { exact: true })).toHaveCount(0)
  await expect(app.getByText('First frame · Last frame', { exact: true })).toBeVisible()

  await modes(app).getByRole('radio', { name: 'Reference' }).click()
  await app.getByText('References', { exact: true }).click()
  await chooseUpload(app)
  await expect(app.getByRole('region', { name: 'References' }).getByRole('img', { name: `Reference 1: ${PNG.name}` })).toBeVisible()
  await expect(modes(app).getByRole('radio', { name: 'Reference' })).toBeChecked()
})

test('the settings bar switches the sound and opens the length slider', async ({ app }) => {
  await app.goto('/video')
  const bar = app.getByRole('group', { name: 'Settings' })
  const sound = bar.getByRole('switch', { name: 'Sound' })
  const was = await sound.getAttribute('aria-checked')
  await sound.click()
  await expect(sound).not.toHaveAttribute('aria-checked', was ?? '')

  const length = bar.getByRole('button', { name: 'Length' })
  const before = await length.innerText()
  await length.click()
  // Always the slider, however few lengths the seller makes: never a list.
  await expect(app.getByRole('group', { name: 'Length' }).getByRole('slider', { name: 'Length' })).toBeVisible()
  await expect(app.getByRole('menu')).toHaveCount(0)
  await app.keyboard.press('Escape')
  expect(before).toMatch(/\d+ s/)
})

test('the model menu opens', async ({ app }) => {
  await app.goto('/video')
  await app.getByRole('button', { name: /Model/ }).first().click()
  await expect(app.getByRole('dialog').or(app.getByRole('menu')).or(app.getByRole('listbox')).first()).toBeVisible()
})

test('the arrow keys move between modes, and Tab reaches only the chosen one', async ({ app }) => {
  await app.goto('/video')
  const group = modes(app)
  const all = group.getByRole('radio')
  const first = all.first()
  await expect(first).toHaveAttribute('aria-checked', 'true')
  await expect(first).toHaveAttribute('tabindex', '0')
  await expect(all.nth(1)).toHaveAttribute('tabindex', '-1')

  await first.focus()
  await app.keyboard.press('ArrowRight')
  await expect(all.nth(1)).toHaveAttribute('aria-checked', 'true')
  await expect(all.nth(1)).toBeFocused()
  await app.keyboard.press('ArrowLeft')
  await expect(first).toHaveAttribute('aria-checked', 'true')
  await expect(first).toBeFocused()
})

test('the Frames card on Create lists videos too, and a picked one guides the clip on a Reference model', async ({ app }) => {
  const MP4 = { name: 'guide.mp4', mimeType: 'video/mp4', buffer: readFileSync(new URL('./files/source-5s.mp4', import.meta.url)) }
  await app.goto('/video')
  await app.getByText('Frames', { exact: true }).click()
  const picker = app.getByRole('dialog')
  const chooser = app.waitForEvent('filechooser')
  await picker.getByRole('button', { name: 'Upload media' }).click()
  await (await chooser).setFiles(MP4)
  await picker.getByRole('button', { name: /guide\.mp4/ }).click()
  await expect(picker).toBeHidden()
  await expect(modes(app).getByRole('radio', { name: 'Reference' })).toBeChecked()
  await expect(app.getByText('guide.mp4')).toBeVisible()
})

test('the References card lists videos too, and a picked one guides the clip on a Reference model', async ({ app }) => {
  const MP4 = { name: 'guide.mp4', mimeType: 'video/mp4', buffer: readFileSync(new URL('./files/source-5s.mp4', import.meta.url)) }
  await app.goto('/video')
  await modes(app).getByRole('radio', { name: 'Reference' }).click()
  await app.getByText('References', { exact: true }).click()
  const picker = app.getByRole('dialog')
  const chooser = app.waitForEvent('filechooser')
  await picker.getByRole('button', { name: 'Upload media' }).click()
  await (await chooser).setFiles(MP4)
  await picker.getByRole('button', { name: /guide\.mp4/ }).click()
  await expect(picker).toBeHidden()
  await expect(modes(app).getByRole('radio', { name: 'Reference' })).toBeChecked()
  await expect(app.getByText('guide.mp4')).toBeVisible()

  // The picture slots of a mode whose model takes no video still list pictures only.
  await modes(app).getByRole('radio', { name: 'Lip sync' }).click()
  await app.getByText('Portrait', { exact: true }).click()
  await expect(app.getByRole('dialog').getByRole('button', { name: 'Upload media' })).toBeVisible()
  await expect(app.getByRole('dialog').getByRole('button', { name: /guide\.mp4/ })).toHaveCount(0)
})

test('the settings column fades at an end with more scrolled behind it', async ({ app }) => {
  await app.setViewportSize({ width: 1440, height: 700 })
  await app.goto('/video')
  const settings = app.getByRole('group', { name: 'Settings' })
  await expect(settings).toBeAttached()
  const mask = () => settings.evaluate((bar) => getComputedStyle(bar.parentElement!).maskImage)
  // More below: the foot fades, the head does not.
  await expect.poll(mask).toMatch(/^linear-gradient\(rgba\(0, 0, 0, 0\), rgb\(0, 0, 0\) 0px.*calc\(100% - 16px\)/)
  await settings.scrollIntoViewIfNeeded()
  await expect.poll(mask).toMatch(/rgb\(0, 0, 0\) 16px, rgb\(0, 0, 0\) 100%/)
})

test('on a narrow window the example prompt stays clear of the settings under it', async ({ app }) => {
  await app.setViewportSize({ width: 1120, height: 700 })
  await app.goto('/video')
  const prompt = app.getByText(/^Prompt\s*A slow dolly in/)
  await expect(prompt).toBeVisible()
  const gap = await prompt.evaluate((words) => words.nextElementSibling!.getBoundingClientRect().top - words.getBoundingClientRect().bottom)
  expect(gap).toBeGreaterThanOrEqual(8)
})

test('in a short window the example starts at its top with the way on in view', async ({ app }) => {
  await app.setViewportSize({ width: 1120, height: 700 })
  await app.goto('/video')
  await app.getByRole('button', { name: 'Start the example' }).click()
  const example = app.getByRole('region', { name: 'Example: a video in nine steps' })
  await expect(example.getByRole('button', { name: 'Close the example' })).toBeInViewport({ ratio: 1 })
  await expect(example.getByRole('button', { name: 'Next' })).toBeInViewport({ ratio: 1 })
  expect(await example.evaluate((box) => box.parentElement!.scrollTop)).toBe(0)
})

test('Tab stays inside the file picker while it covers the page', async ({ app }) => {
  await app.goto('/video')
  await app.getByText('Frames', { exact: true }).click()
  const picker = app.getByRole('dialog')
  await expect(picker).toBeVisible()
  for (let press = 0; press < 12; press += 1) {
    await app.keyboard.press('Tab')
    expect(await picker.evaluate((panel) => panel.contains(document.activeElement))).toBe(true)
  }
  await app.keyboard.press('Shift+Tab')
  expect(await picker.evaluate((panel) => panel.contains(document.activeElement))).toBe(true)
  await app.keyboard.press('Escape')
  await expect(picker).toBeHidden()
})

test('a model picked in the top bar is shown even when the page was on a mode that does not sell it', async ({ app }) => {
  await app.goto('/video')
  await modes(app).getByRole('radio', { name: 'Edit' }).click()
  await expect(modes(app).getByRole('radio', { name: 'Edit' })).toBeChecked()
  await app.locator('header').first().getByText('Video', { exact: true }).first().hover()
  await app.getByText('Kling 3', { exact: true }).last().click()
  await expect(modes(app).getByRole('radio', { name: 'Edit' })).not.toBeChecked()
  await expect(app.getByRole('complementary').getByText('Kling 3').first()).toBeVisible()
})
