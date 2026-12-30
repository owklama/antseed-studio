import { IDBFactory } from 'fake-indexeddb'
import { Wallet } from 'ethers'
import { describe, expect, it } from 'vitest'
import { BUYER_KEY_STORAGE, SEALED_KEY_STORAGE, RETIRED_KEYS_STORAGE, UNREADABLE_KEY_STORAGE, browserVault, buyerAddress, loadBuyerKey, retireBuyerKey, unreadableBuyerAddress, KEY_LOCK, type KeyLocks, type KeyValueStore, type KeyVault } from './buyerKey.ts'

function memoryStore(): KeyValueStore & { all(): Record<string, string> } {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    all: () => Object.fromEntries(items),
  }
}

const vaultOn = (disk: IDBFactory): KeyVault => browserVault(disk)!

describe('the buyer key in storage', () => {
  it('makes a key on the first visit and writes nothing that is the key', async () => {
    const store = memoryStore()
    const key = await loadBuyerKey(store, vaultOn(new IDBFactory()))
    expect(key).toMatch(/^0x[0-9a-f]{64}$/)
    expect(store.getItem(BUYER_KEY_STORAGE)).toBeNull()
    const written = JSON.stringify(store.all())
    expect(written).not.toContain(key)
    expect(written).not.toContain(key.slice(2))
    expect(JSON.parse(store.getItem(SEALED_KEY_STORAGE)!).address).toBe(buyerAddress(key))
  })

  it('gives the same key back on the next visit', async () => {
    const store = memoryStore()
    const disk = new IDBFactory()
    const first = await loadBuyerKey(store, vaultOn(disk))
    expect(await loadBuyerKey(store, vaultOn(disk))).toBe(first)
    expect(await loadBuyerKey(store, vaultOn(disk))).toBe(first)
  })

  it('keeps the key an earlier version stored in plain form, and removes the plain copy', async () => {
    const store = memoryStore()
    const disk = new IDBFactory()
    const old = Wallet.createRandom().privateKey
    store.setItem(BUYER_KEY_STORAGE, old)
    expect(await loadBuyerKey(store, vaultOn(disk))).toBe(old)
    expect(store.getItem(BUYER_KEY_STORAGE)).toBeNull()
    expect(JSON.stringify(store.all())).not.toContain(old)
    // The address the deposit sits under is the same on every later visit.
    expect(buyerAddress(await loadBuyerKey(store, vaultOn(disk)))).toBe(buyerAddress(old))
  })

  it('leaves the plain key in place when the encrypted form cannot be stored', async () => {
    const store = memoryStore()
    const old = Wallet.createRandom().privateKey
    store.setItem(BUYER_KEY_STORAGE, old)
    const broken: KeyVault = {
      read: () => Promise.reject(new Error('disk is full')),
      claim: () => Promise.reject(new Error('disk is full')),
    }
    await expect(loadBuyerKey(store, broken)).rejects.toThrow('disk is full')
    expect(store.getItem(BUYER_KEY_STORAGE)).toBe(old)
  })

  it('never replaces an encrypted key because the vault could not be read this once', async () => {
    const store = memoryStore()
    const disk = new IDBFactory()
    const key = await loadBuyerKey(store, vaultOn(disk))
    const sealed = store.getItem(SEALED_KEY_STORAGE)
    const failing: KeyVault = { read: () => Promise.reject(new Error('IndexedDB is held by another tab')), claim: (candidate) => Promise.resolve(candidate) }
    await expect(loadBuyerKey(store, failing)).rejects.toThrow('held by another tab')
    expect(store.getItem(SEALED_KEY_STORAGE)).toBe(sealed)
    expect(await loadBuyerKey(store, vaultOn(disk))).toBe(key)
  })

  it('sets a key aside without erasing it, and the next visit gets a new buyer', async () => {
    const store = memoryStore()
    const disk = new IDBFactory()
    const first = await loadBuyerKey(store, vaultOn(disk))
    const sealed = JSON.parse(store.getItem(SEALED_KEY_STORAGE)!)
    expect(retireBuyerKey(store)).toBe(buyerAddress(first))
    expect(store.getItem(SEALED_KEY_STORAGE)).toBeNull()
    expect(JSON.parse(store.getItem(RETIRED_KEYS_STORAGE)!)).toEqual([{ address: buyerAddress(first), sealed }])
    const second = await loadBuyerKey(store, vaultOn(disk))
    expect(second).not.toBe(first)
    expect(await loadBuyerKey(store, vaultOn(disk))).toBe(second)
    // A second one joins the first in the list.
    retireBuyerKey(store)
    expect(JSON.parse(store.getItem(RETIRED_KEYS_STORAGE)!).map((kept: { address: string }) => kept.address)).toEqual([buyerAddress(first), buyerAddress(second)])
    expect(JSON.stringify(store.all())).not.toContain(first.slice(2))
    expect(retireBuyerKey(memoryStore())).toBeNull()
  })

  it('starts a new key when the encryption key is gone, and remembers the lost address', async () => {
    const store = memoryStore()
    const lost = await loadBuyerKey(store, vaultOn(new IDBFactory()))
    const disk = new IDBFactory()
    const next = await loadBuyerKey(store, vaultOn(disk))
    expect(next).not.toBe(lost)
    expect(unreadableBuyerAddress(store)).toBe(buyerAddress(lost))
    expect(JSON.parse(store.getItem(UNREADABLE_KEY_STORAGE)!).address).toBe(buyerAddress(lost))
    expect(await loadBuyerKey(store, vaultOn(disk))).toBe(next)
  })

  it('does not open an encrypted key that was tampered with', async () => {
    const store = memoryStore()
    const disk = new IDBFactory()
    const key = await loadBuyerKey(store, vaultOn(disk))
    const sealed = JSON.parse(store.getItem(SEALED_KEY_STORAGE)!)
    store.setItem(SEALED_KEY_STORAGE, JSON.stringify({ ...sealed, address: Wallet.createRandom().address }))
    expect(await loadBuyerKey(store, vaultOn(disk))).not.toBe(key)
  })

  it('stores an encryption key that cannot be exported', async () => {
    const disk = new IDBFactory()
    await loadBuyerKey(memoryStore(), vaultOn(disk))
    const wrap = (await vaultOn(disk).read())!
    expect(wrap.extractable).toBe(false)
    await expect(crypto.subtle.exportKey('raw', wrap)).rejects.toThrow()
  })

  it('gives two tabs that start together the same encryption key', async () => {
    const disk = new IDBFactory()
    const make = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    const [a, b] = await Promise.all([vaultOn(disk).claim(await make()), vaultOn(disk).claim(await make())])
    const iv = new Uint8Array(12)
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, a, new Uint8Array([1, 2, 3]))
    expect(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, b, sealed))).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('works the old way where the browser has nowhere to keep an encryption key', async () => {
    const store = memoryStore()
    const key = await loadBuyerKey(store, null)
    expect(store.getItem(BUYER_KEY_STORAGE)).toBe(key)
    expect(await loadBuyerKey(store, null)).toBe(key)
    // Once a vault is there again, that key is the one that is kept.
    const disk = new IDBFactory()
    expect(await loadBuyerKey(store, vaultOn(disk))).toBe(key)
    expect(store.getItem(BUYER_KEY_STORAGE)).toBeNull()
  })
})

