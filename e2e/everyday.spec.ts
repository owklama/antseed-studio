import { readFileSync } from 'node:fs'
import { accepted, expect, pictureAnswer, PNG, test, WALLET } from './app'

/**
 * Everyday actions that used to do something other than what they looked
 * like: found by driving every page by hand, one test each.
 */
test.use({ wallet: WALLET })

const JPEG = { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: readFileSync(new URL('./files/picture.jpg', import.meta.url)) }
const MP4 = { name: 'clip.mp4', mimeType: 'video/mp4', buffer: readFileSync(new URL('./files/source-5s.mp4', import.meta.url)) }

test('a reload keeps the Image prompt and model', async ({ app }) => {
  await app.goto('/image')
  await app.getByRole('button', { name: /^Model/ }).click()
  await app.getByRole('button', { name: /GPT Image 2/ }).click()
  await app.getByRole('textbox').first().fill('A lighthouse at dusk')
  await expect.poll(() => app.evaluate(() => localStorage.getItem('antseed-studio.workspace') ?? '')).toContain('A lighthouse at dusk')
  await app.reload()
  await expect(app.getByRole('textbox').first()).toHaveValue('A lighthouse at dusk')
  await expect(app.getByRole('button', { name: /^Model/ })).toContainText('GPT Image 2')
})

test('a reload keeps the Video prompt, its settings and its frames', async ({ app }) => {
  await app.goto('/video')
  await app.getByRole('textbox').first().fill('An ant climbs a blade of grass')
  await app.getByRole('switch', { name: 'Sound' }).click()
  await app.locator('aside input[type=file]').first().setInputFiles(PNG)
  await expect(app.getByRole('img', { name: /^First frame/ })).toBeVisible()
  await app.getByRole('button', { name: 'Add a picture' }).click()
  await app.getByRole('dialog').locator('input[type=file]').setInputFiles(JPEG)
  await app.getByRole('dialog').getByRole('button', { name: 'Use photo.jpg' }).click()
  await expect(app.getByRole('img', { name: /^Last frame/ })).toBeVisible()
  await expect.poll(() => app.evaluate(() => localStorage.getItem('antseed-studio.workspace') ?? '')).toMatch(/"lastFrame":"[^"]+"/)

  await app.reload()
  await expect(app.getByRole('textbox').first()).toHaveValue('An ant climbs a blade of grass')
  await expect(app.getByRole('switch', { name: 'Sound' })).toHaveAttribute('aria-checked', 'false')
  await expect(app.getByRole('img', { name: 'First frame: ant.png' })).toBeVisible()
  await expect(app.getByRole('img', { name: 'Last frame: photo.jpg' })).toBeVisible()
})

test('a reload opens the Studio video that was open', async ({ app }) => {
  await app.goto('/studio')
  await app.locator('input[type=file]').first().setInputFiles(MP4)
  await expect(app.getByRole('button', { name: 'Remove video' })).toBeVisible({ timeout: 20_000 })
  await expect.poll(() => app.evaluate(() => localStorage.getItem('antseed-studio.workspace') ?? '')).toMatch(/"studioClip":"[^"]+"/)
  await app.reload()
  await expect(app.getByRole('button', { name: 'Remove video' })).toBeVisible({ timeout: 20_000 })
  await expect(app.getByText('clip.mp4').first()).toBeVisible()

  // Taken out by hand, it stays out.
  await app.getByRole('button', { name: 'Remove video' }).click()
  await expect.poll(() => app.evaluate(() => localStorage.getItem('antseed-studio.workspace') ?? '')).toContain('"studioClip":null')
  await app.reload()
  await expect(app.getByText('Try the sample video')).toBeVisible()
})

