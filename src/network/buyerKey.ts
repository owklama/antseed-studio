/**
 * The page's buyer: a signing key made in this browser. It signs payment
 * authorizations and nothing else. It never holds USDC or ETH: deposits sit in
 * the Antseed deposits contract under its address, and only the wallet named as
 * its operator can take them out.
 *
 * How it is kept. The key is encrypted (AES-256-GCM) and only the encrypted
 * form is written to localStorage. The key that encrypts it is made by the
 * browser as non-extractable and kept in IndexedDB: script can ask the browser
 * to use it, and can never read it. So nothing that is written to storage is
 * the buyer key, and what is in localStorage is useless on its own.
 *
 * What that does and does not stop. It stops anything that reads storage
 * without running as this page: a copy of localStorage, a storage dump, a tool
 * or extension that collects stored values. It does not stop script running as
 * this page: such script can ask the browser to decrypt, exactly as this file
 * does, and the decrypted key is in this page's memory while the buyer is open
 * (the buyer signs with secp256k1, which the browser's own key store cannot
 * hold). Keeping script out is the content security policy's job (see
 * `contentSecurityPolicy.ts`).
 *
 * A key stored by an earlier version, in plain form, is encrypted the first
 * time it is read and its plain copy removed; its address does not change.
 */
import { Wallet } from 'ethers'

/** Where earlier versions kept the key in plain form. Read once, to move it; written only where the browser cannot protect it. */
export const BUYER_KEY_STORAGE = 'antseed-studio.buyer-key'
/** The encrypted key: a `SealedKey` as JSON. */
export const SEALED_KEY_STORAGE = 'antseed-studio.buyer-key.sealed'
/** An encrypted key this browser can no longer open, kept so its address is not forgotten: the funding wallet can still withdraw its deposit. */
export const UNREADABLE_KEY_STORAGE = 'antseed-studio.buyer-key.unreadable'

/** Buyer keys the user stepped away from, kept in the form they were stored in: a JSON list of `RetiredKey`. Nothing reads them back yet; they are kept so a buyer is never destroyed. */
export const RETIRED_KEYS_STORAGE = 'antseed-studio.buyer-key.retired'

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/**
 * Where the non-extractable encryption key lives. `read` answers null only
 * when there is certainly none; it throws when storage could not be read, so a
 * passing failure is never taken for a lost key.
 */
export interface KeyVault {
  read(): Promise<CryptoKey | null>
  /** Stores `candidate` unless a key is already there, and answers the one that is kept. */
  claim(candidate: CryptoKey): Promise<CryptoKey>
}

interface SealedKey {
  v: 1
  /** The buyer's address, readable without opening the key. */
  address: string
  iv: string
  data: string
}

const KEY_SHAPE = /^0x[0-9a-f]{64}$/i

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

const VAULT_DB = 'antseed-studio.vault'
const VAULT_STORE = 'keys'
const VAULT_ENTRY = 'buyer-key-wrap'

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

/** The vault in this browser's IndexedDB, or null where the browser has no IndexedDB or no Web Crypto (then the key cannot be protected). */
export function browserVault(factory: IDBFactory | undefined = globalThis.indexedDB): KeyVault | null {
  if (!factory || !globalThis.crypto?.subtle) return null
  const open = (): Promise<IDBDatabase> => {
    const request = factory.open(VAULT_DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(VAULT_STORE)
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('IndexedDB could not be opened'))
      request.onblocked = () => reject(new Error('IndexedDB is held by another tab'))
    })
  }
  return {
    async read() {
      const db = await open()
      try {
        const found = (await settled(db.transaction(VAULT_STORE, 'readonly').objectStore(VAULT_STORE).get(VAULT_ENTRY))) as CryptoKey | undefined
        return found ?? null
      } finally {
        db.close()
      }
    },
    async claim(candidate) {
      const db = await open()
      try {
        // One transaction reads and writes, so two tabs starting together end up with the same key.
        const keys = db.transaction(VAULT_STORE, 'readwrite').objectStore(VAULT_STORE)
        const found = (await settled(keys.get(VAULT_ENTRY))) as CryptoKey | undefined
        if (found) return found
        await settled(keys.put(candidate, VAULT_ENTRY))
        return candidate
      } finally {
        db.close()
      }
    },
  }
}

async function seal(privateKey: string, wrap: CryptoKey): Promise<SealedKey> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrap, new TextEncoder().encode(privateKey))
  return { v: 1, address: new Wallet(privateKey).address, iv: toBase64(iv), data: toBase64(new Uint8Array(data)) }
}

/** The key inside `sealed`, or null when this encryption key does not open it or what comes out is not that buyer's key. */
async function unseal(sealed: SealedKey, wrap: CryptoKey): Promise<string | null> {
  try {
    const plain = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(sealed.iv) }, wrap, fromBase64(sealed.data)))
    return KEY_SHAPE.test(plain) && new Wallet(plain).address === sealed.address ? plain : null
  } catch {
    return null
  }
}

function readSealed(store: KeyValueStore): SealedKey | null {
  try {
    const saved = JSON.parse(store.getItem(SEALED_KEY_STORAGE) ?? 'null') as Partial<SealedKey> | null
    return saved && saved.v === 1 && typeof saved.address === 'string' && typeof saved.iv === 'string' && typeof saved.data === 'string' ? (saved as SealedKey) : null
  } catch {
    return null
  }
}

