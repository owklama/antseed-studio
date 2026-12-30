import { describe, expect, it } from 'vitest'
import { useUi } from './ui'

describe('requests between regions', () => {
  it('opens funding with what is missing and forgets it on close', () => {
    useUi.getState().openFunding(250_000n)
    expect(useUi.getState()).toMatchObject({ fundingOpen: true, fundingNeed: 250_000n })
    useUi.getState().closeFunding()
    expect(useUi.getState()).toMatchObject({ fundingOpen: false, fundingNeed: null })
    useUi.getState().openFunding()
    expect(useUi.getState().fundingNeed).toBeNull()
    useUi.getState().closeFunding()
  })

  it('opens and closes the settings window', () => {
    expect(useUi.getState().settingsOpen).toBe(false)
    useUi.getState().openSettings()
    expect(useUi.getState().settingsOpen).toBe(true)
    useUi.getState().closeSettings()
    expect(useUi.getState().settingsOpen).toBe(false)
  })

  it('counts each request for the connect window', () => {
    const before = useUi.getState().connectRequests
    useUi.getState().requestConnect()
    useUi.getState().requestConnect()
    expect(useUi.getState().connectRequests).toBe(before + 2)
  })
})
