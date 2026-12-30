/**
 * The content security policy of the built studio. The build writes it into
 * `index.html` as a `<meta>` tag (see `vite.config.ts`), so it holds wherever
 * the files are served from, with no server set up for it.
 *
 * What it is for: the buyer key signs payments in this page, so the one thing
 * that must never happen is somebody else's script running here. The policy
 * lets the browser run only script files served with the page itself: no
 * inline script, no `eval`, no script from another host, no plugins, no
 * `<base>` that could redirect the page's own script addresses.
 *
 * What it leaves open, and why:
 * - `script-src` allows `'wasm-unsafe-eval'`: compiling WebAssembly, which
 *   the hashing library under the wallet and buyer code does on start. It
 *   does not allow `eval` or any other way of turning text into script.
 * - `connect-src` allows any `https:` and `wss:` host. The wallets need
 *   several (WalletConnect, Coinbase, Base RPC), and a seller may answer a
 *   picture as an https link on a host of its own choosing, which the page
 *   then fetches. The relay is added by its own address when it is plain
 *   http (the relay on this machine). The connection to a seller itself is
 *   WebRTC, which this policy does not govern.
 * - `style-src` allows inline styles: RainbowKit writes its theme as a
 *   `<style>` element. Inline style cannot run script.
 * - `img-src` allows `https:` for wallet icons.
 *
 * A `<meta>` policy cannot say who may frame the page; `frame-ancestors` only
 * works as a response header. `CSP_HEADER_ONLY` is that part, for a host that
 * can send headers (the preview server here does).
 *
 * The development server does not get the policy: Vite's hot reload needs
 * inline script.
 */

/** The WalletConnect "verify" frame, which its connector opens to check the site's address. */
const WALLET_FRAMES = ['https://verify.walletconnect.com', 'https://verify.walletconnect.org']

/** A plain-http relay's own origin, for fetch and for its WebSocket. Nothing for an https relay: `https:` and `wss:` cover it. */
export function relaySources(relayUrl: string): string[] {
  try {
    const url = new URL(relayUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'ws:') return []
    return [`http://${url.host}`, `ws://${url.host}`]
  } catch {
    return []
  }
}

export function contentSecurityPolicy(relayUrl: string): string {
  const directives: [string, string[]][] = [
    ['default-src', ["'none'"]],
    ['script-src', ["'self'", "'wasm-unsafe-eval'"]],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:', 'https:']],
    ['media-src', ["'self'", 'blob:', 'data:']],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', ["'self'", 'blob:', 'data:', 'https:', 'wss:', ...relaySources(relayUrl)]],
    ['worker-src', ["'self'", 'blob:']],
    ['frame-src', WALLET_FRAMES],
    ['manifest-src', ["'self'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'none'"]],
    ['form-action', ["'none'"]],
  ]
  return directives.map(([name, sources]) => `${name} ${sources.join(' ')}`).join('; ')
}

/** The part of the policy a `<meta>` tag cannot carry: nobody may put the studio in a frame (no clickjacking of a priced button). */
export const CSP_HEADER_ONLY = "frame-ancestors 'none'"

/** The relay the studio uses when `VITE_RELAY_URL` is not set. The same as `RELAY_URL`'s default in `src/network/config.ts`. */
export const DEFAULT_RELAY_URL = 'http://127.0.0.1:8917'
