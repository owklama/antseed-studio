import { ArrowLeft, Check, Coins, Copy, QrCode, Wallet, X } from 'lucide-react'
import { Ant } from './Ant'
import encodeQR from 'qr'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useConfig, useConnect } from 'wagmi'
import { useUi } from '../../app/ui'
import { useLive } from '../../live'
import { connectFailure, connectRows, type ConnectRows, type WalletRow } from './connectView'
import { ErrorLine } from './walletParts'
import { useModalDialog } from '../../ui/useModalDialog'
import { useCopied } from '../../ui/useCopied'

/**
 * The window a wallet is connected in. It opens each time a region asks for
 * it (`useUi.requestConnect`, which the top bar's own button also uses), lists
 * the wallets this browser has, and closes once one is connected. A request
 * made while a wallet is already connected is dropped. Connecting shows the
 * studio an address and nothing more: no transaction is asked for here.
 */
export function ConnectWindow() {
  const config = useConfig()
  const { connectors, connectAsync } = useConnect()
  const requests = useUi((s) => s.connectRequests)
  const connected = useLive((s) => s.wallet.status === 'connected')
  const [answered, setAnswered] = useState(requests)
  const [open, setOpen] = useState(false)
  const [recentId, setRecentId] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Set while the QR code is on screen: the link it holds, or null until WalletConnect hands one over.
  const [qr, setQr] = useState<{ uri: string | null } | null>(null)
  // Which try the QR code belongs to, so one that was left cannot draw over a later one.
  const attempt = useRef(0)

  if (requests !== answered) {
    setAnswered(requests)
    if (!connected) {
      setError(null)
      setPending(null)
      setQr(null)
      setOpen(true)
    }
  }

  useEffect(() => {
    if (!open) return
    // The funding window is a native modal, and the browser keeps everything else out of reach while one is open. So it makes way first.
    useUi.getState().closeFunding()
    let current = true
    void Promise.resolve(config.storage?.getItem('recentConnectorId')).then(
      (id) => current && setRecentId(typeof id === 'string' ? id : null),
      () => {},
    )
    return () => {
      current = false
    }
  }, [open, config])

  // A wallet that connects, here or by itself, ends the window.
  if (open && connected) setOpen(false)

  async function pick(uid: string) {
    const connector = connectors.find((c) => c.uid === uid)
    if (!connector || pending !== null) return
    setError(null)
    setPending(uid)
    try {
      await connectAsync({ connector })
    } catch (cause) {
      setError(connectFailure(cause))
    } finally {
      setPending(null)
    }
  }

  const list = connectRows(connectors, recentId)

  /** Starts a WalletConnect session and shows its link as a QR code. The wallet on the phone does the rest. */
  async function scan() {
    const connector = connectors.find((c) => c.uid === list.walletConnect?.uid)
    if (!connector || pending !== null) return
    const mine = ++attempt.current
    setError(null)
    setQr({ uri: null })
    try {
      const provider = (await connector.getProvider()) as { once?: (event: string, listener: (uri: string) => void) => void }
      provider.once?.('display_uri', (uri) => {
        if (attempt.current === mine) setQr((was) => (was ? { uri } : was))
      })
      await connectAsync({ connector })
    } catch (cause) {
      if (attempt.current !== mine) return
      setQr(null)
      setError(connectFailure(cause))
    }
  }

  return (
    <ConnectDialog open={open} onClose={() => setOpen(false)}>
      <ConnectPanel
        list={list}
        // Without a project id there is no WalletConnect. While developing, the window says how to get one; a built site leaves it out.
        walletConnectSetup={list.walletConnect === null && import.meta.env.DEV}
        qr={qr}
        pending={pending}
        error={error}
        onPick={(uid) => void pick(uid)}
        onScan={() => void scan()}
        onBack={() => {
          attempt.current += 1
          setQr(null)
        }}
        onDismissError={() => setError(null)}
        onClose={() => setOpen(false)}
      />
    </ConnectDialog>
  )
}

