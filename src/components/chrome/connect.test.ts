import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ConnectPanel, type ConnectPanelProps } from './ConnectWindow'
import { connectFailure, connectRows, type ConnectorFacts } from './connectView'

/* The connect window's list and markup. No wallet, no provider: the rows are worked out from plain facts. */

const announced = (id: string, name: string): ConnectorFacts => ({ uid: `u-${id}`, id, name, type: 'injected', icon: `data:image/svg+xml,${id}` })
const RABBY = announced('io.rabby', 'Rabby Wallet')
const METAMASK = announced('io.metamask', 'MetaMask')
const BROWSER = (installed: boolean): ConnectorFacts => ({ uid: 'u-injected', id: 'injected', name: 'Browser Wallet', type: 'injected', rkDetails: { id: 'injected', name: 'Browser Wallet', installed } })
const COINBASE: ConnectorFacts = { uid: 'u-cb', id: 'coinbaseWalletSDK', name: 'Coinbase Wallet', type: 'coinbaseWallet', rkDetails: { id: 'coinbase', name: 'Coinbase Wallet', rdns: 'com.coinbase.wallet', iconBackground: '#0052ff' } }
const PHONE: ConnectorFacts = { uid: 'u-wc', id: 'walletConnect', name: 'WalletConnect', type: 'walletConnect', rkDetails: { id: 'walletConnect', name: 'WalletConnect', iconBackground: '#3b99fc' } }
const PHONE_OWN_WINDOW: ConnectorFacts = { ...PHONE, uid: 'u-wc-modal', rkDetails: { ...PHONE.rkDetails!, isWalletConnectModalConnector: true } }

const names = (connectors: ConnectorFacts[], recent: string | null = null) => connectRows(connectors, recent).rows.map((row) => row.name)

describe('the wallets the connect window offers', () => {
  it('lists the wallets the browser announced, then the listed ones, and no plain browser wallet beside them', () => {
    expect(names([BROWSER(true), COINBASE, RABBY, METAMASK])).toEqual(['Rabby Wallet', 'MetaMask', 'Coinbase Wallet'])
  })

  it('offers the plain browser wallet only for a wallet that did not announce itself', () => {
    expect(names([BROWSER(true), COINBASE])).toEqual(['Browser Wallet', 'Coinbase Wallet'])
    expect(names([BROWSER(false), COINBASE])).toEqual(['Coinbase Wallet'])
    expect(connectRows([BROWSER(false), COINBASE], null).noBrowserWallet).toBe(true)
    expect(connectRows([BROWSER(true), COINBASE], null).noBrowserWallet).toBe(false)
    expect(connectRows([BROWSER(true), COINBASE, RABBY], null).noBrowserWallet).toBe(false)
  })

  it('shows a listed wallet once when the browser announced it too', () => {
    expect(names([COINBASE, announced('com.coinbase.wallet', 'Coinbase Wallet')])).toEqual(['Coinbase Wallet'])
  })

  it('puts the wallet used last first, and marks only it', () => {
    const { rows } = connectRows([BROWSER(true), COINBASE, RABBY, METAMASK], 'io.metamask')
    expect(rows.map((row) => [row.name, row.lastUsed])).toEqual([
      ['MetaMask', true],
      ['Rabby Wallet', false],
      ['Coinbase Wallet', false],
    ])
    expect(connectRows([COINBASE, RABBY], 'coinbaseWalletSDK').rows[0]).toMatchObject({ name: 'Coinbase Wallet', lastUsed: true })
    expect(connectRows([COINBASE, RABBY], 'gone').rows.some((row) => row.lastUsed)).toBe(false)
  })

  it('keeps WalletConnect out of the rows and hands it over on its own, preferring the connector that gives its link', () => {
    expect(connectRows([COINBASE], null).walletConnect).toBeNull()
    const withPhone = connectRows([COINBASE, PHONE_OWN_WINDOW, PHONE], null)
    expect(withPhone.walletConnect).toEqual({ uid: 'u-wc', icon: null, iconBackground: '#3b99fc' })
    expect(withPhone.rows.map((row) => row.name)).toEqual(['Coinbase Wallet'])
    expect(connectRows([COINBASE, PHONE_OWN_WINDOW], null).walletConnect?.uid).toBe('u-wc-modal')
  })

  it('says plainly why a connection did not happen', () => {
    expect(connectFailure({ name: 'UserRejectedRequestError' })).toBe('Cancelled in the wallet. Nothing was connected.')
    expect(connectFailure({ code: 4001 })).toBe('Cancelled in the wallet. Nothing was connected.')
    expect(connectFailure({ code: -32002 })).toContain('already has a request waiting')
    expect(connectFailure(new Error('Provider not found\nDetails: x'))).toBe('The wallet did not connect: Provider not found.')
    expect(connectFailure(null)).toBe('The wallet did not connect. Try again.')
  })
})

