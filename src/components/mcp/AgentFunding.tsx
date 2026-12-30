import { useEffect, useState } from 'react'
import { useUi } from '../../app/ui'
import { useLive, walletProvider } from '../../live'
import { shortAddress } from '../../network/funding'
import { amountText, exact, parseAmount } from '../../network/usdc'
import { approveDeposit, depositFor, readBuyerAccount, setOperatorSigned, walletErrorText, withdrawTo, type BuyerAccount, type SentTransaction } from '../../network/wallet'
import { Button } from '../../ui/Button'
import { FundingSteps } from '../chrome/FundingSteps'
import { AmountField, CopyButton, ErrorLine, TxLink } from '../chrome/walletParts'
import { fundingSteps, type FundingStepId } from '../chrome/walletView'
import { SectionTitle } from '../home/SectionTitle'
import { agentFundingPlan, txUrl, type AgentLink } from './fundingPlan'

type Action = FundingStepId | 'withdraw'

const QUICK = ['1.00', '5.00', '10.00'] as const
const ROW = 'flex items-center justify-between gap-4 py-3'
const ROW_LABEL = 'text-sm leading-5 text-ink-2'

/**
 * The agent's deposit, and the three confirmed steps that put money in it
 * from the wallet connected here. Shown when the page is opened through the
 * link `pnpm mcp fund` prints. Nothing is sent on its own: each transaction is
 * one press here and one confirmation in the wallet.
 */
export function AgentFunding({ link }: { link: AgentLink }) {
  const wallet = useLive((s) => s.wallet)
  const [account, setAccount] = useState<BuyerAccount | null>(null)
  const [busy, setBusy] = useState<Action | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [links, setLinks] = useState<Partial<Record<Action, string>>>({})
  const [typed, setTyped] = useState('5.00')

  const unread = (cause: unknown) => setError(`The agent's deposit could not be read from Base (${walletErrorText(cause)})`)
  const read = () => readBuyerAccount(link.agent).then(setAccount, unread)
  useEffect(() => {
    let showing = true
    readBuyerAccount(link.agent).then(
      (found) => showing && setAccount(found),
      (cause: unknown) => showing && setError(`The agent's deposit could not be read from Base (${walletErrorText(cause)})`),
    )
    return () => {
      showing = false
    }
  }, [link.agent])

  const connected = wallet.status === 'connected' && wallet.address !== null
  const amount = parseAmount(typed)
  const plan = agentFundingPlan({ link, account, wallet, amount })
  const steps = fundingSteps({ plan, amount, wallet: wallet.address, busy: busy === 'withdraw' ? null : busy, links }).map((step) =>
    step.id === 'deposit' ? { ...step, note: 'Moves it into the deposit the agent pays sellers from.' } : step,
  )

  /** One transaction: the wallet confirms it, then both sides are read again from Base. */
  const send = async (action: Action, transaction: (address: string) => Promise<SentTransaction>) => {
    if (busy || !wallet.address) return
    setBusy(action)
    setError(null)
    try {
      const sent = await transaction(wallet.address)
      setLinks((made) => ({ ...made, [action]: txUrl(sent.hash) }))
    } catch (cause) {
      setError(walletErrorText(cause))
    } finally {
      await Promise.all([read(), useLive.getState().refresh()])
      setBusy(null)
    }
  }

  const run = (id: FundingStepId) => {
    if (id === 'set-operator') {
      const grant = link.grant
      if (!grant) return
      return void send(id, async (address) => setOperatorSigned(link.agent, address, grant.nonce, grant.signature, await walletProvider()))
    }
    if (amount === null) return
    if (id === 'approve') return void send(id, async (address) => approveDeposit(address, amount, await walletProvider()))
    void send(id, async (address) => depositFor(link.agent, address, amount, await walletProvider()))
  }

  const withdrawable = plan.known === false ? 0n : plan.withdrawable

  return (
    <section aria-labelledby="mcp-fund-title">
      <SectionTitle id="mcp-fund-title">Fund your agent</SectionTitle>
      <div className="mt-4 grid grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-4">
        <div className="flex flex-col rounded-[20px] bg-white/5 px-6 pt-5 pb-6">
          <p className="text-xs leading-4 font-medium tracking-[0.04em] text-ink-3 uppercase">Free to spend</p>
          <p className="tnum mt-1 font-display text-[2.5rem] leading-[3rem] font-bold tracking-[-0.03em] text-white">{account ? exact(account.available) : '–'}</p>
          <dl className="mt-4 divide-y divide-white/6 border-t border-white/6">
            <div className={ROW}>
              <dt className={ROW_LABEL}>Agent</dt>
              <dd className="flex items-center gap-2 font-mono text-sm text-ink">
                <span title={link.agent}>{shortAddress(link.agent)}</span>
                <CopyButton value={link.agent} label="Copy the agent's address" />
              </dd>
            </div>
            <div className={ROW}>
              <dt className={ROW_LABEL}>Held for payments in progress</dt>
              <dd className="tnum text-sm text-ink">{account ? exact(account.reserved) : '–'}</dd>
            </div>
            <div className={ROW}>
              <dt className={ROW_LABEL}>Can be withdrawn by</dt>
              <dd className="font-mono text-sm text-ink" title={account?.operator ?? undefined}>
                {account ? (account.operator ? shortAddress(account.operator) : 'No wallet yet') : '–'}
              </dd>
            </div>
          </dl>
          {withdrawable > 0n ? (
            <div className="mt-auto flex items-center gap-3 pt-5">
              <Button variant="secondary" shape="pill" disabled={busy !== null} onClick={() => void send('withdraw', async (address) => withdrawTo(link.agent, address, withdrawable, await walletProvider()))}>
                {busy === 'withdraw' ? 'Confirm in your wallet…' : `Withdraw ${exact(withdrawable)}`}
              </Button>
              {links.withdraw ? <TxLink href={links.withdraw}>Withdrawn</TxLink> : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 rounded-[20px] bg-white/5 p-5">
          <AmountField
            label="Amount to add"
            value={typed}
            onChange={setTyped}
            hint={typed.trim() !== '' && amount === null ? 'Type an amount such as 1 or 2.50.' : null}
            disabled={busy !== null}
            quick={QUICK}
            balance={connected ? { label: 'Balance', amount: wallet.usdc === null ? null : amountText(wallet.usdc) } : undefined}
          />
          {!connected ? (
            <Button variant="primary" shape="pill" size="lg" onClick={() => useUi.getState().requestConnect()}>
              Connect wallet
            </Button>
          ) : !wallet.onBase ? (
            <Button variant="primary" shape="pill" size="lg" onClick={() => void useLive.getState().switchToBase()}>
              Switch to Base
            </Button>
          ) : (
            <FundingSteps steps={steps} locked={busy !== null} onStep={run} />
          )}
          {error ? <ErrorLine text={error} onDismiss={() => setError(null)} /> : null}
        </div>
      </div>
    </section>
  )
}
