import { readFileSync } from 'node:fs'
import { accepted, expect, processing, test, WALLET } from './app'

test('the Studio opens empty and asks for a video', async ({ app }) => {
  await app.goto('/studio')
  await expect(app.getByRole('heading', { name: 'Cut, relight and recast your video.' })).toBeVisible()
  await expect(app.getByRole('button', { name: 'Choose video' })).toBeVisible()
  await expect(app.getByRole('button', { name: 'No edits yet' })).toBeVisible()
})

test('the sample video loads with its edits, plays and undoes', async ({ app }) => {
  await app.goto('/studio')
  await app.getByText('Try the sample video').click()
  await expect(app.getByRole('button', { name: '7 edits' })).toBeVisible()
  const edits = app.getByRole('group', { name: 'Edits' })
  await expect(edits.getByRole('button')).toHaveCount(7)

  await app.getByRole('button', { name: 'Play' }).click()
  await expect(app.getByRole('button', { name: 'Pause' })).toBeVisible()
  await app.getByRole('button', { name: 'Pause' }).click()

  await app.getByRole('button', { name: 'Undo' }).click()
  await expect(app.getByRole('button', { name: '6 edits' })).toBeVisible()
  await app.getByRole('button', { name: 'Redo' }).click()
  await expect(app.getByRole('button', { name: '7 edits' })).toBeVisible()
})

test('each tool states a real price a second', async ({ app }) => {
  await app.goto('/studio')
  await expect(app.getByText(/From \d+(\.\d+)? USDC \/ s/).first()).toBeAttached()
})

test.describe('in a short window', () => {
  test('the empty Studio keeps both ways in on screen', async ({ app }) => {
    await app.setViewportSize({ width: 1280, height: 600 })
    await app.goto('/studio')
    await expect(app.getByRole('button', { name: 'Choose video' })).toBeInViewport({ ratio: 1 })
    const sample = app.getByRole('button', { name: 'Try the sample video' })
    await expect(sample).toBeInViewport({ ratio: 1 })
    // Nothing is cut off by the timeline under it.
    const viewer = (await app.getByRole('region', { name: 'Viewer' }).boundingBox())!
    const link = (await sample.boundingBox())!
    expect(link.y + link.height).toBeLessThanOrEqual(viewer.y + viewer.height)
  })

  test('the result and the original sit side by side, and the sample pill fits on them', async ({ app }) => {
    await app.setViewportSize({ width: 1366, height: 660 })
    await app.goto('/studio')
    await app.getByText('Try the sample video').click()
    const videos = app.getByRole('region', { name: 'Viewer' }).locator('video')
    await expect(videos).toHaveCount(2)
    const [result, original] = [(await videos.nth(0).boundingBox())!, (await videos.nth(1).boundingBox())!]
    expect(result.y).toBe(original.y)
    expect(original.x + original.width).toBeLessThan(result.x + 3)
    expect(result.width).toBeGreaterThan(200)
    const pill = (await app.getByText('Sample video', { exact: true }).boundingBox())!
    const upload = (await app.getByRole('button', { name: 'Upload yours' }).boundingBox())!
    expect(pill.x).toBeGreaterThan(original.x)
    expect(upload.x + upload.width).toBeLessThan(result.x + result.width)
  })
})

test.describe('while an edit is being made', () => {
  test.use({ wallet: WALLET })

  test('the status on the picture keeps clear of the Final and Input tags', async ({ app, seller }) => {
    test.setTimeout(60_000)
    seller.answers.push(accepted('162500'), ...Array.from({ length: 20 }, processing))
    await app.goto('/studio')
    await app.getByText('Try the sample video').click()
    await app.getByRole('button', { name: 'Relight', exact: true }).click()
    await app.getByRole('radio', { name: 'Golden hour' }).check({ force: true })
    await app.getByRole('button', { name: /^Generate .*0\.1625 USDC/ }).click()

    const viewer = app.getByRole('region', { name: 'Viewer' })
    const status = viewer.locator('p', { hasText: 'Relight' }).first()
    await expect(status).toBeVisible({ timeout: 30_000 })
    const pill = (await status.boundingBox())!
    for (const name of ['Final', 'Input']) {
      const tag = (await viewer.getByText(name, { exact: true }).boundingBox())!
      const apart = pill.x >= tag.x + tag.width || tag.x >= pill.x + pill.width || pill.y >= tag.y + tag.height || tag.y >= pill.y + pill.height
      expect(apart, `the status covers the ${name} tag`).toBe(true)
    }
})

  })
