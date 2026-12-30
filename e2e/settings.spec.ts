import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test, WALLET } from './app'

const settings = (app: Page) => app.getByRole('dialog', { name: 'Settings' })
const gear = (app: Page) => app.getByRole('banner').getByRole('button', { name: 'Settings' })
// The top bar's own: the model chooser in the page below opens a dialog too.
const pill = (app: Page) => app.getByRole('banner').locator('button[aria-haspopup="dialog"][aria-expanded]')

test('the gear on the top bar opens settings; Escape and a press outside close it', async ({ app }) => {
  await app.goto('/')
  await gear(app).click()
  await expect(settings(app)).toBeVisible()
  await expect(settings(app).getByRole('heading', { name: 'Models' })).toBeVisible()
  await expect(settings(app).getByRole('heading', { name: 'Files' })).toBeVisible()
  await expect(settings(app).getByRole('heading', { name: 'Tips' })).toBeVisible()
  // No Antseed app on this computer: nothing to choose between.
  await expect(settings(app).getByRole('radiogroup', { name: 'Pay from' })).toHaveCount(0)
  await app.keyboard.press('Escape')
  await expect(settings(app)).toBeHidden()
  // Focus goes back to where it came from, so the keyboard carries on from there.
  await expect(gear(app)).toBeFocused()

  await gear(app).click()
  await expect(settings(app)).toBeVisible()
  await app.mouse.click(20, 400)
  await expect(settings(app)).toBeHidden()

  await gear(app).click()
  await settings(app).getByRole('button', { name: 'Close' }).click()
  await expect(settings(app)).toBeHidden()
})

test('showing adult models is switched on in settings, reaches the model menu, and is kept across a reload', async ({ app }) => {
  await app.goto('/image')
  const model = app.getByRole('button', { name: /^Model/ }).first()
  await expect(model).toBeVisible()

  await gear(app).click()
  const adult = settings(app).getByRole('switch', { name: 'Show adult models' })
  await expect(adult).not.toBeChecked()
  await adult.click()
  await expect(adult).toBeChecked()
  expect(await app.evaluate(() => window.localStorage.getItem('antseed-studio.show-adult-models'))).toBe('1')
  await app.keyboard.press('Escape')

  // The page under the window took the change without a reload: its model menu says adult models are listed.
  await model.click()
  await app.getByRole('button', { name: /^More models/ }).click()
  await expect(app.getByText('Models marked as adult content are listed.')).toBeVisible()
  await expect(app.getByRole('dialog', { name: 'Model' }).getByRole('switch')).toBeChecked()
  await app.keyboard.press('Escape')

  await app.reload()
  await gear(app).click()
  await expect(settings(app).getByRole('switch', { name: 'Show adult models' })).toBeChecked()
  // And off again.
  await settings(app).getByRole('switch', { name: 'Show adult models' }).click()
  expect(await app.evaluate(() => window.localStorage.getItem('antseed-studio.show-adult-models'))).toBeNull()
})

test('"Show again" brings a closed tip back without a reload', async ({ app }) => {
  await app.goto('/studio')
  await app.getByText('Try the sample video').click()
  await expect(app.getByRole('button', { name: '7 edits' })).toBeVisible()
  await app.getByRole('button', { name: 'Relight', exact: true }).click()
  await expect(app.getByRole('note')).toBeVisible()
  await app.keyboard.press('Escape')
  await expect(app.getByRole('note')).toHaveCount(0)
  expect(await app.evaluate(() => window.localStorage.getItem('antseed-studio.draft-tip-seen'))).toBe('1')

  await gear(app).click()
  await settings(app).getByRole('button', { name: 'Show again' }).click()
  await expect(settings(app).getByText('Tips you closed will show again.')).toBeVisible()
  await expect(settings(app).getByRole('button', { name: 'Show again' })).toBeDisabled()
  expect(await app.evaluate(() => [window.localStorage.getItem('antseed-studio.draft-tip-seen'), window.localStorage.getItem('antseed-studio.samples-notice-seen')])).toEqual([null, null])
  await settings(app).getByRole('button', { name: 'Close' }).click()

  // The edit is still being composed, so its tip is back over the selection.
  await expect(app.getByRole('note')).toBeVisible()
})

