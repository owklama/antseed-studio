import { expect, test, WALLET } from './app'

test.use({ wallet: { ...WALLET, freeUsdc: '10000' } })

test('a deposit below the price sends nothing: the button asks for funds', async ({ app, seller }) => {
  await app.goto('/video')
  await app.getByRole('textbox').first().fill('An ant on moss')
  await expect(app.getByRole('button', { name: /^Generate/ })).toHaveCount(0)
  const fund = app.getByRole('button', { name: /Add funds/ }).last()
  await expect(fund).toBeVisible()
  await fund.click()
  await app.waitForTimeout(500)
  expect(seller.sent).toEqual([])
})
