import { expect, test } from './app'
import type { Page } from '@playwright/test'

/** Reads or makes the buyer key the way the app does, and answers only its address. */
const buyerIn = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/network/buyerKey.ts'
    const keys = (await import(/* @vite-ignore */ path)) as { loadBuyerKey(store: Storage): Promise<string>; buyerAddress(key: string): string }
    return keys.buyerAddress(await keys.loadBuyerKey(localStorage))
  })

test('two tabs that open the buyer in the same moment share the one that is stored', async ({ app }) => {
  // A second tab of the same browser: the same storage, and no page of the app to reach the network from.
  const other = await app.context().newPage()
  await other.route('**/*', (route) => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()))
  await Promise.all([app.goto('/mcp'), other.goto('/mcp')])
  expect(await app.evaluate(() => localStorage.getItem('antseed-studio.buyer-key.sealed'))).toBeNull()

  const [first, second] = await Promise.all([buyerIn(app), buyerIn(other)])
  const kept = await app.evaluate(() => (JSON.parse(localStorage.getItem('antseed-studio.buyer-key.sealed')!) as { address: string }).address)
  expect(first).toBe(kept)
  expect(second).toBe(kept)
  await other.close()
})