test.describe('with a wallet', () => {
  test.use({ wallet: WALLET })

  test('the wallet menu has a Settings row that opens the window and puts the menu away', async ({ app }) => {
    await app.goto('/image')
    await pill(app).click()
    await expect(app.getByRole('region', { name: 'Deposit' })).toBeVisible()
    await app.getByRole('button', { name: 'Settings', exact: true }).last().click()
    await expect(settings(app)).toBeVisible()
    await expect(app.getByRole('region', { name: 'Deposit' })).toHaveCount(0)
  })

  test('"Pay from" in settings is the wallet menu\'s own choice, and is kept', async ({ app }) => {
    // The Antseed app on this computer, pretended: it names its buyer.
    await app.route('**/antseed-app/**', (route) =>
      new URL(route.request().url()).pathname === '/antseed-app/_antseed/buyer-identities'
        ? route.fulfill({ json: { ok: true, identities: [{ name: 'default', address: '0x9999999999999999999999999999999999999999' }] } })
        : route.fulfill({ status: 502 }),
    )
    await app.goto('/image')
    await gear(app).click()
    const payFrom = settings(app).getByRole('radiogroup', { name: 'Pay from' })
    await expect(payFrom.getByRole('radio', { name: 'Studio balance' })).toBeChecked()
    await payFrom.getByRole('radio', { name: 'Antseed app', exact: true }).click()
    await expect(payFrom.getByRole('radio', { name: 'Antseed app', exact: true })).toBeChecked()
    await app.keyboard.press('Escape')

    await pill(app).click()
    await expect(app.getByRole('radiogroup', { name: 'Pay from' }).getByRole('radio', { name: 'Antseed app', exact: true })).toBeChecked()

    await app.reload()
    await gear(app).click()
    await expect(settings(app).getByRole('radiogroup', { name: 'Pay from' }).getByRole('radio', { name: 'Antseed app', exact: true })).toBeChecked()
  })
})

test.describe('the save folder', () => {
  // A browser profile kept on disk, for the reason `save-folder.spec.ts` gives: a folder read back out of IndexedDB quits a private window.
  const onDisk = test.extend({
    context: async ({ playwright, browserName, launchOptions, headless, channel, baseURL, viewport }, run) => {
      const profile = await mkdtemp(join(tmpdir(), 'settings-folder-'))
      const context = await playwright[browserName].launchPersistentContext(profile, { ...launchOptions, headless, channel, baseURL, viewport })
      await run(context)
      await context.close()
      await rm(profile, { recursive: true, force: true })
    },
  })

  onDisk('is chosen and let go in settings, and the Assets page shows the same folder', async ({ app }) => {
    // The browser's folder picker cannot be driven from outside, so it is answered with a real folder the browser owns.
    await app.addInitScript(() => {
      Object.assign(window, {
        showDirectoryPicker: async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Studio files', { create: true }),
      })
    })
    // Home has not opened the library: settings opens it to learn of the folder.
    await app.goto('/')
    await gear(app).click()
    await settings(app).getByRole('button', { name: 'Choose folder' }).click()
    await expect(settings(app).getByText('Every file is copied to Studio files.')).toBeVisible()
    await settings(app).getByRole('button', { name: 'Close' }).click()

    await app.goto('/assets')
    await expect(app.getByRole('button', { name: 'Studio files' })).toBeVisible()

    // Still chosen after a reload, and let go from settings.
    await app.reload()
    await gear(app).click()
    await expect(settings(app).getByText('Every file is copied to Studio files.')).toBeVisible()
    await settings(app).getByRole('button', { name: 'Stop saving' }).click()
    await expect(settings(app).getByRole('button', { name: 'Choose folder' })).toBeVisible()
    await settings(app).getByRole('button', { name: 'Close' }).click()
    await expect(app.getByRole('button', { name: 'Save to a folder' })).toBeVisible()
  })
})
