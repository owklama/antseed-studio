import { lazyPage } from './lazyPage'

// Each page's code is fetched when the page is first shown, so the first download holds one page and not six.
export const Home = lazyPage(async () => (await import('../components/home')).HomePage)
export const Image = lazyPage(async () => (await import('../components/create/CreatePage')).ImagePage)
export const Video = lazyPage(async () => (await import('../components/create/CreatePage')).VideoPage)
export const Assets = lazyPage(async () => (await import('../components/assets')).AssetsPage)
export const Mcp = lazyPage(async () => (await import('../components/mcp')).McpPage)
export const Room = lazyPage(async () => (await import('../components/room/Room')).Room)

/** Fetches every page's code. The tests call it before rendering the app in one pass. */
export const preloadPages = () => Promise.all([Home, Image, Video, Assets, Mcp, Room].map((page) => page.preload()))
