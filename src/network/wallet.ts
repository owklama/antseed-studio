/**
 * The wallet's side of funding: reads from Base, and the four transactions
 * the page can ask the wallet to confirm. The four take the wallet's EIP-1193
 * provider as their last argument (the editor passes the one its connected
 * wallet gives it); left out, they use the browser's injected wallet, which is
 * what the proof page does. Each write is one call,
 * started by one click, confirmed once in the wallet. The page never sees the
 * wallet's key, and the buyer key signs only the message that names the wallet
 * as its operator.
 *
 * ABI lines are copied from Antseed's own deposits client
 * (packages/buyer-core/src/deposits-client.ts) and AntseedDeposits.sol.
 */
import { BrowserProvider, Contract, JsonRpcProvider, Wallet, ZeroAddress, type Eip1193Provider, type Signer } from 'ethers'
import { ERC20_ABI, makeDepositsDomain, signSetOperator } from '@antseed/web-sdk'
import { BASE } from './config.ts'
import { sameAddress } from './funding.ts'

const DEPOSITS_ABI = [
  'function deposit(address buyer, uint256 amount) external',
  'function withdraw(address buyer, uint256 amount) external',
  'function getBuyerBalance(address buyer) external view returns (uint256 available, uint256 reserved, uint256 lastActivityAt)',
  'function getBuyerCreditLimit(address buyer) external view returns (uint256)',
  'function MIN_BUYER_DEPOSIT() external view returns (uint256)',
  'function getOperator(address buyer) external view returns (address)',
  'function getOperatorNonce(address buyer) external view returns (uint256)',
  'function setOperator(address buyer, address operator, uint256 nonce, bytes buyerSig) external',
]

let reader: JsonRpcProvider | null = null

/** Reads go to a public Base endpoint, the one the SDK checks deposits against, so the page and the SDK see the same chain. */
function readProvider(): JsonRpcProvider {
  reader ??= new JsonRpcProvider(BASE.rpcUrl, BASE.chainId, { staticNetwork: true })
  return reader
}

export interface BuyerAccount {
  available: bigint
  reserved: bigint
  /** Null while the buyer has no operator. */
  operator: string | null
  operatorNonce: bigint
  creditLimit: bigint
  minFirstDeposit: bigint
}

export async function readBuyerAccount(buyer: string): Promise<BuyerAccount> {
  const deposits = new Contract(BASE.depositsContractAddress, DEPOSITS_ABI, readProvider())
  const [balance, operator, operatorNonce, creditLimit, minFirstDeposit] = await Promise.all([
    deposits.getFunction('getBuyerBalance')(buyer) as Promise<[bigint, bigint, bigint]>,
    deposits.getFunction('getOperator')(buyer) as Promise<string>,
    deposits.getFunction('getOperatorNonce')(buyer) as Promise<bigint>,
    deposits.getFunction('getBuyerCreditLimit')(buyer) as Promise<bigint>,
    deposits.getFunction('MIN_BUYER_DEPOSIT')() as Promise<bigint>,
  ])
  return {
    available: balance[0],
    reserved: balance[1],
    operator: operator === ZeroAddress ? null : operator,
    operatorNonce,
    creditLimit,
    minFirstDeposit,
  }
}

export interface WalletBalances {
  usdc: bigint
  eth: bigint
  /** USDC the wallet lets the deposits contract take. */
  allowance: bigint
}

export async function readWalletBalances(wallet: string): Promise<WalletBalances> {
  const provider = readProvider()
  const usdc = new Contract(BASE.usdcAddress, ERC20_ABI, provider)
  const [balance, allowance, eth] = await Promise.all([
    usdc.getFunction('balanceOf')(wallet) as Promise<bigint>,
    usdc.getFunction('allowance')(wallet, BASE.depositsContractAddress) as Promise<bigint>,
    provider.getBalance(wallet),
  ])
  return { usdc: balance, allowance, eth }
}

interface InjectedProvider extends Eip1193Provider {
  on?(event: string, listener: (...args: unknown[]) => void): void
  removeListener?(event: string, listener: (...args: unknown[]) => void): void
}

/** The wallet extension's provider, or null when the browser has none. */
export function injectedWallet(): InjectedProvider | null {
  const candidate = (globalThis as { ethereum?: InjectedProvider }).ethereum
  return candidate && typeof candidate.request === 'function' ? candidate : null
}

export interface ConnectedWallet {
  address: string
  chainId: number
}

