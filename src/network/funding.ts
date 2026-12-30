/**
 * What the Fund section may do next, decided from what the chain says. Pure, so
 * the order (withdrawal rights first, then approval, then the deposit) is
 * tested without a wallet.
 *
 * The buyer key holds nothing. Deposits sit in the Antseed deposits contract
 * under the buyer's address, and only its operator can take them out. So the
 * page deposits only after the connected wallet is that operator: money that
 * goes in can always come back to the wallet it came from.
 */
import { BASE } from './config.ts'
import { exact } from './usdc.ts'

export interface FundingFacts {
  /** The connected wallet, or null. */
  wallet: string | null
  walletChainId: number | null
  /** USDC and ETH the wallet holds on Base. */
  walletUsdc: bigint
  walletEth: bigint
  /** USDC the wallet already lets the deposits contract take. */
  allowance: bigint
  /** The buyer's operator, or null while it has none. */
  operator: string | null
  /** The buyer's deposit: free to spend, and held for open payment channels. */
  available: bigint
  reserved: bigint
  creditLimit: bigint
  minFirstDeposit: bigint
  /** The amount typed, or null when it is not a positive amount. */
  amount: bigint | null
  /**
   * True when the buyer's key is not in this browser (the Antseed app's
   * buyer): only that app can name the wallet that may withdraw.
   */
  keyElsewhere?: boolean
  /**
   * False while the wallet's balances or the buyer's deposit have not been read
   * from Base yet: the figures above are then placeholders, and the plan says
   * so instead of reasoning from them. Left out means they are known.
   */
  known?: boolean
}

export type Step = { state: 'done' } | { state: 'ready' } | { state: 'blocked'; reason: string }

export interface FundingPlan {
  /** Who may withdraw the buyer's deposit. */
  operator: 'unset' | 'this-wallet' | 'another-wallet'
  setOperator: Step
  approve: Step
  deposit: Step
  /** The most the connected wallet can withdraw now; 0 when it is not the operator. */
  withdrawable: bigint
  /**
   * `false` while Base is still being read: every step is then blocked with
   * `READING_BALANCES`, and `operator` and `withdrawable` are placeholders to
   * ignore. Absent once the figures are known.
   */
  known?: false
}

/** The reason on every step of a plan whose figures are not read yet. */
export const READING_BALANCES = 'Reading your balances from Base…'

/** The first step for the Antseed app's deposit while it has no authorized wallet: only the app, which holds the key, can set one. */
export const SET_IN_APP = 'Set this wallet as the authorized wallet in the Antseed app first'

const blocked = (reason: string): Step => ({ state: 'blocked', reason })

export function sameAddress(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && a.toLowerCase() === b.toLowerCase()
}

/** 0x12ab…89ef. Anything too short to shorten is left whole. */
export function shortAddress(address: string): string {
  if (address.length <= 12) return address
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

export function fundingPlan(facts: FundingFacts): FundingPlan {
  const operator = facts.operator === null ? 'unset' : sameAddress(facts.operator, facts.wallet) ? 'this-wallet' : 'another-wallet'
  const withdrawable = operator === 'this-wallet' ? facts.available : 0n

  const gate = !facts.wallet
    ? blocked('Connect a wallet first')
    : facts.walletChainId !== BASE.chainId
      ? blocked('Switch the wallet to Base')
      : null
  if (gate) return { operator, setOperator: gate, approve: gate, deposit: gate, withdrawable: 0n }
  if (facts.known === false) {
    const reading = blocked(READING_BALANCES)
    return { operator: 'unset', setOperator: reading, approve: reading, deposit: reading, withdrawable: 0n, known: false }
  }

  const noGas = facts.walletEth === 0n ? blocked('This wallet has no ETH on Base to pay the network fee') : null

  let setOperator: Step
  if (operator === 'this-wallet') setOperator = { state: 'done' }
  else if (operator === 'another-wallet') {
    setOperator = blocked(`Another wallet (${shortAddress(facts.operator!)}) is the one allowed to withdraw this buyer's funds. Connect that wallet.`)
  } else if (facts.keyElsewhere) setOperator = blocked(SET_IN_APP)
  else setOperator = noGas ?? { state: 'ready' }

  const amountProblem = (): Step | null => {
    if (operator === 'another-wallet') return blocked('Deposits are off: the funds could only be withdrawn by another wallet')
    if (operator === 'unset' && facts.keyElsewhere) return blocked(SET_IN_APP)
    if (operator === 'unset') return blocked('First let this wallet withdraw, so a deposit can always come back')
    if (facts.amount === null) return blocked('Enter an amount in USDC')
    const balance = facts.available + facts.reserved
    if (balance === 0n && facts.amount < facts.minFirstDeposit) return blocked(`The first deposit must be at least ${exact(facts.minFirstDeposit)}`)
    if (balance + facts.amount > facts.creditLimit) return blocked(`This buyer can hold at most ${exact(facts.creditLimit)}`)
    if (facts.walletUsdc < facts.amount) return blocked(`This wallet holds ${exact(facts.walletUsdc)} on Base`)
    return noGas
  }

  const problem = amountProblem()
  if (problem) return { operator, setOperator, approve: problem, deposit: problem, withdrawable }
  const approved = facts.allowance >= facts.amount!
  return {
    operator,
    setOperator,
    approve: approved ? { state: 'done' } : { state: 'ready' },
    deposit: approved ? { state: 'ready' } : blocked('Approve the amount first'),
    withdrawable,
  }
}
