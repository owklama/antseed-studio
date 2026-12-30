import { expect, test, WALLET } from './app'
import type { Page } from '@playwright/test'

test.use({ wallet: WALLET })

/** A throwaway key that has never held money, and its address. */
const OLD_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'
const OLD_ADDRESS = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'

const stored = (app: Page) =>
  app.evaluate(() => ({
    plain: localStorage.getItem('antseed-studio.buyer-key'),
    sealed: localStorage.getItem('antseed-studio.buyer-key.sealed'),
    everything: JSON.stringify({ ...localStorage }),
  }))

test('a key stored in plain form by an earlier version is encrypted, and stays the same buyer', async ({ app }) => {
  await app.addInitScript((key) => {
    if (!localStorage.getItem('antseed-studio.buyer-key.sealed')) localStorage.setItem('antseed-studio.buyer-key', key)
  }, OLD_KEY)
  await app.goto('/image')
  // The deposit is only read once the buyer key is open.
  await expect(app.getByText('$5.00')).toBeVisible()

  const first = await stored(app)
  expect(first.plain).toBeNull()
  expect(JSON.parse(first.sealed!).address).toBe(OLD_ADDRESS)
  expect(first.everything).not.toContain(OLD_KEY.slice(2))

  await app.reload()
  await expect(app.getByText('$5.00')).toBeVisible()
  const second = await stored(app)
  expect(second.sealed).toBe(first.sealed)
  expect(second.plain).toBeNull()
})

test('the key that encrypts the buyer key cannot be read out by script in the page', async ({ app }) => {
  await app.goto('/image')
  await expect(app.getByText('$5.00')).toBeVisible()
  const outcome = await app.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('antseed-studio.vault')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const key = await new Promise<CryptoKey>((resolve) => {
      const request = db.transaction('keys').objectStore('keys').get('buyer-key-wrap')
      request.onsuccess = () => resolve(request.result as CryptoKey)
    })
    try {
      await crypto.subtle.exportKey('raw', key)
      return 'exported'
    } catch {
      return key.extractable ? 'extractable' : 'refused'
    }
  })
  expect(outcome).toBe('refused')
  expect((await stored(app)).plain).toBeNull()
})