function requireWallet(): InjectedProvider {
  const wallet = injectedWallet()
  if (!wallet) throw new Error('No browser wallet found. Install one (MetaMask, Rabby, Coinbase Wallet) and reload.')
  return wallet
}

async function currentWallet(wallet: InjectedProvider): Promise<ConnectedWallet | null> {
  const accounts = (await wallet.request({ method: 'eth_accounts' })) as string[]
  if (!accounts[0]) return null
  const chainId = Number(BigInt((await wallet.request({ method: 'eth_chainId' })) as string))
  return { address: accounts[0], chainId }
}

/** Asks the wallet to share its address. Moves nothing. */
export async function connectWallet(): Promise<ConnectedWallet> {
  const wallet = requireWallet()
  await wallet.request({ method: 'eth_requestAccounts' })
  const connected = await currentWallet(wallet)
  if (!connected) throw new Error('The wallet shared no account')
  return connected
}

/** The wallet as it is now, without prompting; null when it is not connected to this page. */
export async function peekWallet(): Promise<ConnectedWallet | null> {
  const wallet = injectedWallet()
  return wallet ? currentWallet(wallet).catch(() => null) : null
}

export async function switchToBase(): Promise<ConnectedWallet> {
  const wallet = requireWallet()
  await wallet.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: BASE.chainIdHex }] })
  const connected = await currentWallet(wallet)
  if (!connected) throw new Error('The wallet shared no account')
  return connected
}

/** Calls `listener` when the wallet's account or network changes. Returns the unsubscribe. */
export function onWalletChange(listener: () => void): () => void {
  const wallet = injectedWallet()
  if (!wallet?.on) return () => {}
  wallet.on('accountsChanged', listener)
  wallet.on('chainChanged', listener)
  return () => {
    wallet.removeListener?.('accountsChanged', listener)
    wallet.removeListener?.('chainChanged', listener)
  }
}

/**
 * The wallet's signer, only when it is on Base and still the account the page
 * showed. `wallet` is the EIP-1193 provider of the connected wallet; the proof
 * page leaves it out and gets the browser's injected one.
 */
async function signerFor(expected: string, wallet: Eip1193Provider = requireWallet()): Promise<Signer> {
  const provider = new BrowserProvider(wallet)
  const network = await provider.getNetwork()
  if (network.chainId !== BigInt(BASE.chainId)) throw new Error('Switch the wallet to Base first')
  const signer = await provider.getSigner()
  const address = await signer.getAddress()
  if (!sameAddress(address, expected)) throw new Error('The wallet changed account. Check the address and try again.')
  return signer
}

export interface SentTransaction {
  hash: string
}

/**
 * Waits for a sent transaction. A wallet's "Speed up" sends the same
 * transaction again under a new hash, and the wait for the first one then ends
 * with "replaced": when the replacement did the same thing and went through,
 * that is a success under the new hash, never a failure to try again.
 */
export async function mined(sent: { hash: string; wait(): Promise<{ status: number | null } | null> }): Promise<SentTransaction> {
  let receipt: { status: number | null } | null
  try {
    receipt = await sent.wait()
  } catch (cause) {
    const replaced = cause as { code?: unknown; cancelled?: unknown; replacement?: { hash?: unknown }; receipt?: { status?: unknown } }
    if (replaced?.code !== 'TRANSACTION_REPLACED') throw cause
    const hash = replaced.replacement?.hash
    if (replaced.cancelled === false && replaced.receipt?.status === 1 && typeof hash === 'string') return { hash }
    throw new Error(`The transaction was cancelled or replaced in the wallet (${sent.hash}). Read the balances again before another try.`)
  }
  if (!receipt || receipt.status !== 1) throw new Error(`The transaction did not go through (${sent.hash})`)
  return { hash: sent.hash }
}

/**
 * Names the connected wallet as the only address that can withdraw the buyer's
 * deposit. The buyer key signs that choice (EIP-712, no gas, nothing sent
 * anywhere but the contract) and the wallet submits it. One-time: the contract
 * refuses a second operator unless the first hands over.
 */