test('Create shows only the pictures its request carries', async ({ app, seller }) => {
  await app.goto('/video')
  await app.getByRole('textbox').first().fill('An ant')
  // Two frames on Create, then a reference on the Reference tab.
  await app.locator('aside input[type=file]').first().setInputFiles(PNG)
  const add = async (file: typeof PNG) => {
    await app.getByRole('button', { name: 'Add a picture' }).click()
    await app.getByRole('dialog').locator('input[type=file]').setInputFiles(file)
    await app.getByRole('dialog').getByRole('button', { name: `Use ${file.name}` }).click()
    await expect(app.getByRole('dialog')).toBeHidden()
  }
  await add(JPEG)
  // Create has no place for a third picture, and stays on Create.
  await expect(app.getByRole('button', { name: 'Add a picture' })).toHaveCount(0)
  await expect(app.getByRole('radio', { name: 'Create', exact: true })).toBeChecked()
  await app.getByRole('radio', { name: 'Reference' }).click()
  // The frames stay behind on Create: the References card starts empty.
  await app.getByText('References', { exact: true }).click()
  await app.getByRole('dialog').locator('input[type=file]').setInputFiles(PNG)
  await app.getByRole('dialog').getByRole('button', { name: `Use ${PNG.name}` }).click()
  await expect(app.getByRole('img', { name: /^Reference 1/ })).toBeVisible()

  await app.getByRole('radio', { name: 'Create', exact: true }).click()
  const card = app.getByRole('region', { name: 'Frames' })
  await expect(card.getByRole('img')).toHaveCount(2)
  await expect(card.getByRole('img', { name: /^Reference/ })).toHaveCount(0)

  seller.answers.push(accepted('275000'))
  await app.getByRole('button', { name: /^Generate/ }).click()
  await expect.poll(() => seller.sent.length).toBeGreaterThan(0)
  expect(Object.keys(seller.sent[0].body ?? {}).filter((key) => /reference/.test(key))).toEqual([])

  // Back on Reference it is still there.
  await app.getByRole('radio', { name: 'Reference' }).click()
  await expect(app.getByRole('img', { name: /^Reference 1/ })).toBeVisible()
})

test('a video that is being made can be stopped waiting for, and is kept', async ({ app, seller }) => {
  seller.answers.push(accepted('250000'), { fails: 'connection dropped' }, { fails: 'connection dropped' }, { fails: 'connection dropped' })
  await app.goto('/video')
  await app.getByRole('textbox').first().fill('An ant')
  await app.getByRole('button', { name: /^Generate/ }).click()
  await app.getByRole('button', { name: 'Stop waiting' }).click()
  await expect(app.getByText('Paused')).toBeVisible()
  await expect(app.getByRole('button', { name: 'Resume' })).toBeVisible()
  await app.getByRole('button', { name: 'Give it up' }).click()
  await expect(app.getByRole('button', { name: /^Generate/ })).toBeEnabled()
})

test('picking a file made earlier keeps a prompt that is already typed', async ({ app, seller }) => {
  seller.answers.push(pictureAnswer())
  await app.goto('/image')
  const prompt = app.getByRole('textbox').first()
  await prompt.fill('First ant')
  await app.getByRole('button', { name: /^Generate/i }).click()
  await expect(app.getByRole('button', { name: 'Open picture: First ant' })).toBeVisible()

  await prompt.fill('My own careful prompt')
  await app.getByRole('button', { name: 'Your files' }).click()
  await app.getByRole('tab', { name: 'Generations' }).click()
  await app.getByRole('dialog').getByRole('button', { name: /^Use / }).first().click()
  await expect(prompt).toHaveValue('My own careful prompt')
  await expect(app.getByText('Your prompt was kept.')).toBeVisible()

  // With nothing typed, the file's prompt is taken as before.
  await prompt.fill('')
  await app.getByRole('button', { name: 'Your files' }).click()
  await app.getByRole('tab', { name: 'Generations' }).click()
  await app.getByRole('dialog').getByRole('button', { name: /^Use / }).first().click()
  await expect(prompt).toHaveValue('First ant')
})

test('a Home card for a model no seller has says so', async ({ app }) => {
  await app.goto('/')
  await app.getByRole('link', { name: /Seedance 2\.5/ }).first().click()
  await expect(app).toHaveURL(/\/video$/)
  await expect(app.getByText('Seedance 2.5 is not sold on the network right now.')).toBeVisible()
})

