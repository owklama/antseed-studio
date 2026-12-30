import { create } from 'zustand'

/**
 * Small requests one region makes of another without importing it: "open the
 * funding window", "open the wallet's connect window", "open settings". The
 * top bar owns these windows and listens here; any region may ask.
 */
interface UiState {
  /** True while the funding window is open. */
  fundingOpen: boolean
  /**
   * What the deposit is short by for the thing the user just tried, in USDC
   * base units, or null when funding was opened without a particular need.
   */
  fundingNeed: bigint | null
  /** Goes up by one each time a region asks for the wallet's connect window. */
  connectRequests: number
  /** True while the settings window is open. */
  settingsOpen: boolean
  openFunding: (need?: bigint | null) => void
  closeFunding: () => void
  /** Asks the top bar to open the wallet's connect window. */
  requestConnect: () => void
  openSettings: () => void
  closeSettings: () => void
}

export const useUi = create<UiState>()((set) => ({
  fundingOpen: false,
  fundingNeed: null,
  connectRequests: 0,
  settingsOpen: false,
  openFunding: (need = null) => set({ fundingOpen: true, fundingNeed: need }),
  closeFunding: () => set({ fundingOpen: false, fundingNeed: null }),
  requestConnect: () => set((s) => ({ connectRequests: s.connectRequests + 1 })),
  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
}))
