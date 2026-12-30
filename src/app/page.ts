import { create } from 'zustand'

/** The studio's workspaces. Each one is a full page under the top bar. */
export type Page = 'home' | 'edit' | 'image' | 'video' | 'assets' | 'mcp'

export const PAGES: readonly Page[] = ['home', 'edit', 'image', 'video', 'assets', 'mcp']

/** The word each page has in the address. The editing room is "Studio" on the top bar, so that is its address too. */
const ADDRESS: Record<Page, string> = { home: '', edit: 'studio', image: 'image', video: 'video', assets: 'assets', mcp: 'mcp' }

function pageNamed(name: string): Page | null {
  const word = name.toLowerCase()
  const found = PAGES.find((page) => ADDRESS[page] === word || page === word)
  return found ?? null
}

/** The page a path names: `/image` is the image page; `/`, or a path that names none, is home. */
export function pageFromPath(path: string): Page {
  return pageNamed(path.replace(/^\/+/, '').split(/[/?#]/)[0] ?? '') ?? 'home'
}

/** The address of a page: `/` for home, `/image`, `/studio`. */
export function pathForPage(page: Page): string {
  return `/${ADDRESS[page]}`
}

/** The page an address of the old kind names (`#/image`), or null when the hash names none. Kept so saved links still land. */
export function pageFromOldHash(hash: string): Page | null {
  if (!/^#\/?[a-z]/i.test(hash)) return null
  return pageNamed(hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '')
}

interface PageState {
  page: Page
  /**
   * A model family chosen in the top bar's menu, for the page to start with.
   * The page takes it once with `takeRequestedModel`.
   */
  requestedModel: string | null
  /** True when the page was reached with the browser's Back or Forward button: the page may put itself back as it was left. */
  byHistory: boolean
  /** Shows a page, and keeps the address in step so a reload and the back button land on it. */
  goTo: (page: Page, model?: string) => void
  takeRequestedModel: () => string | null
}

const inBrowser = typeof window !== 'undefined'

/** The page the address names now. An old `#/page` address is rewritten in place to the new kind. */
function pageOfAddress(): Page {
  const old = pageFromOldHash(window.location.hash)
  if (old === null) return pageFromPath(window.location.pathname)
  window.history.replaceState(null, '', pathForPage(old) + window.location.search)
  return old
}

export const usePage = create<PageState>()((set, get) => ({
  page: inBrowser ? pageOfAddress() : 'home',
  requestedModel: null,
  byHistory: false,
  goTo: (page, model) => {
    set({ page, requestedModel: model ?? null, byHistory: false })
    if (!inBrowser) return
    const path = pathForPage(page)
    if (window.location.pathname !== path) window.history.pushState(null, '', path)
  },
  takeRequestedModel: () => {
    const model = get().requestedModel
    if (model !== null) set({ requestedModel: null })
    return model
  },
}))

if (inBrowser) {
  // The back and forward buttons, and an old `#/page` address typed into a page that is already open.
  const follow = () => {
    const page = pageOfAddress()
    if (page !== usePage.getState().page) usePage.setState({ page, requestedModel: null, byHistory: true })
  }
  window.addEventListener('popstate', follow)
  window.addEventListener('hashchange', follow)
}
