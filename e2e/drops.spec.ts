import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { expect, test } from './app'

const PICTURE = fileURLToPath(new URL('./files/picture.jpg', import.meta.url))

/** A file dragged in from the desktop and let go at a point, through the browser itself: what the page does not take, the browser opens. */
async function dropFile(page: Page, x: number, y: number, path: string) {
  const browser = await page.context().newCDPSession(page)
  const data = { items: [], files: [path], dragOperationsMask: 1 }
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await browser.send('Input.dispatchDragEvent', { type, x, y, data })
}

for (const path of ['/', '/image', '/video', '/studio', '/assets']) {
  test(`a file dropped beside every drop zone on ${path} is not opened by the browser`, async ({ app }) => {
    await app.goto(path)
    // The top bar takes no files on any page.
    await dropFile(app, 700, 25, PICTURE)
    await app.waitForTimeout(500)
    expect(app.context().pages()).toHaveLength(1)
    expect(new URL(app.url()).pathname).toBe(path)
  })
}

test('the Video page\'s Frames card takes a dropped picture, empty and with one in it', async ({ app }) => {
  await app.goto('/video')
  const centre = async (name: RegExp | string) => {
    const box = (await app.locator('aside').getByText(name).first().locator('xpath=ancestor::*[self::label or self::section][1]').boundingBox())!
    return [box.x + box.width / 2, box.y + box.height / 2] as const
  }
  await expect(app.getByText('First frame · Last frame')).toBeVisible()
  await dropFile(app, ...(await centre('First frame · Last frame')), PICTURE)
  await expect(app.getByRole('img', { name: /^First frame/ })).toBeVisible()

  const card = (await app.getByRole('region', { name: 'Frames' }).boundingBox())!
  await dropFile(app, card.x + card.width / 2, card.y + 12, PICTURE)
  await expect(app.getByRole('img', { name: /^Last frame/ })).toBeVisible()
  expect(app.context().pages()).toHaveLength(1)
})