describe('the connect window', () => {
  const nothing = () => {}
  const panel = (patch: Partial<ConnectPanelProps> = {}) =>
    renderToStaticMarkup(
      createElement(ConnectPanel, {
        list: connectRows([BROWSER(true), COINBASE, RABBY, METAMASK], 'io.rabby'),
        pending: null,
        error: null,
        onPick: nothing,
        onScan: nothing,
        onBack: nothing,
        onDismissError: nothing,
        onClose: nothing,
        ...patch,
      }),
    )
  const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

  it('has the title with the brand, a close button, and one wide button a wallet', () => {
    const html = panel()
    expect(text(html)).toContain('Connect a wallet to Antseed')
    expect(html).toContain('aria-label="Close"')
    expect(text(html)).toMatch(/Continue with Rabby Wallet Last used Continue with MetaMask Continue with Coinbase Wallet/)
    expect(html).toContain('src="data:image/svg+xml,io.rabby"')
  })

  it('makes the wallet used last the white button, and the first one when none is remembered', () => {
    expect(panel()).toMatch(/<button[^>]*bg-paper[^>]*>(?:(?!<\/button>).)*Continue with Rabby Wallet/)
    expect(panel().split('bg-paper').length - 1).toBe(1)
    const fresh = panel({ list: connectRows([COINBASE, METAMASK], null) })
    expect(fresh).toMatch(/<button[^>]*bg-paper[^>]*>(?:(?!<\/button>).)*Continue with MetaMask/)
    expect(fresh).not.toContain('Last used')
  })

  it('says what connecting does, and promises nothing the studio does not do', () => {
    const words = text(panel())
    expect(words).toContain('Connecting only shares your address; nothing is spent.')
    expect(words).toContain('No subscription. Pay by the second in USDC')
    expect(words).not.toMatch(/bonus|credits|free/i)
    expect(panel()).not.toContain('AntSeed')
  })

  it('says to confirm in the wallet on the one being asked, and holds the others', () => {
    const html = panel({ pending: 'u-io.metamask' })
    expect(text(html)).toContain('Confirm in your wallet…')
    expect(text(html)).not.toContain('Continue with MetaMask')
    expect(html.split('disabled=""').length - 1).toBe(3)
  })

  it('shows a failure as a line that can be dismissed', () => {
    expect(panel({ error: 'Cancelled in the wallet. Nothing was connected.' })).toMatch(/role="alert"[^>]*>.*Cancelled in the wallet\. Nothing was connected\./)
  })

  it('offers WalletConnect under a divider only when it is set up', () => {
    expect(panel()).not.toContain('WalletConnect')
    const html = panel({ list: connectRows([COINBASE, PHONE], null) })
    expect(text(html)).toContain('or with a phone Continue with WalletConnect')
    expect(html).toMatch(/<button type="button" class="[^"]*">(?:(?!<\/button>).)*Continue with WalletConnect/)
    expect(html).not.toContain('VITE_WALLETCONNECT_PROJECT_ID')
  })

  it('while developing without a project id, shows WalletConnect shut, with the one setting that turns it on', () => {
    const html = panel({ walletConnectSetup: true })
    expect(html).toMatch(/<button type="button" disabled=""[^>]*>(?:(?!<\/button>).)*Continue with WalletConnect/)
    expect(html).toContain('VITE_WALLETCONNECT_PROJECT_ID')
  })

  it('shows the QR code in place of the list, with a way back and the link to copy', () => {
    const waiting = panel({ qr: { uri: null } })
    expect(text(waiting)).toContain('Scan with your phone')
    expect(waiting).toContain('Making the code…')
    expect(waiting).toContain('aria-label="Back to the wallets"')
    expect(waiting).toMatch(/<button type="button" disabled=""[^>]*>(?:(?!<\/button>).)*Copy link/)
    expect(waiting).not.toContain('Continue with')

    const ready = panel({ qr: { uri: 'wc:abc@2?relay-protocol=irn&symKey=def' } })
    expect(ready).not.toContain('Making the code…')
    expect(ready).toMatch(/<img src="data:image\/svg\+xml,[^"]+" alt="QR code to scan with your wallet app"/)
    expect(ready).not.toContain('symKey')
    expect(ready).toMatch(/<button type="button" class="[^"]*">(?:(?!<\/button>).)*Copy link/)
    // The link is a way into the session: it is drawn and copied, never printed.
    expect(text(ready)).not.toContain('symKey')
  })

  it('says so when the browser has no wallet, and points at the one that needs none', () => {
    expect(panel()).not.toContain('no wallet extension')
    expect(text(panel({ list: connectRows([BROWSER(false), COINBASE], null) }))).toContain('This browser has no wallet extension. Coinbase Wallet can make one with a passkey')
  })
})
