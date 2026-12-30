import { expect, pictureAnswer, test, WALLET } from './app'

test.use({ wallet: WALLET })

/** Deleting a result asks first, on its tile and in its large preview: the file is kept nowhere else. */
test('a result is deleted only after the question is answered with Delete', async ({ app, seller }) => {
  seller.answers.push(pictureAnswer())
  await app.goto('/image')
  await app.getByRole('textbox').first().fill('An ant')
  await app.getByRole('button', { name: /^Generate/i }).click()
  const tile = app.getByRole('button', { name: 'Open picture: An ant' })
  await expect(tile).toBeVisible()
  const question = app.getByRole('dialog', { name: 'Delete this file?' })

  // From the tile: Cancel keeps it, and so does Escape.
  await app.getByRole('button', { name: 'Delete from this browser' }).click({ force: true })
  await expect(question).toBeVisible()
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(question).toBeHidden()
  await app.getByRole('button', { name: 'Delete from this browser' }).click({ force: true })
  await app.keyboard.press('Escape')
  await expect(question).toBeHidden()
  await expect(tile).toBeVisible()

  // From the large preview: the question opens over it, and Delete removes the file and closes both.
  await tile.click()
  const preview = app.getByRole('dialog', { name: 'Picture: An ant' })
  await preview.getByRole('button', { name: 'Delete' }).click()
  await expect(question).toBeVisible()
  await expect(tile).toBeVisible()
  await question.getByRole('button', { name: 'Delete' }).click()
  await expect(question).toBeHidden()
  await expect(preview).toBeHidden()
  await expect(tile).toHaveCount(0)
})

test('a paid result that could not be saved is discarded only after the question', async ({ app, seller }) => {
  seller.answers.push(pictureAnswer())
  await app.goto('/image')
  await expect(app.getByRole('button', { name: /^Generate/i })).toContainText('USDC')
  // The browser's storage refuses every write from here on, as a full disk does.
  await app.evaluate(() => {
    const refuse = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    }
    IDBObjectStore.prototype.put = refuse
    IDBObjectStore.prototype.add = refuse
  })
  await app.getByRole('textbox').first().fill('An unsaved ant')
  await app.getByRole('button', { name: /^Generate/i }).click()
  const wall = app.getByRole('region', { name: 'Images' })
  await expect(wall.getByText('Not saved')).toBeVisible()
  const question = app.getByRole('dialog', { name: 'Delete this file?' })

  await wall.getByRole('button', { name: 'Discard' }).click()
  await expect(question).toBeVisible()
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(question).toBeHidden()
  await expect(wall.getByText('Not saved')).toBeVisible()
  // The focus is back on the button the question came from.
  await expect(wall.getByRole('button', { name: 'Discard' })).toBeFocused()

  await wall.getByRole('button', { name: 'Discard' }).click()
  await question.getByRole('button', { name: 'Delete' }).click()
  await expect(wall.getByText('Not saved')).toHaveCount(0)
})

test('the arrow keys keep stepping through results after the first or the last is reached', async ({ app, seller }) => {
  seller.answers.push(pictureAnswer(), pictureAnswer())
  await app.goto('/image')
  for (const prompt of ['First ant', 'Second ant']) {
    await app.getByRole('textbox').first().fill(prompt)
    await app.getByRole('button', { name: /^Generate/i }).click()
    await expect(app.getByRole('button', { name: `Open picture: ${prompt}` })).toBeVisible()
  }
  // The newest is listed first.
  await app.getByRole('button', { name: 'Open picture: Second ant' }).click()
  await expect(app.getByRole('dialog', { name: 'Picture: Second ant' })).toBeVisible()
  await app.keyboard.press('ArrowRight')
  await expect(app.getByRole('dialog', { name: 'Picture: First ant' })).toBeVisible()
  await app.keyboard.press('ArrowLeft')
  await expect(app.getByRole('dialog', { name: 'Picture: Second ant' })).toBeVisible()
  await app.keyboard.press('ArrowRight')
  await expect(app.getByRole('dialog', { name: 'Picture: First ant' })).toBeVisible()
})