describe('two tabs that connect in the same moment', () => {
  /** Web Locks as a browser gives them: one holder of a name at a time. */
  function tabLocks(): KeyLocks & { names: string[] } {
    let last: Promise<unknown> = Promise.resolve()
    const names: string[] = []
    return {
      names,
      request(name, run) {
        names.push(name)
        const next = last.then(run, run)
        last = next.catch(() => {})
        return next
      },
    }
  }

  it('end up with the one buyer that is stored', async () => {
    const store = memoryStore()
    const disk = new IDBFactory()
    const locks = tabLocks()
    const [first, second] = await Promise.all([loadBuyerKey(store, browserVault(disk)!, locks), loadBuyerKey(store, browserVault(disk)!, locks)])
    const kept = (JSON.parse(store.getItem(SEALED_KEY_STORAGE)!) as { address: string }).address
    expect(buyerAddress(first)).toBe(kept)
    expect(buyerAddress(second)).toBe(kept)
    expect(locks.names).toEqual([KEY_LOCK, KEY_LOCK])
  })

  it('lets the next tab in when one fails', async () => {
    const store = memoryStore()
    const locks = tabLocks()
    const broken = { read: () => Promise.reject(new Error('held')), claim: () => Promise.reject(new Error('held')) }
    const [failed, made] = await Promise.allSettled([loadBuyerKey(store, broken, locks), loadBuyerKey(store, browserVault(new IDBFactory())!, locks)])
    expect(failed.status).toBe('rejected')
    expect(made.status).toBe('fulfilled')
  })
})

