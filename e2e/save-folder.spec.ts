import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, PNG, test as base } from './app'

/*
  These tests run in a browser profile kept on disk, as a visitor's is, where
  every other test gets a throwaway (private) window. The app keeps the chosen
  folder in IndexedDB, and in a private window the browser Playwright downloads
  quits the moment a folder is read back out of it: the whole browser goes, not
  only the page. A profile on disk reads it back as a visitor's browser does.
  The profile is a new empty folder for each test and is removed after it.
*/
const test = base.extend({
  context: async ({ playwright, browserName, launchOptions, headless, channel, baseURL, viewport }, run) => {
    const profile = await mkdtemp(join(tmpdir(), 'save-folder-'))
    const context = await playwright[browserName].launchPersistentContext(profile, { ...launchOptions, headless, channel, baseURL, viewport })
    await run(context)
    await context.close()
    await rm(profile, { recursive: true, force: true })
  },
})

/*
  The browser's folder picker cannot be driven from outside, so it is answered
  with a real folder the browser owns (its private file system). Everything
  after the pick is the app's own code writing real files into it.
*/
const pickPrivateFolder = () => {
  Object.assign(window, {
    showDirectoryPicker: async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Studio files', { create: true }),
  })
}

const filesInFolder = async () => {
  const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('Studio files', { create: true })
  const found: Record<string, number> = {}
  for await (const [name, handle] of folder.entries()) {
    // While a file is written the browser keeps a second, passing file beside it, gone the moment the write ends.
    if (name.endsWith('.crswap')) continue
    if (handle.kind === 'file') found[name] = (await handle.getFile()).size
  }
  return found
}

/** The files the app has on record as copied (`written` in `src/library/folderStore.ts`): what it will not copy again. */
const filesOnRecord = () =>
  new Promise<string[]>((resolve, reject) => {
    const opening = indexedDB.open('antseed-studio-save-folder')
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const database = opening.result
      const reading = database.transaction('kept', 'readonly').objectStore('kept').get('written')
      reading.onerror = () => reject(reading.error)
      reading.onsuccess = () => {
        database.close()
        resolve(Object.values((reading.result as Record<string, string> | undefined) ?? {}).sort())
      }
    }
  })

test('a chosen folder gets every file already here and every file added after, and is remembered', async ({ app }) => {
  await app.addInitScript(pickPrivateFolder)
  await app.goto('/assets')
  const upload = async (name: string) => {
    const chooser = app.waitForEvent('filechooser')
    await app.getByRole('button', { name: 'Upload' }).first().click()
    await (await chooser).setFiles({ ...PNG, name, buffer: Buffer.concat([PNG.buffer, Buffer.from(name)]) })
  }
  await upload('before.png')
  await expect(app.getByRole('radio', { name: 'Uploaded 1' })).toBeVisible()

  // With a file and no folder, the side column says so; the one button chooses a folder and the warning goes.
  const warning = app.getByRole('complementary').getByRole('status').filter({ hasText: 'Only in this browser' })
  await expect(warning).toBeVisible()
  await app.getByRole('button', { name: 'Save to a folder' }).click()
  await expect(app.getByRole('button', { name: 'Studio files' })).toBeVisible()
  await expect(warning).toHaveCount(0)
  await expect.poll(() => app.evaluate(filesInFolder)).toEqual({ 'before.png': PNG.buffer.length + 10 })

  await upload('after.png')
  await expect.poll(() => app.evaluate(filesInFolder).then(Object.keys)).toEqual(expect.arrayContaining(['before.png', 'after.png']))
  // A file shows in the folder before the app has noted the copy, and a reload in between would copy it again under a second name.
  await expect.poll(() => app.evaluate(filesOnRecord)).toEqual(['after.png', 'before.png'])

  // After a reload the folder is still chosen, and nothing is copied twice.
  await app.reload()
  await expect(app.getByRole('button', { name: 'Studio files' })).toBeVisible()
  await upload('later.png')
  await expect.poll(() => app.evaluate(filesInFolder).then((files) => Object.keys(files).sort())).toEqual(['after.png', 'before.png', 'later.png'])

  // Letting go of the folder leaves its files where they are.
  await app.getByRole('button', { name: 'Stop saving to this folder' }).click()
  await expect(app.getByRole('button', { name: 'Save to a folder' })).toBeVisible()
  await expect(warning).toBeVisible()
  expect(Object.keys(await app.evaluate(filesInFolder))).toHaveLength(3)
})

test('two tabs on one folder copy a new file once', async ({ app, context }) => {
  await context.addInitScript(pickPrivateFolder)
  await app.goto('/assets')
  await app.getByRole('button', { name: 'Save to a folder' }).click()
  await expect(app.getByRole('button', { name: /Studio files/ }).first()).toBeVisible()
  const second = await context.newPage()
  await second.route('http://127.0.0.1:8917/**', (route) => route.abort())
  await second.goto('/assets')
  await expect(second.getByRole('button', { name: /Studio files/ }).first()).toBeVisible()

  for (const name of ['one.png', 'two.png', 'three.png']) {
    const chooser = app.waitForEvent('filechooser')
    await app.getByRole('button', { name: 'Upload' }).first().click()
    await (await chooser).setFiles({ ...PNG, name, buffer: Buffer.concat([PNG.buffer, Buffer.from(name)]) })
    await expect(second.getByRole('button', { name: `Open ${name}` })).toBeVisible()
  }
  await expect.poll(() => app.evaluate(filesInFolder).then((found) => Object.keys(found).sort())).toEqual(['one.png', 'three.png', 'two.png'])
  // Long enough for the second tab to have written copies of its own, had it thought them missing.
  await second.waitForTimeout(1000)
  expect(Object.keys(await second.evaluate(filesInFolder)).sort()).toEqual(['one.png', 'three.png', 'two.png'])
  await second.close()
})
