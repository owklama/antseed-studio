import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COUNT_TIMEOUT_MS, WATCH_EVERY_MS, watchSellers, type SellerReader } from './sellerWatch'

vi.mock('../create', () => ({ useCreate: {} }))
vi.mock('../live', () => ({ useLive: {} }))

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function setup(status: ReturnType<SellerReader['status']>, answers: (number | Error)[]) {
  const reader = { status: vi.fn(() => status), refresh: vi.fn(async () => {}) }
  const count = vi.fn(async () => {
    const answer = answers.length > 1 ? answers.shift()! : answers[0]
    if (answer instanceof Error) throw answer
    return answer
  })
  const onSearching = vi.fn()
  const stop = watchSellers({ count, readers: [reader], onSearching })
  return { reader, count, onSearching, stop, become: (next: typeof status) => (status = next) }
}
const ticks = (n: number) => vi.advanceTimersByTimeAsync(n * WATCH_EVERY_MS)

describe('waiting for the relay to find sellers', () => {
  it('asks again through a relay that is down, then empty, and reads the list once it fills', async () => {
    const t = setup('empty', [new Error('down'), 0, 0, 36])
    await ticks(0)
    expect(t.onSearching).toHaveBeenLastCalledWith(false)
    await ticks(1)
    expect(t.onSearching).toHaveBeenLastCalledWith(true)
    expect(t.reader.refresh).not.toHaveBeenCalled()
    await ticks(2)
    expect(t.reader.refresh).toHaveBeenCalledTimes(1)
    expect(t.onSearching).toHaveBeenLastCalledWith(false)
    await ticks(5)
    expect(t.count).toHaveBeenCalledTimes(4)
    expect(t.reader.refresh).toHaveBeenCalledTimes(1)
  })

  it('asks the relay nothing while a page has not read the list, or already has sellers', async () => {
    const t = setup('waiting', [36])
    await ticks(3)
    t.become('filled')
    await ticks(3)
    expect(t.count).not.toHaveBeenCalled()
    expect(t.reader.refresh).not.toHaveBeenCalled()
  })

  it('stops when told to', async () => {
    const t = setup('empty', [0])
    await ticks(1)
    t.stop()
    const asked = t.count.mock.calls.length
    await ticks(3)
    expect(t.count).toHaveBeenCalledTimes(asked)
  })

  it('asks again after a read that never ends, and still reads the list once the relay fills', async () => {
    const reader = { status: vi.fn((): ReturnType<SellerReader['status']> => 'empty'), refresh: vi.fn(async () => {}) }
    const count = vi.fn<() => Promise<number>>(() => new Promise(() => {}))
    const onSearching = vi.fn()
    const stop = watchSellers({ count, readers: [reader], onSearching })
    await vi.advanceTimersByTimeAsync(COUNT_TIMEOUT_MS - 1)
    expect(count).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1 + WATCH_EVERY_MS)
    expect(count).toHaveBeenCalledTimes(2)
    expect(onSearching).toHaveBeenLastCalledWith(false)
    count.mockResolvedValue(36)
    await vi.advanceTimersByTimeAsync(COUNT_TIMEOUT_MS + WATCH_EVERY_MS)
    expect(count).toHaveBeenCalledTimes(3)
    expect(reader.refresh).toHaveBeenCalledTimes(1)
    stop()
  })
})