export async function setOperator(buyerPrivateKey: string, walletAddress: string, wallet?: Eip1193Provider): Promise<SentTransaction> {
  const signer = await signerFor(walletAddress, wallet)
  const buyer = new Wallet(buyerPrivateKey)
  const account = await readBuyerAccount(buyer.address)
  if (account.operator) {
    if (sameAddress(account.operator, walletAddress)) throw new Error('This wallet can already withdraw')
    throw new Error("Another wallet is already allowed to withdraw this buyer's funds")
  }
  const buyerSig = await signSetOperator(buyer, makeDepositsDomain(BASE.chainId, BASE.depositsContractAddress), {
    operator: walletAddress,
    nonce: account.operatorNonce,
  })
  const deposits = new Contract(BASE.depositsContractAddress, DEPOSITS_ABI, signer)
  return mined(await deposits.getFunction('setOperator')(buyer.address, walletAddress, account.operatorNonce, buyerSig))
}

/**
 * The same, for a buyer whose key is not in this browser: an agent's, made by
 * the MCP server on the user's machine. The agent key has already signed the
 * choice of this wallet (`pnpm mcp fund`), so only the signature travels and
 * the wallet submits it. Refused when the signature was made for an earlier
 * state of the buyer, before anything is sent.
 */
export async function setOperatorSigned(buyerAddress: string, walletAddress: string, nonce: bigint, buyerSig: string, wallet?: Eip1193Provider): Promise<SentTransaction> {
  const signer = await signerFor(walletAddress, wallet)
  const account = await readBuyerAccount(buyerAddress)
  if (account.operator) {
    if (sameAddress(account.operator, walletAddress)) throw new Error('This wallet can already withdraw')
    throw new Error("Another wallet is already allowed to withdraw this agent's funds")
  }
  if (account.operatorNonce !== nonce) throw new Error('This funding link is out of date. Run "pnpm mcp fund" again for a new one.')
  const deposits = new Contract(BASE.depositsContractAddress, DEPOSITS_ABI, signer)
  return mined(await deposits.getFunction('setOperator')(buyerAddress, walletAddress, nonce, buyerSig))
}

/** Lets the deposits contract take exactly `amount` USDC from the wallet, and no more. */
export async function approveDeposit(walletAddress: string, amount: bigint, wallet?: Eip1193Provider): Promise<SentTransaction> {
  if (amount <= 0n) throw new Error('Enter an amount in USDC')
  const signer = await signerFor(walletAddress, wallet)
  const usdc = new Contract(BASE.usdcAddress, ERC20_ABI, signer)
  return mined(await usdc.getFunction('approve')(BASE.depositsContractAddress, amount))
}

/**
 * Moves `amount` USDC from the wallet into the buyer's deposit. Refused unless
 * the wallet is the buyer's operator, read from the chain at this moment, so a
 * deposit can always be withdrawn by the wallet that made it.
 */
export async function depositFor(buyerAddress: string, walletAddress: string, amount: bigint, wallet?: Eip1193Provider): Promise<SentTransaction> {
  if (amount <= 0n) throw new Error('Enter an amount in USDC')
  const signer = await signerFor(walletAddress, wallet)
  const account = await readBuyerAccount(buyerAddress)
  if (!sameAddress(account.operator, walletAddress)) throw new Error('Deposit stopped: this wallet is not the one allowed to withdraw')
  const deposits = new Contract(BASE.depositsContractAddress, DEPOSITS_ABI, signer)
  return mined(await deposits.getFunction('deposit')(buyerAddress, amount))
}

/** Sends `amount` of the buyer's free deposit back to the wallet (its operator). */
export async function withdrawTo(buyerAddress: string, walletAddress: string, amount: bigint, wallet?: Eip1193Provider): Promise<SentTransaction> {
  if (amount <= 0n) throw new Error('Nothing to withdraw')
  const signer = await signerFor(walletAddress, wallet)
  const deposits = new Contract(BASE.depositsContractAddress, DEPOSITS_ABI, signer)
  return mined(await deposits.getFunction('withdraw')(buyerAddress, amount))
}

/** A wallet or chain error as one plain line. */
export function walletErrorText(cause: unknown): string {
  const error = cause as { code?: unknown; shortMessage?: unknown; reason?: unknown; message?: unknown; info?: { error?: { code?: unknown } } }
  if (error?.code === 'ACTION_REJECTED' || error?.code === 4001 || error?.info?.error?.code === 4001) return 'Cancelled in the wallet. Nothing was sent.'
  for (const text of [error?.reason, error?.shortMessage, error?.message]) {
    if (typeof text === 'string' && text) return text.length > 240 ? `${text.slice(0, 240)}…` : text
  }
  return 'The wallet returned an error'
}
