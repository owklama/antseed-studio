import { expect, test } from './app'

test('a copy button keeps its size, and what sits beside it stays put, while it says Copied', async ({ app, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await app.goto('/mcp')

  const command = app.locator('#mcp-setup').getByRole('button', { name: /^Copy the/ })
  const commandBox = await command.boundingBox()
  await command.click()
  const copiedCommand = app.locator('#mcp-setup').getByRole('button', { name: 'Copied', exact: true }).last()
  await expect(copiedCommand).toBeVisible()
  expect(await copiedCommand.boundingBox()).toEqual(commandBox)

  const card = app.getByRole('region', { name: 'What to ask for' })
  const beside = card.getByRole('button', { name: 'See the setup' })
  const prompt = card.getByRole('button', { name: /^Copy for/ })
  // Brought into view first, so the click does not scroll the page between the two measurements.
  await prompt.scrollIntoViewIfNeeded()
  const besideBox = await beside.boundingBox()
  const promptBox = await prompt.boundingBox()
  await prompt.click()
  const copiedPrompt = card.getByRole('button', { name: 'Copied', exact: true })
  await expect(copiedPrompt).toBeVisible()
  expect(await copiedPrompt.boundingBox()).toEqual(promptBox)
  expect(await beside.boundingBox()).toEqual(besideBox)
})

test('on a very wide window the feature cards run to the window’s edges, with the chosen one in the middle', async ({ app }) => {
  await app.setViewportSize({ width: 2560, height: 1300 })
  await app.goto('/mcp')
  const row = app.getByRole('region', { name: 'What to ask for' })
  const box = (await row.boundingBox())!
  expect(box.x).toBeLessThanOrEqual(0)
  expect(box.x + box.width).toBeGreaterThanOrEqual(2540)
  const front = (await row.getByRole('heading', { name: 'Generate an image' }).locator('xpath=ancestor::li').boundingBox())!
  expect(Math.abs(front.x + front.width / 2 - 1280)).toBeLessThan(12)
})

test('the agent tabs start on the same line as the page under them', async ({ app }) => {
  await app.goto('/mcp')
  const tab = (await app.getByRole('tab', { name: 'OpenClaw' }).boundingBox())!
  const setup = (await app.locator('#mcp-setup').boundingBox())!
  expect(tab.x).toBe(setup.x)
})