test('a Home tool card opens its tool once a video is open', async ({ app }) => {
  await app.goto('/')
  await app.getByRole('link', { name: /Change location/ }).first().click()
  await expect(app.getByText('Open a video first. Change location opens when it is in.')).toBeVisible()
  await app.getByText('Try the sample video').click()
  await expect(app.getByRole('button', { name: 'Change tool' })).toBeVisible({ timeout: 20_000 })
  await expect(app.getByRole('complementary').first()).toContainText(/change location/i)
})

test('Back closes a large preview, and the arrows step through the results', async ({ app, seller }) => {
  seller.answers.push(pictureAnswer(), pictureAnswer())
  await app.goto('/')
  await app.getByRole('button', { name: 'Image', exact: true }).click()
  const prompt = app.getByRole('textbox').first()
  for (const words of ['First ant', 'Second ant']) {
    await prompt.fill(words)
    await app.getByRole('button', { name: /^Generate/i }).click()
    await expect(app.getByRole('button', { name: `Open picture: ${words}` })).toBeVisible()
  }
  await app.getByRole('button', { name: 'Open picture: Second ant' }).click()
  await expect(app.getByRole('dialog', { name: 'Picture: Second ant' })).toBeVisible()
  await app.keyboard.press('ArrowRight')
  await expect(app.getByRole('dialog', { name: 'Picture: First ant' })).toBeVisible()
  await app.keyboard.press('ArrowLeft')
  await expect(app.getByRole('dialog', { name: 'Picture: Second ant' })).toBeVisible()

  await app.goBack()
  await expect(app.getByRole('dialog')).toBeHidden()
  await expect(app).toHaveURL(/\/image$/)

  // Closed by hand, the step it added is gone: Back then leaves the page as usual.
  await app.getByRole('button', { name: 'Open picture: Second ant' }).click()
  await app.keyboard.press('Escape')
  await expect(app.getByRole('dialog')).toBeHidden()
  await app.waitForTimeout(200)
  await app.goBack()
  await expect(app).toHaveURL(/\/$/)
})

test('in Assets, Back closes an open file and a selection does not outlive its list', async ({ app }) => {
  await app.goto('/')
  await app.getByRole('button', { name: 'Assets', exact: true }).click()
  await app.locator('input[type=file]').first().setInputFiles([PNG, MP4])
  await app.getByRole('button', { name: 'Open ant.png' }).click()
  await expect(app.getByRole('button', { name: 'Use in Image page' })).toBeVisible()
  await app.goBack()
  await expect(app.getByRole('button', { name: 'Use in Image page' })).toBeHidden()
  await expect(app).toHaveURL(/\/assets$/)

  await app.getByLabel('Select ant.png').check({ force: true })
  await expect(app.getByRole('button', { name: 'Clear selection' })).toBeVisible()
  await app.getByRole('button', { name: /^Videos/ }).click()
  await app.getByRole('button', { name: /^Videos/ }).click()
  await expect(app.getByRole('button', { name: 'Clear selection' })).toBeHidden()
  await expect(app.getByLabel('Select ant.png')).not.toBeChecked()
})

test('Back to Home lands where the page was left', async ({ app }) => {
  await app.goto('/')
  const home = app.locator('#home')
  await home.evaluate((page) => page.scrollTo(0, 900))
  await expect.poll(() => home.evaluate((page) => page.scrollTop)).toBeGreaterThan(500)
  const left = await home.evaluate((page) => page.scrollTop)
  await app.getByRole('button', { name: 'Image', exact: true }).click()
  await app.goBack()
  await expect.poll(() => home.evaluate((page) => page.scrollTop)).toBe(left)
  // Asked for by name, it starts at the top.
  await app.getByRole('button', { name: 'Image', exact: true }).click()
  await app.getByRole('button', { name: 'Home', exact: true }).click()
  expect(await app.locator('#home').evaluate((page) => page.scrollTop)).toBe(0)
})