/** The native dialog around the panel: focus kept inside, Escape and a click outside close it. */
function ConnectDialog({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  const modal = useModalDialog(open, onClose)

  return (
    <dialog
      {...modal}
      aria-labelledby="connect-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(29rem,calc(100vw-2rem))] scroll-thin overflow-y-auto rounded-[28px] border border-white/5 bg-well p-0 text-ink shadow-[0_32px_96px_rgb(0_0_0/0.7)] backdrop:bg-black/70 backdrop:backdrop-blur-md"
    >
      {open ? children : null}
    </dialog>
  )
}

export interface ConnectPanelProps {
  list: ConnectRows
  /** The uid of the wallet being asked, or null. */
  pending: string | null
  error: string | null
  /** True to show WalletConnect as a row that cannot be pressed, with how to set it up. */
  walletConnectSetup?: boolean
  /** Set while the QR code is on screen. `uri` is null until WalletConnect hands the link over. */
  qr?: { uri: string | null } | null
  onPick: (uid: string) => void
  onScan: () => void
  onBack: () => void
  onDismissError: () => void
  onClose: () => void
}

/** What is in the connect window: the title, one wide button a wallet, and what connecting does and does not do. */
export function ConnectPanel({ list, walletConnectSetup = false, qr = null, pending, error, onPick, onScan, onBack, onDismissError, onClose }: ConnectPanelProps) {
  const { rows, walletConnect, noBrowserWallet } = list
  const phoneWallets = walletConnect !== null || walletConnectSetup
  if (qr) return <ScanPanel uri={qr.uri} onBack={onBack} onClose={onClose} />
  // The wallet used last stands out; with none remembered, the first one does.
  const lead = rows.find((row) => row.lastUsed) ?? rows[0] ?? null

  return (
    <div className="relative flex flex-col px-8 pt-12 pb-7 sm:px-12">
      <button
        type="button"
        aria-label="Close"
        title="Close"
        onClick={onClose}
        className="absolute top-4 right-4 inline-flex size-9 items-center justify-center rounded-full border border-white/10 bg-raised text-ink transition-colors hover:bg-hover"
      >
        <X size={16} aria-hidden="true" />
      </button>

      <h2 id="connect-title" className="text-center font-display text-[2rem] leading-[1.15] font-semibold tracking-tight text-ink">
        Connect a wallet
        <span className="mt-0.5 flex items-center justify-center gap-2">
          to
          <span className="inline-flex items-center gap-2 text-seed">
            <Ant className="size-9" />
            Antseed
          </span>
        </span>
      </h2>

      <div className="mt-7 flex flex-col gap-2.5">
        {rows.map((row) => (
          <WalletButton key={row.uid} row={row} lead={row === lead} pending={pending} onPick={onPick} />
        ))}
        {rows.length === 0 && !phoneWallets ? <p className="text-center text-ink-2">No wallet can be reached from this browser.</p> : null}
      </div>

      {noBrowserWallet && rows.length > 0 ? (
        <p className="mt-3 text-center text-[0.8125rem] text-ink-3">
          This browser has no wallet extension. Coinbase Wallet can make one with a passkey, with nothing to install.
        </p>
      ) : null}

      {phoneWallets ? (
        <>
          <div className="my-4 flex items-center gap-4 text-sm text-ink-3">
            <span className="h-px flex-1 bg-white/10" />
            or with a phone
            <span className="h-px flex-1 bg-white/10" />
          </div>
          <button
            type="button"
            disabled={pending !== null || walletConnect === null}
            onClick={onScan}
            className={`${ROW} bg-raised text-ink enabled:hover:bg-hover`}
          >
            <span
              className="absolute left-3.5 inline-flex size-7 items-center justify-center overflow-hidden rounded-[8px]"
              style={walletConnect?.iconBackground ? { background: walletConnect.iconBackground } : undefined}
            >
              {walletConnect?.icon ? <WalletIcon icon={walletConnect.icon} /> : <QrCode size={18} aria-hidden="true" />}
            </span>
            <span className="truncate">Continue with WalletConnect</span>
            <QrCode size={18} className="absolute right-4 text-ink-3" aria-hidden="true" />
          </button>
          {walletConnect === null ? (
            <p className="mt-2 text-center text-[0.8125rem] text-ink-3">
              Off until <code className="text-ink-2">VITE_WALLETCONNECT_PROJECT_ID</code> is set.
            </p>
          ) : null}
        </>
      ) : null}

      {error ? (
        <div className="mt-4">
          <ErrorLine text={error} onDismiss={onDismissError} />
        </div>
      ) : null}

      <p className="mt-5 flex items-center justify-center gap-2 text-center text-sm font-medium text-seed">
        <Coins size={16} className="shrink-0" aria-hidden="true" />
        No subscription. Pay by the second in USDC
      </p>

      <p className="mt-5 text-center text-[0.8125rem] leading-5 text-ink-3">
        Connecting only shares your address; nothing is spent.{' '}
        <a href="https://ethereum.org/wallets/" target="_blank" rel="noreferrer" className="underline decoration-white/20 underline-offset-2 hover:text-ink-2">
          New to wallets?
        </a>
      </p>
    </div>
  )
}

/** The QR code of a WalletConnect session, in place of the wallet list. Any phone wallet that speaks WalletConnect can scan it. */
function ScanPanel({ uri, onBack, onClose }: { uri: string | null; onBack: () => void; onClose: () => void }) {
  const [copied, copy] = useCopied()
  // Drawn here from the link, as a picture: the link itself is never put on the page as text.
  const code = useMemo(() => (uri ? `data:image/svg+xml,${encodeURIComponent(encodeQR(uri, 'svg', { border: 1 }))}` : null), [uri])
  const round = 'absolute top-4 inline-flex size-9 items-center justify-center rounded-full border border-white/10 bg-raised text-ink transition-colors hover:bg-hover'

  return (
    <div className="relative flex flex-col items-center px-8 pt-14 pb-8 sm:px-12">
      <button type="button" aria-label="Back to the wallets" title="Back to the wallets" onClick={onBack} className={`${round} left-4`}>
        <ArrowLeft size={16} aria-hidden="true" />
      </button>
      <button type="button" aria-label="Close" title="Close" onClick={onClose} className={`${round} right-4`}>
        <X size={16} aria-hidden="true" />
      </button>

      <h2 id="connect-title" className="text-center font-display text-[2rem] leading-[1.15] font-semibold tracking-tight text-ink">
        Scan with your phone
      </h2>
      <p className="mt-2 text-center text-ink-2">Open your wallet app and scan the code. Any wallet with WalletConnect works.</p>

      <div className="mt-6 flex size-72 max-w-full items-center justify-center rounded-card bg-paper p-4 text-on-paper">
        {code ? (
          <img src={code} alt="QR code to scan with your wallet app" className="size-full" />
        ) : (
          <p role="status" className="text-sm text-on-paper/70 motion-safe:animate-pulse">
            Making the code…
          </p>
        )}
      </div>

      <button
        type="button"
        disabled={!uri}
        onClick={() => {
          if (uri) copy(uri)
        }}
        className="mt-5 inline-flex h-9 items-center gap-2 rounded-full bg-raised px-4 text-sm font-medium text-ink transition-colors enabled:hover:bg-hover disabled:opacity-50"
      >
        {copied ? <Check size={15} className="text-seed" aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
        {copied ? 'Copied' : 'Copy link'}
      </button>

      <p className="mt-6 text-center text-[0.8125rem] leading-5 text-ink-3">
        Your wallet will ask you to approve the connection. That shows the studio your address and nothing else.
      </p>
    </div>
  )
}

const ROW =
  'relative flex h-12 w-full items-center justify-center rounded-ctl px-12 text-[0.9375rem] font-semibold whitespace-nowrap transition-colors disabled:opacity-50'

function WalletButton({ row, lead, pending, onPick }: { row: WalletRow; lead: boolean; pending: string | null; onPick: (uid: string) => void }) {
  const asking = pending === row.uid
  return (
    <button
      type="button"
      disabled={pending !== null}
      onClick={() => onPick(row.uid)}
      className={`${ROW} ${lead ? 'bg-paper text-on-paper enabled:hover:bg-ink' : 'bg-raised text-ink enabled:hover:bg-hover'}`}
    >
      <span className="absolute left-3.5 inline-flex size-7 items-center justify-center overflow-hidden rounded-[8px]" style={row.iconBackground ? { background: row.iconBackground } : undefined}>
        <WalletIcon icon={row.icon} />
      </span>
      <span className="truncate">{asking ? 'Confirm in your wallet…' : `Continue with ${row.name}`}</span>
      {row.lastUsed ? (
        <span className="absolute -top-2 -right-1.5 rounded-[7px] bg-seed px-2 py-0.5 text-xs font-medium text-on-seed">Last used</span>
      ) : null}
    </button>
  )
}

/** A wallet's own picture. Listed wallets load theirs on demand; until then, and for a wallet with none, a plain wallet. */
function WalletIcon({ icon }: { icon: WalletRow['icon'] }) {
  const [loaded, setLoaded] = useState<string | null>(null)
  useEffect(() => {
    if (typeof icon !== 'function') return
    let current = true
    void icon().then(
      (url) => current && setLoaded(url),
      () => {},
    )
    return () => {
      current = false
    }
  }, [icon])
  const src = typeof icon === 'string' ? icon : loaded
  return src ? <img src={src} alt="" className="size-full object-cover" /> : <Wallet size={18} aria-hidden="true" />
}
