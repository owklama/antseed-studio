import { expect, test } from './app'

test('the home page shows the sections and real seller facts', async ({ app }) => {
  await app.goto('/')
  await expect(app.getByRole('heading', { name: 'Pay per second. No subscription.' })).toBeVisible()
  await expect(app.getByRole('heading', { name: 'How it works' })).toBeVisible()
  const telegram = app.getByRole('link', { name: 'Join on Telegram' })
  await expect(telegram).toHaveAttribute('href', 'https://t.me/antseed')
  await expect(telegram).toHaveAttribute('target', '_blank')
})

test('the navbar goes to each page at a plain address', async ({ app }) => {
  await app.goto('/')
  const nav = app.getByRole('navigation', { name: 'Workspaces' })
  for (const [name, path] of [['Image', '/image'], ['Video', '/video'], ['Studio', '/studio'], ['Assets', '/assets'], ['Home', '/']] as const) {
    await nav.getByText(name, { exact: true }).click()
    await expect(app).toHaveURL(new RegExp(`${path}$`))
  }
})

test('an old #/page link is rewritten on arrival', async ({ app }) => {
  await app.goto('/#/video')
  await expect(app).toHaveURL(/\/video$/)
  await expect(app.getByRole('radiogroup', { name: 'What to make' })).toBeVisible()
})

test('Connect wallet opens our own connect window', async ({ app }) => {
  await app.goto('/')
  await app.getByRole('button', { name: 'Connect wallet' }).first().click()
  const window = app.getByRole('dialog')
  await expect(window).toBeVisible()
  await app.keyboard.press('Escape')
  await expect(window).toBeHidden()
})

test('the banner captions fit whole at the narrowest window', async ({ app }) => {
  await app.setViewportSize({ width: 1120, height: 700 })
  await app.goto('/')
  const captions = app.getByRole('region', { name: 'Start here' }).locator('a > span:last-child')
  await expect(captions).toHaveCount(3)
  for (const caption of await captions.all()) {
    const cut = await caption.evaluate((span) => span.scrollWidth - span.clientWidth)
    expect(cut, await caption.innerText()).toBeLessThanOrEqual(0)
  }
})

test('the tool row fades out at an end with more behind it', async ({ app }) => {
  await app.goto('/')
  const row = app.getByRole('list').filter({ has: app.getByRole('link', { name: /Edit with prompt/ }) })
  const mask = () => row.evaluate((list) => getComputedStyle(list).maskImage)
  // At rest only the far end is cut: opaque from the first pixel, clear at the last.
  await expect.poll(mask).toMatch(/rgb\(0, 0, 0\) 0px, rgb\(0, 0, 0\) calc\(100% - 32px\)/)
  await app.getByRole('button', { name: 'More tools' }).click()
  await expect(app.getByRole('button', { name: 'Earlier tools' })).toBeVisible()
  await expect.poll(mask).toContain('rgb(0, 0, 0) 32px')
})

test('a nav menu too tall for the window fades at the edge it scrolls under', async ({ app }) => {
  await app.setViewportSize({ width: 1120, height: 620 })
  await app.goto('/')
  await app.getByRole('navigation', { name: 'Workspaces' }).getByText('Image', { exact: true }).hover()
  const menu = app.getByRole('region', { name: 'Image' })
  await expect(menu).toBeVisible()
  await menu.getByRole('button', { name: 'More', exact: true }).click()
  const scroller = menu.locator('xpath=..')
  const fades = scroller.locator('xpath=following-sibling::div')
  await expect(fades).toHaveCount(1)
  await scroller.evaluate((box) => box.scrollTo(0, 120))
  await expect(fades).toHaveCount(2)
  await scroller.evaluate((box) => box.scrollTo(0, box.scrollHeight))
  await expect(fades).toHaveCount(1)
})
