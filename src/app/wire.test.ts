import { describe, expect, it, vi } from 'vitest'
import type { LiveState } from '../live'
import { buyerFacts, factsChanged, wireCreatePages } from './wire'

vi.mock('../create', () => ({ attachLive: vi.fn(), detachLive: vi.fn() }))
vi.mock('../live', () => ({ liveClient: vi.fn(), useLive: { getState: vi.fn(), subscribe: vi.fn() } }))

type Facts = Pick<LiveState, 'mode' | 'client' | 'buyer' | 'network'>

function live(over: { mode?: 'demo' | 'live'; client?: LiveState['client']; free?: bigint | null; status?: LiveState['network']['status'] } = {}): Facts {
  return {
    mode: over.mode ?? 'live',
    client: over.client ?? 'open',
    buyer: { free: over.free === undefined ? 840_750n : over.free } as LiveState['buyer'],
    network: { status: over.status ?? 'ready' } as LiveState['network'],
  }
}

function setup(first: Facts) {
  let state = first
  let listener: ((state: LiveState) => void) | null = null
  const reread = vi.fn()
  const client = { sellers: vi.fn(async () => []), connect: vi.fn(), close: vi.fn() }
  const deps = {
    attach: vi.fn(async () => {}),
    detach: vi.fn(async () => {}),
    client: vi.fn(() => client as never),
    live: {
      getState: () => ({ ...state, reread }) as unknown as LiveState,
      subscribe: (fn: (state: LiveState, previous: LiveState) => void) => {
        listener = fn as (state: LiveState) => void
        return () => {
          listener = null
        }
      },
    },
    store: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  }
  const stop = wireCreatePages(deps)
  const change = (next: Facts) => {
    state = next
    listener?.(next as LiveState)
  }
  return { deps, client, change, stop, reread }
}

describe('what the create pages are told about the buyer', () => {
  it('has a buyer only while the studio is live with its client open', () => {
    expect(buyerFacts(live())).toEqual({ attached: true, free: 840_750n, reachable: true })
    expect(buyerFacts(live({ mode: 'demo' }))).toEqual({ attached: false, free: null, reachable: true })
    expect(buyerFacts(live({ client: 'opening' })).attached).toBe(false)
    expect(buyerFacts(live({ status: 'error' })).reachable).toBe(false)
  })

  it('notices a buyer coming or going and a change in what is free', () => {
    const a = buyerFacts(live())
    expect(factsChanged(a, buyerFacts(live()))).toBe(false)
    expect(factsChanged(a, buyerFacts(live({ free: 1n })))).toBe(true)
    expect(factsChanged(a, buyerFacts(live({ mode: 'demo' })))).toBe(true)
  })
})

describe('wiring the create pages to the buyer', () => {
  it('attaches nothing while there is no buyer, and does not detach what was never attached', () => {
    const { deps, change } = setup(live({ mode: 'demo' }))
    change(live({ mode: 'demo', status: 'error' }))
    expect(deps.attach).not.toHaveBeenCalled()
    expect(deps.detach).not.toHaveBeenCalled()
  })

  it('attaches when the buyer opens, again when the free deposit changes, and detaches when it goes', () => {
    const { deps, change } = setup(live({ mode: 'demo' }))
    change(live())
    expect(deps.attach).toHaveBeenCalledTimes(1)
    change(live())
    expect(deps.attach).toHaveBeenCalledTimes(1)
    change(live({ free: 681_500n }))
    expect(deps.attach).toHaveBeenCalledTimes(2)
    change(live({ mode: 'demo' }))
    expect(deps.detach).toHaveBeenCalledTimes(1)
  })

  it('hands over the current buyer each time and the deposit as it stands when asked', async () => {
    const { deps, client, change, reread } = setup(live())
    const given = deps.attach.mock.calls[0]![0 as never] as unknown as {
      sellers(): Promise<unknown>
      account(): { networkReachable: boolean; freeDepositUsdc: bigint | null }
    }
    await given.sellers()
    expect(client.sellers).toHaveBeenCalledTimes(1)
    expect(given.account()).toEqual({ networkReachable: true, freeDepositUsdc: 840_750n })
    change(live({ free: 5n }))
    expect(given.account().freeDepositUsdc).toBe(5n)
    // Each ask also has the deposit read from Base again: the pages ask after everything they pay for.
    expect(reread).toHaveBeenCalledTimes(2)
  })

  it('says the browser path is not in use while the Antseed app pays', () => {
    const { deps, change } = setup(live())
    const given = deps.attach.mock.calls[0]![0 as never] as unknown as { browserPath(): boolean }
    expect(given.browserPath()).toBe(true)
    change({ ...live(), payFrom: 'app' } as never)
    expect(given.browserPath()).toBe(false)
    change({ ...live(), payFrom: 'studio' } as never)
    expect(given.browserPath()).toBe(true)
  })

  it('refuses plainly when the buyer has gone by the time it is used', () => {
    const { deps } = setup(live())
    deps.client.mockReturnValue(null as never)
    const given = deps.attach.mock.calls[0]![0 as never] as unknown as { sellers(): Promise<unknown> }
    expect(() => given.sellers()).toThrow('The wallet is not connected to the network right now.')
  })

  it('stops listening when asked', () => {
    const { deps, change, stop } = setup(live({ mode: 'demo' }))
    stop()
    change(live())
    expect(deps.attach).not.toHaveBeenCalled()
  })
})
