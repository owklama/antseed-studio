import { useEffect } from 'react'
import { usePage } from './app/page'
import { Assets, Home, Image, Mcp, Room, Video } from './app/pages'
import { restoreStudioClip } from './app/rememberLive'
import { TopBar } from './components/chrome/TopBar'
import { useShortcuts } from './components/chrome/useShortcuts'

/**
 * The studio: the top bar, and under it one page at a time. Home is the page
 * shown when the address names no other.
 */
export default function App() {
  const page = usePage((s) => s.page)
  return (
    <div className="grid h-full min-w-[70rem] grid-rows-[3.25rem_minmax(0,1fr)] bg-bench">
      <TopBar />
      {page === 'home' ? (
        <Home.Page />
      ) : page === 'image' ? (
        <Image.Page />
      ) : page === 'video' ? (
        <Video.Page />
      ) : page === 'assets' ? (
        <Assets.Page />
      ) : page === 'mcp' ? (
        <Mcp.Page />
      ) : (
        <EditingRoom />
      )}
    </div>
  )
}

/**
 * The editing room: tools on the left, the picture in the middle, the
 * timeline along the bottom. Each region reads and writes the shared store
 * in `studio/store.ts`; they do not talk to each other directly.
 *
 * Its keyboard shortcuts are listened for here, so they are live only while
 * the room is the page on screen.
 */
function EditingRoom() {
  useShortcuts()
  // The video that was open before a reload, opened again once.
  useEffect(restoreStudioClip, [])
  return <Room.Page />
}
