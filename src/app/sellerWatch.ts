import { useCreate } from '../create'
import { useLive } from '../live'
import { readPublicSellers } from '../network/generationSellers'

/** How often the relay is asked again while it has no sellers yet. */
export const WATCH_EVERY_MS = 3_000

/** How long one count may take. Past it the read is taken as failed and the relay is asked again, so a read that never ends cannot stop the watch. */
export const COUNT_TIMEOUT_MS = 15_000

/** One part of the app that shows sellers. */
export interface SellerReader {
  /** `waiting`: not read yet, or being read. `empty`: read, and there was nothing or it failed. */
  status(): 'waiting' | 'empty' | 'filled'
  /** Read the list again. */
  refresh(): Promise<unknown>
}

export interface WatchDeps {
  /** How many sellers the relay lists. Rejects when it cannot be read. */
  count: () => Promise<number>
  readers: SellerReader[]
  /** True while the relay answers but has found nobody yet. */
  onSearching: (searching: boolean) => void
}

/**
 * A relay that has just started needs a minute to find sellers, and the pages
 * read its list once, when they open. This asks the relay again until it has
 * sellers, then has each part that came up empty read the list one more time.
 * Once, not until it fills: sellers may be listed without selling what that
 * part shows. Returns a function that stops it.
 */
export function watchSellers({ count, readers, onSearching }: WatchDeps): () => void {
  let left = readers
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  const look = async () => {
    left = left.filter((reader) => reader.status() !== 'filled')
    if (left.some((reader) => reader.status() === 'empty')) {
      let late: ReturnType<typeof setTimeout> | undefined
      const found = await Promise.race([count().catch(() => null), new Promise<null>((resolve) => (late = setTimeout(() => resolve(null), COUNT_TIMEOUT_MS)))])
      clearTimeout(late)
      if (stopped) return
      onSearching(found === 0)
      if (found) {
        const empty = left.filter((reader) => reader.status() === 'empty')
        left = left.filter((reader) => !empty.includes(reader))
        for (const reader of empty) void reader.refresh().catch(() => {})
      }
    }
    if (left.length > 0) timer = setTimeout(() => void look(), WATCH_EVERY_MS)
    else onSearching(false)
  }

  void look()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}

/** Starts the watch with the app's real stores. Called once from main.tsx. */
export function startSellerWatch(): () => void {
  return watchSellers({
    count: async () => (await readPublicSellers()).length,
    readers: [
      {
        status: () => {
          const { state, image, video } = useCreate.getState().catalog
          return image.length + video.length > 0 ? 'filled' : state === 'loading' ? 'waiting' : 'empty'
        },
        refresh: () => useCreate.getState().refresh(),
      },
      {
        status: () => {
          const { status, sellers } = useLive.getState().network
          if (status === 'idle' || status === 'checking') return 'waiting'
          return status === 'ready' && sellers > 0 ? 'filled' : 'empty'
        },
        refresh: () => useLive.getState().refreshNetwork(),
      },
    ],
    onSearching: (searching) => {
      if (useCreate.getState().searching !== searching) useCreate.setState({ searching })
    },
  })
}
