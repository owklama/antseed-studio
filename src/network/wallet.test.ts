import { describe, expect, it } from 'vitest'
import { mined } from './wallet.ts'

/** What ethers rejects `wait()` with when the wallet sent the transaction again under a new hash. */
function replaced(change: { cancelled: boolean; status: number }) {
  return Object.assign(new Error('transaction was replaced'), { code: 'TRANSACTION_REPLACED', reason: change.cancelled ? 'cancelled' : 'repriced', cancelled: change.cancelled, hash: '0xold', replacement: { hash: '0xnew' }, receipt: { status: change.status } })
}

describe('waiting for a sent transaction', () => {
  it('returns the hash of one that went through, and refuses one that did not', async () => {
    expect(await mined({ hash: '0xa', wait: async () => ({ status: 1 }) })).toEqual({ hash: '0xa' })
    await expect(mined({ hash: '0xa', wait: async () => ({ status: 0 }) })).rejects.toThrow('The transaction did not go through (0xa)')
    await expect(mined({ hash: '0xa', wait: async () => null })).rejects.toThrow('did not go through')
  })

  it('counts a sped-up transaction that went through as sent, under its new hash', async () => {
    expect(await mined({ hash: '0xold', wait: () => Promise.reject(replaced({ cancelled: false, status: 1 })) })).toEqual({ hash: '0xnew' })
  })

  it('says a cancelled or failed replacement was not sent, without inviting a blind second try', async () => {
    await expect(mined({ hash: '0xold', wait: () => Promise.reject(replaced({ cancelled: true, status: 1 })) })).rejects.toThrow('cancelled or replaced in the wallet')
    await expect(mined({ hash: '0xold', wait: () => Promise.reject(replaced({ cancelled: false, status: 0 })) })).rejects.toThrow('cancelled or replaced in the wallet')
  })

  it('passes any other failure on as it is', async () => {
    await expect(mined({ hash: '0xa', wait: () => Promise.reject(new Error('network down')) })).rejects.toThrow('network down')
  })
})