test('play pressed right after jumping to the end starts over and keeps playing', async ({ app }) => {
  await app.goto('/studio')
  await app.locator('input[type=file]').first().setInputFiles('e2e/files/source-5s.mp4')
  const playhead = app.getByRole('slider', { name: 'Playhead' })
  await expect(playhead).toBeVisible({ timeout: 20_000 })
  // No wait between the two: the video is still on its way to the end when play is pressed.
  await app.keyboard.press('End')
  await app.keyboard.press('Space')
  await expect.poll(async () => Number(await playhead.getAttribute('aria-valuenow'))).toBeGreaterThan(0.3)
  await expect(app.getByRole('button', { name: 'Pause' })).toBeVisible()
  expect(Number(await playhead.getAttribute('aria-valuenow'))).toBeLessThan(4)
})

test('keys pressed in an open menu do not reach the video behind it', async ({ app }) => {
  await app.goto('/studio')
  await app.getByText('Try the sample video').click()
  await app.getByRole('button', { name: 'Edit with prompt', exact: true }).click()
  const playhead = app.getByRole('slider', { name: 'Playhead' })
  const before = await playhead.getAttribute('aria-valuenow')
  await app.getByRole('button', { name: /^Quality/ }).click()
  await expect(app.getByRole('menu')).toBeVisible()
  await app.keyboard.press('ArrowDown')
  await app.keyboard.press('ArrowRight')
  await app.keyboard.press('c')
  await expect(app.getByRole('menu')).toBeVisible()
  expect(await playhead.getAttribute('aria-valuenow')).toBe(before)
  await expect(app.getByRole('button', { name: /^Remove cut/ })).toHaveCount(0)
})

test('a file that is refused while a video is still being read in keeps its reason on the stage', async ({ app }) => {
  await app.goto('/studio')
  await expect(app.getByRole('button', { name: 'Choose video' })).toBeVisible()
  const video = readFileSync(new URL('./files/source-5s.mp4', import.meta.url)).toString('base64')
  // A video is dropped, and before it is read in, a file that is not a video.
  await app.evaluate((base64) => {
    const stage = document.querySelector('section[aria-label="Viewer"]')!
    const drop = (file: File) => {
      const data = new DataTransfer()
      data.items.add(file)
      for (const kind of ['dragenter', 'dragover', 'drop']) stage.dispatchEvent(new DragEvent(kind, { dataTransfer: data, bubbles: true, cancelable: true }))
    }
    drop(new File([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], 'street.mp4', { type: 'video/mp4' }))
    drop(new File(['notes'], 'notes.txt', { type: 'text/plain' }))
  }, video)
  await expect(app.getByText('That file is not a video.', { exact: false })).toBeVisible()
  // Long enough for the first file to have been read in and found overtaken.
  await app.waitForTimeout(1500)
  await expect(app.getByText('That file is not a video.', { exact: false })).toBeVisible()
})

