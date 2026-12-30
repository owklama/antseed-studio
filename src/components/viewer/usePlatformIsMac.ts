import { useSyncExternalStore } from 'react'
import { isApplePlatform } from '../chrome/shortcuts'

// The platform does not change while the page is open.
const never = () => () => {}

function onApplePlatform(): boolean {
  const browser = navigator as Navigator & { userAgentData?: { platform?: string } }
  // `userAgentData` is the newer name for it and not in every browser.
  return isApplePlatform(browser.userAgentData?.platform || browser.platform)
}

/** Whether the keys to print are a Mac's (Cmd) or not (Ctrl). The server prints the non-Mac set. */
export function usePlatformIsMac(): boolean {
  return useSyncExternalStore(never, onApplePlatform, () => false)
}
