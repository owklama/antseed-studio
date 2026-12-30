/**
 * Funding an agent from this page. The agent's buyer key is on the user's
 * machine with the MCP server, not in this browser, so the page is told which
 * agent it is for by a link (`pnpm mcp fund 0x…`). The link names the agent,
 * the wallet meant to fund it and, the first time, the agent key's signature
 * that lets that wallet withdraw. Pure: reading the link and deciding the
 * steps are tested without a wallet.
 */
import { getAddress, isAddress } from 'ethers'
import { BASE } from '../../network/config.ts'
import { fundingPlan, sameAddress, type FundingPlan } from '../../network/funding.ts'
import type { BuyerAccount } from '../../network/wallet.ts'

export interface AgentLink {
  /** The agent's buyer address. */
  agent: string
  /** The wallet the link was made for. */
  wallet: string
  /** The agent key's signature naming `wallet` as the one that can withdraw, and the state it was signed for. Null once that is done. */
  grant: { nonce: bigint; signature: string } | null
}

/** The link in a page address's `#…`, or null when it carries none. A link that is only half there is none. */
export function readAgentLink(hash: string): AgentLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const agent = params.get('agent')
  const wallet = params.get('wallet')
  if (!agent || !wallet || !isAddress(agent) || !isAddress(wallet)) return null
  const nonce = params.get('nonce')
  const signature = params.get('sig')
  const signed = nonce !== null && /^\d{1,30}$/.test(nonce) && signature !== null && /^0x[0-9a-f]{130}$/i.test(signature)
  return { agent: getAddress(agent), wallet: getAddress(wallet), grant: signed ? { nonce: BigInt(nonce), signature } : null }
}

export interface AgentFundingFacts {
  link: AgentLink
  /** The agent's deposit as Base has it, or null while it is being read. */
  account: BuyerAccount | null
  wallet: { address: string | null; chainId: number | null; usdc: bigint | null; eth: bigint | null; allowance: bigint | null }
  amount: bigint | null
}

/**
 * The studio's own funding plan, for the agent's deposit. One thing differs:
 * this browser cannot sign for the agent, so naming the wallet is possible
 * only with the link's signature, and only for the wallet it was signed for.
 */
export function agentFundingPlan({ link, account, wallet, amount }: AgentFundingFacts): FundingPlan {
  const known = account !== null && wallet.usdc !== null && wallet.eth !== null && wallet.allowance !== null
  const plan = fundingPlan({
    wallet: wallet.address,
    walletChainId: wallet.chainId,
    walletUsdc: wallet.usdc ?? 0n,
    walletEth: wallet.eth ?? 0n,
    allowance: wallet.allowance ?? 0n,
    operator: account?.operator ?? null,
    available: account?.available ?? 0n,
    reserved: account?.reserved ?? 0n,
    creditLimit: account?.creditLimit ?? 0n,
    minFirstDeposit: account?.minFirstDeposit ?? 0n,
    amount,
    known,
  })
  if (plan.known === false || plan.setOperator.state !== 'ready') return plan
  const stop = (reason: string): FundingPlan => ({ ...plan, setOperator: { state: 'blocked', reason } })
  if (!sameAddress(wallet.address, link.wallet)) return stop(`This link was made for ${link.wallet}. Connect that wallet, or run "pnpm mcp fund" with this one.`)
  if (!link.grant || link.grant.nonce !== account!.operatorNonce) return stop('This funding link is out of date. Run "pnpm mcp fund" again for a new one.')
  return plan
}

/** Where a transaction can be looked at. */
export function txUrl(hash: string): string {
  return `${BASE.explorerTx}${hash}`
}
