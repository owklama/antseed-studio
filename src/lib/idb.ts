/** IndexedDB speaks in events; these two turn a request and a transaction into promises. */

/** The result of one request, or the reason the browser refused it. */
export function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('The browser storage refused the request'))
  })
}

/** Resolves once a transaction is committed: only then is what it wrote safely stored. */
export function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('The browser storage stopped the write'))
    transaction.onerror = () => reject(transaction.error ?? new Error('The browser storage refused the write'))
  })
}
