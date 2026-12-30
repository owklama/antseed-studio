/**
 * The link a person funds the agent through. The agent's key holds nothing
 * and has no gas, so its deposit is made, and can only ever be taken out, by
 * the person's own wallet on the studio's MCP page. The link tells that page
 * which agent it is for. The first time, it also carries the agent key's
 * signature naming that wallet as the only one allowed to withdraw; the
 * signature is good for that wallet and that purpose alone, so the link holds
 * nothing worth stealing.
 */
import { makeDepositsDomain, signSetOperator } from '@antseed/web-sdk'
import { Wallet, getAddress, isAddress } from 'ethers'
import { BASE } from '../../src/network/config.ts'
import { sameAddress } from '../../src/network/funding.ts'
import type { BuyerAccount } from '../../src/network/wallet.ts'

export interface FundLink {
  url: string
  /** True when the link carries the signature that lets the wallet withdraw. */
  namesWallet: boolean
}

export async function fundLink(privateKey: string, walletAddress: string, account: Pick<BuyerAccount, 'operator' | 'operatorNonce'>, studioUrl: string): Promise<FundLink> {
  if (!isAddress(walletAddress)) throw new Error(`"${walletAddress}" is not a wallet address. It starts with 0x and has 40 more characters.`)
  const wallet = getAddress(walletAddress)
  const agent = new Wallet(privateKey)
  if (sameAddress(wallet, agent.address)) throw new Error('That is the agent\'s own address. Give the address of your wallet, the one that will pay in and can withdraw.')
  const params = new URLSearchParams({ agent: agent.address, wallet })
  if (account.operator && !sameAddress(account.operator, wallet)) {
    throw new Error(`Another wallet (${account.operator}) is the one allowed to withdraw this agent's deposit. Fund it from that wallet.`)
  }
  const namesWallet = account.operator === null
  if (namesWallet) {
    params.set('nonce', account.operatorNonce.toString())
    params.set('sig', await signSetOperator(agent, makeDepositsDomain(BASE.chainId, BASE.depositsContractAddress), { operator: wallet, nonce: account.operatorNonce }))
  }
  // After the #, so the link's contents are never sent to whatever serves the page.
  return { url: `${studioUrl.replace(/\/$/, '')}/mcp#${params.toString()}`, namesWallet }
}
