import { expect, PNG, test } from './app'

test('an uploaded picture is kept, found by search, and survives a reload', async ({ app }) => {
  await app.goto('/assets')
  const chooser = app.waitForEvent('filechooser')
  await app.getByRole('button', { name: 'Upload' }).first().click()
  await (await chooser).setFiles(PNG)
  const file = app.getByRole('img', { name: new RegExp(PNG.name) }).or(app.getByText(PNG.name)).first()
  await expect(file).toBeVisible()
  // Its name shows while it is still being stored; the count moves only once it is safely written.
  await expect(app.getByRole('radio', { name: /All assets/ })).toContainText('1')

  // The file is written to the browser's storage a moment after it shows.
  await expect(app.getByRole('radio', { name: 'Uploaded 1' })).toBeVisible()
  await app.reload()
  await expect(file).toBeVisible()

  const search = app.getByRole('searchbox').or(app.getByPlaceholder('Search files by name or prompt'))
  await search.fill('no such file anywhere')
  await expect(app.getByText('No assets found')).toBeVisible()
  await app.getByRole('button', { name: 'Clear filters' }).click()
  await expect(file).toBeVisible()
})

test('the order bar keeps one choice', async ({ app }) => {
  await app.goto('/assets')
  const order = app.getByRole('radiogroup', { name: 'Order' })
  await order.getByRole('radio', { name: 'Oldest' }).click()
  await expect(order.getByRole('radio', { name: 'Oldest' })).toBeChecked()
  await expect(order.getByRole('radio', { name: 'Newest' })).not.toBeChecked()
})

test('a picture dropped on the page is kept', async ({ app }) => {
  await app.goto('/assets')
  // A real drop cannot be driven from outside the browser, so the events a drop is made of are sent to the page.
  const transfer = await app.evaluateHandle(
    ({ name, mimeType, bytes }) => {
      const data = new DataTransfer()
      data.items.add(new File([new Uint8Array(bytes)], name, { type: mimeType }))
      return data
    },
    { name: PNG.name, mimeType: PNG.mimeType, bytes: [...PNG.buffer] },
  )
  const page = app.getByRole('radiogroup', { name: 'Where files came from' })
  await page.dispatchEvent('dragenter', { dataTransfer: transfer })
  await page.dispatchEvent('dragover', { dataTransfer: transfer })
  await page.dispatchEvent('drop', { dataTransfer: transfer })
  await expect(app.getByRole('radio', { name: 'Uploaded 1' })).toBeVisible()
})

test('the list of uploads sits clear of the bar for the ticked files', async ({ app }) => {
  // The narrowest window the app lays out for: the bar and the list would meet here first.
  await app.setViewportSize({ width: 1120, height: 700 })
  await app.goto('/assets')
  const chooser = app.waitForEvent('filechooser')
  await app.getByRole('button', { name: 'Upload' }).first().click()
  await (await chooser).setFiles(PNG)
  await expect(app.getByRole('radio', { name: 'Uploaded 1' })).toBeVisible()
  await app.getByRole('checkbox', { name: `Select ${PNG.name}` }).click({ force: true })

  const bar = app.getByRole('toolbar', { name: 'Selected files' })
  const uploads = app.getByRole('region', { name: 'Uploads' })
  await expect(bar).toBeVisible()
  await expect(async () => {
    const barBox = (await bar.boundingBox())!
    const uploadsBox = (await uploads.boundingBox())!
    expect(uploadsBox.y + uploadsBox.height).toBeLessThanOrEqual(barBox.y)
  }).toPass()
  // Nothing covers the bar's last button.
  await bar.getByRole('button', { name: 'Clear selection' }).click()
  await expect(bar).toBeHidden()
})

test('a second tab sees what the first adds and deletes, and stores a deleted file again', async ({ app, context }) => {
  const upload = async (tab: typeof app) => {
    const chooser = tab.waitForEvent('filechooser')
    await tab.getByRole('button', { name: 'Upload' }).first().click()
    await (await chooser).setFiles(PNG)
  }
  await app.goto('/assets')
  const second = await context.newPage()
  await second.route('http://127.0.0.1:8917/**', (route) => route.abort())
  await second.goto('/assets')
  await expect(second.getByText('Pictures and videos you upload, generate or edit are kept here.')).toBeVisible()

  await upload(app)
  await expect(second.getByRole('radio', { name: 'Uploaded 1' })).toBeVisible()

  await app.getByRole('button', { name: `Open ${PNG.name}` }).click()
  await app.getByRole('button', { name: 'Delete' }).first().click()
  await app.getByRole('dialog', { name: 'Delete this file?' }).getByRole('button', { name: 'Delete' }).click()
  await expect(second.getByRole('radio', { name: 'Uploaded 0' })).toBeVisible()

  // The second tab no longer takes the file for one it has: it is stored again, and is there after a reload.
  await upload(second)
  await expect(second.getByRole('region', { name: 'Uploads' })).toContainText('Added')
  await second.reload()
  await expect(second.getByRole('radio', { name: 'Uploaded 1' })).toBeVisible()
  await second.close()
})
