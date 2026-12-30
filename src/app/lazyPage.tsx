import { useEffect, useState, type ComponentType } from 'react'

/**
 * A page whose code is fetched the first time it is shown, so the first
 * download holds only the page the address names. Once fetched it renders
 * at once, with nothing in between, on every later visit.
 *
 * Not `React.lazy`: the tests render the app to markup in one pass, which
 * `lazy` cannot do. They call `preload` first and then get the page itself.
 */
export interface LazyPage {
  Page: ComponentType
  /** Fetches the page's code. Safe to call more than once. */
  preload(): Promise<void>
}

export function lazyPage(load: () => Promise<ComponentType>): LazyPage {
  let loaded: ComponentType | null = null
  let loading: Promise<void> | null = null
  const preload = () =>
    (loading ??= load().then(
      (page) => void (loaded = page),
      (cause) => {
        // A failed fetch (the connection dropped) is tried again on the next visit.
        loading = null
        throw cause
      },
    ))

  function Page() {
    const [, setReady] = useState(loaded !== null)
    const [failed, setFailed] = useState(false)
    useEffect(() => {
      if (loaded !== null) return
      let current = true
      preload().then(
        () => current && setReady(true),
        () => current && setFailed(true),
      )
      return () => {
        current = false
      }
    }, [])
    if (loaded !== null) {
      const Loaded = loaded
      return <Loaded />
    }
    // The page's own row of the app grid, empty for the moment the code takes to arrive.
    return failed ? (
      <div role="alert" className="grid place-items-center text-sm text-white/60">
        This page could not be loaded. Check the connection and reload.
      </div>
    ) : (
      <div aria-busy="true" />
    )
  }

  return { Page, preload }
}