/** Encrypts `privateKey`, checks the stored form opens to the same key, and only then removes any plain copy. */
async function keep(privateKey: string, store: KeyValueStore, vault: KeyVault): Promise<void> {
  const wrap = await vault.claim(await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']))
  store.setItem(SEALED_KEY_STORAGE, JSON.stringify(await seal(privateKey, wrap)))
  const stored = readSealed(store)
  const reread = await vault.read()
  if (!stored || !reread || (await unseal(stored, reread)) !== privateKey) {
    store.removeItem(SEALED_KEY_STORAGE)
    throw new Error('the encrypted key did not read back')
  }
  store.removeItem(BUYER_KEY_STORAGE)
}

/**
 * The buyer key: the stored one, or a new one stored before it is returned.
 * Throws, and changes nothing, when storage could not be read or written.
 *
 * `vault` null (a browser without IndexedDB or Web Crypto) keeps the key the
 * old way, in plain form, so the buyer still works there.
 *
 * One tab at a time (`locks`, the browser's Web Locks): a wallet extension
 * connects every open tab in the same moment, and two tabs that each found no
 * key would each make one, with only the last one stored. A deposit made
 * under the other would be under a key no reload brings back. The second tab
 * waits here and then finds the first one's key. A browser without Web Locks
 * goes ahead as before.
 */
export async function loadBuyerKey(store: KeyValueStore, vault: KeyVault | null = browserVault(), locks: KeyLocks | null = browserLocks()): Promise<string> {
  if (!locks) return readOrCreate(store, vault)
  return locks.request(KEY_LOCK, () => readOrCreate(store, vault))
}

/** The part of the browser's `navigator.locks` the key needs: run one holder of a name at a time, across tabs. */
export interface KeyLocks {
  request<T>(name: string, run: () => Promise<T>): Promise<T>
}

/** The name the tabs of this browser queue under while one of them reads or makes the buyer key. */
export const KEY_LOCK = 'antseed-studio.buyer-key'

function browserLocks(): KeyLocks | null {
  const locks = (globalThis.navigator as { locks?: KeyLocks } | undefined)?.locks
  return locks && typeof locks.request === 'function' ? { request: (name, run) => locks.request(name, run) } : null
}

async function readOrCreate(store: KeyValueStore, vault: KeyVault | null): Promise<string> {
  const plain = store.getItem(BUYER_KEY_STORAGE)
  const legacy = plain && KEY_SHAPE.test(plain) ? plain : null
  if (!vault) {
    if (legacy) return legacy
    const created = Wallet.createRandom().privateKey
    store.setItem(BUYER_KEY_STORAGE, created)
    return created
  }

  const sealed = readSealed(store)
  if (legacy) {
    // A plain key is the one the last visit used: an earlier version's, or one written while the vault was out of reach.
    if (sealed && sealed.address !== new Wallet(legacy).address) store.setItem(UNREADABLE_KEY_STORAGE, JSON.stringify(sealed))
    await keep(legacy, store, vault)
    return legacy
  }
  if (sealed) {
    const wrap = await vault.read()
    const opened = wrap ? await unseal(sealed, wrap) : null
    if (opened) return opened
    // The encryption key is gone (site data was partly cleared) or is not the one that sealed this. Nothing can open it again.
    store.setItem(UNREADABLE_KEY_STORAGE, JSON.stringify(sealed))
    store.removeItem(SEALED_KEY_STORAGE)
  }
  const created = Wallet.createRandom().privateKey
  await keep(created, store, vault)
  return created
}

type RetiredKey = { address: string; sealed: SealedKey } | { address: string; plain: string }

/**
 * Sets the stored buyer key aside, so the next `loadBuyerKey` makes a new
 * buyer. For a buyer whose right to withdraw belongs to a wallet the user no
 * longer wants: a new buyer has no such wallet yet, and the connected one can
 * take that place. The old key is moved, never erased, and stays openable by
 * the same encryption key. Answers the address set aside, or null when there
 * was no key.
 */
export function retireBuyerKey(store: KeyValueStore): string | null {
  const plain = store.getItem(BUYER_KEY_STORAGE)
  const sealed = readSealed(store)
  // As in `loadBuyerKey`: a plain key, when there is one, is the buyer in use.
  const current: RetiredKey | null = plain && KEY_SHAPE.test(plain) ? { address: new Wallet(plain).address, plain } : sealed ? { address: sealed.address, sealed } : null
  if (!current) return null
  let retired: RetiredKey[] = []
  try {
    const saved = JSON.parse(store.getItem(RETIRED_KEYS_STORAGE) ?? '[]') as unknown
    if (Array.isArray(saved)) retired = saved as RetiredKey[]
  } catch {
    // An unreadable list is started again; it only ever held keys already set aside.
  }
  store.setItem(RETIRED_KEYS_STORAGE, JSON.stringify([...retired, current]))
  store.removeItem(BUYER_KEY_STORAGE)
  store.removeItem(SEALED_KEY_STORAGE)
  return current.address
}

/** The address of a buyer key this browser can no longer open, or null. Its deposit can be withdrawn by the wallet that funded it. */
export function unreadableBuyerAddress(store: KeyValueStore): string | null {
  try {
    const saved = JSON.parse(store.getItem(UNREADABLE_KEY_STORAGE) ?? 'null') as { address?: unknown } | null
    return typeof saved?.address === 'string' ? saved.address : null
  } catch {
    return null
  }
}

/** The buyer's address: the only part of the key that is ever shown. */
export function buyerAddress(privateKey: string): string {
  return new Wallet(privateKey).address
}
