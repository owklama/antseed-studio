import { expect, test } from './app'

/**
 * How menus and pickers are put away without a choice: a press elsewhere, or
 * Escape. One hook (`src/ui/useDismiss.ts`) does it for all of them.
 */

test('a setting menu closes on a press elsewhere, and on Escape with focus back on its chip', async ({ app }) => {
  await app.goto('/image')
  const chip = app.getByRole('button', { name: /^Shape/ })
  const menu = app.getByRole('menu')

  await chip.click()
  await expect(menu).toBeVisible()
  // The top-left corner of the page: clear of the menu and of every control.
  await app.mouse.click(4, 4)
  await expect(menu).toBeHidden()

  await chip.click()
  await expect(menu).toBeVisible()
  await app.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(chip).toBeFocused()
})

test('the model card closes on a press elsewhere and on Escape', async ({ app }) => {
  await app.goto('/video')
  const model = app.getByRole('button', { name: /Model/ }).first()
  const card = app.getByRole('dialog', { name: 'Model' })

  await model.click()
  await expect(card).toBeVisible()
  await app.getByRole('textbox').first().click()
  await expect(card).toBeHidden()

  await model.click()
  await expect(card).toBeVisible()
  await app.keyboard.press('Escape')
  await expect(card).toBeHidden()
  await expect(model).toBeFocused()
})

test('Escape closes the Studio’s file picker', async ({ app }) => {
  await app.goto('/studio')
  await app.getByText('Try the sample video').click()
  await app.getByRole('button', { name: /Open a video to edit/ }).click()
  const picker = app.getByRole('dialog', { name: 'Open a video to edit' })
  await expect(picker).toBeVisible()
  await app.keyboard.press('Escape')
  await expect(picker).toBeHidden()
  // The sample and its edits are still there: the key went no further than the picker.
  await expect(app.getByRole('button', { name: '7 edits' })).toBeVisible()
})
