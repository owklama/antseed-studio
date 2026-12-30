/**
 * Where the studio reaches the network.
 *
 * The relay is a small helper the studio runs itself: it lists sellers and
 * carries the WebRTC handshake. Requests, payment signatures and the video
 * travel browser to seller. No Antseed service is involved.
 */
export const RELAY_URL: string = import.meta.env?.VITE_RELAY_URL || 'http://127.0.0.1:8917'

/**
 * Base mainnet, as `@antseed/web-sdk` 0.1.65 defaults to them (the SDK does not
 * export its table). They are passed to the client explicitly, so the page's
 * wallet calls and the SDK's payment signatures always name the same contracts.
 */
export const BASE = {
  chainId: 8453,
  chainIdHex: '0x2105',
  name: 'Base',
  channelsContractAddress: '0xBA66d3b4fbCf472F6F11D6F9F96aaCE96516F09d',
  depositsContractAddress: '0x0F7a3a8f4Da01637d1202bb5443fcF7F88F99fD2',
  usdcAddress: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  rpcUrl: 'https://base.publicnode.com',
  explorerTx: 'https://basescan.org/tx/',
} as const

/**
 * The most this page will pay for one edit. At $1.00 or less a job that fails
 * at the seller costs nothing; above it the seller keeps an opening fee. The
 * SDK's own ceiling for a video is $5.00, so this page's is the stricter one.
 * A dearer quote is refused before anything is sent.
 */
export const MAX_EDIT_USDC = 1_000_000n

/**
 * The most one click on the Image or Video page may cost, in USDC base units:
 * 5.00 USDC. The buyer SDK's own ceiling for a video is the same; one picture
 * never comes near it. A dearer quote is refused before anything is sent.
 */
export const MAX_GENERATION_USDC = 5_000_000n