test('a video left playing is paused when the Studio is left, and does not start by itself on the way back', async ({ app }) => {
  await app.goto('/studio')
  await app.locator('input[type=file]').first().setInputFiles('e2e/files/source-5s.mp4')
  await expect(app.getByRole('slider', { name: 'Playhead' })).toBeVisible({ timeout: 20_000 })
  await app.getByRole('button', { name: 'Play' }).click()
  await expect(app.getByRole('button', { name: 'Pause' })).toBeVisible()
  const pages = app.getByRole('navigation', { name: 'Workspaces' })
  await pages.getByRole('button', { name: 'Assets' }).click()
  await pages.getByRole('button', { name: 'Studio' }).click()
  await expect(app.getByRole('slider', { name: 'Playhead' })).toBeVisible()
  await expect(app.getByRole('button', { name: 'Play' })).toBeVisible()
  expect(await app.evaluate(() => [...document.querySelectorAll('video')].every((video) => video.paused))).toBe(true)
})

test('the keyboard still works the editor after a click on the zoom slider or on a preset', async ({ app }) => {
  await app.goto('/studio')
  await app.locator('input[type=file]').first().setInputFiles('e2e/files/source-5s.mp4')
  const playhead = app.getByRole('slider', { name: 'Playhead' })
  await expect(playhead).toBeVisible({ timeout: 20_000 })
  await app.keyboard.press('Shift+ArrowRight')

  const zoom = app.getByRole('slider', { name: 'Zoom' })
  await zoom.click()
  await expect(zoom).toBeFocused()
  // The arrows are the slider's own; the rest belong to the editor.
  const zoomed = await zoom.inputValue()
  await app.keyboard.press('ArrowRight')
  expect(await zoom.inputValue()).not.toBe(zoomed)
  expect(await playhead.getAttribute('aria-valuenow')).toBe('1')
  await app.keyboard.press('c')
  await expect(app.getByRole('button', { name: /^Remove cut/ })).toHaveCount(1)
  await app.keyboard.press('Control+z')
  await expect(app.getByRole('button', { name: /^Remove cut/ })).toHaveCount(0)
  await app.keyboard.press('Space')
  await expect(app.getByRole('button', { name: 'Pause' })).toBeVisible()
  await app.keyboard.press('Space')

  await app.getByRole('button', { name: 'Relight', exact: true }).click()
  const preset = app.getByRole('radio', { name: 'Golden hour' })
  await preset.check({ force: true })
  await expect(preset).toBeFocused()
  await app.keyboard.press('c')
  await expect(app.getByRole('button', { name: /^Remove cut/ })).toHaveCount(1)
  // The first Escape puts away the tip over the selection, the second closes the tool.
  await expect(app.getByRole('note')).toBeVisible()
  await app.keyboard.press('Escape')
  await expect(app.getByRole('note')).toHaveCount(0)
  await expect(preset).toBeFocused()
  await app.keyboard.press('Escape')
  await expect(app.getByRole('complementary', { name: 'Edit settings' })).toHaveCount(0)
})

test('the cuts made in a video are still there after a reload', async ({ app }) => {
  await app.goto('/studio')
  await app.locator('input[type=file]').first().setInputFiles('e2e/files/source-5s.mp4')
  const playhead = app.getByRole('slider', { name: 'Playhead' })
  await expect(playhead).toBeVisible({ timeout: 20_000 })
  await app.keyboard.press('Shift+ArrowRight')
  await app.keyboard.press('c')
  await app.keyboard.press('Shift+ArrowRight')
  await app.keyboard.press('Shift+ArrowRight')
  await app.keyboard.press('c')
  const cuts = app.getByRole('button', { name: /^Remove cut/ })
  await expect(cuts).toHaveCount(2)
  // Written once the video has its place in Assets.
  await expect.poll(() => app.evaluate(() => localStorage.getItem('antseed-studio.cuts'))).toContain('[1,3]')

  await app.reload()
  await expect(playhead).toBeVisible({ timeout: 20_000 })
  await expect(cuts).toHaveCount(2)
  // They came back as part of the video, not as a step to undo.
  await expect(app.getByRole('button', { name: 'Undo' })).toBeDisabled()

  await cuts.last().focus()
  await app.keyboard.press('Enter')
  await expect(cuts).toHaveCount(1)
  await app.reload()
  await expect(playhead).toBeVisible({ timeout: 20_000 })
  await expect(cuts).toHaveCount(1)
})
