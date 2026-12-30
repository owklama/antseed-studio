/**
 * The spending limits. The agent's deposit is the hard ceiling: nothing can
 * be paid that is not in it. These two sit under it, and no tool can change
 * them: they are read from a file and the environment, which only the person
 * running the server writes.
 *
 * - `perJob`: a request quoted above it is refused before anything is sent.
 * - `perDay`: a request that would take the last 24 hours above it is refused
 *   the same way.
 *
 * What counts toward the day is what the agent's key signed away, where that
 * is more than the quote: a seller can claim what was signed whatever it
 * answered, so its answer is not what decides what a request cost.
 */
import { MAX_GENERATION_USDC } from '../../src/network/config.ts'
import { amountText, parseAmount } from '../../src/network/usdc.ts'
import { readJson, writeWhole } from './home.ts'

export interface Limits {
  /** USDC base units. */
  perJob: bigint
  perDay: bigint
}

/** 1.00 a job, the price up to which a video that fails at the seller costs nothing; 5.00 a day. */
export const DEFAULT_LIMITS: Limits = { perJob: 1_000_000n, perDay: 5_000_000n }

const DAY_MS = 24 * 60 * 60 * 1000

export interface Spend {
  /**
   * An id made here, never one a seller chose: a seller that reused a job id
   * could otherwise have a later failure take back an earlier, charged spend.
   */
  id: string
  at: number
  /** USDC base units, as text. */
  usdc: string
  what: string
  /**
   * True once the money is known to have moved, or may have: the row then
   * stays for its 24 hours whatever happens. False while the request is out
   * or a video is being made. A ledger written before rows were settled has
   * no such field; its rows are named by the seller's job id.
   */
  settled?: boolean
}

function amount(text: unknown, name: string): bigint | null {
  if (text === undefined || text === null || text === '') return null
  const parsed = parseAmount(String(text))
  if (parsed === null) throw new Error(`${name} must be an amount in USDC such as 1.00, not "${String(text)}"`)
  return parsed
}

/**
 * The limits in force: the environment first, then `config.json`, then the
 * defaults. One job can never be allowed more than the studio itself allows
 * for one generation.
 */
export function readLimits(configPath: string, env: Record<string, string | undefined> = process.env): Limits {
  const file = readJson<{ maxPerJobUsdc?: unknown; maxPerDayUsdc?: unknown }>(configPath, {})
  const perJob = amount(env.ANTSEED_MAX_JOB_USDC, 'ANTSEED_MAX_JOB_USDC') ?? amount(file.maxPerJobUsdc, 'maxPerJobUsdc') ?? DEFAULT_LIMITS.perJob
  const perDay = amount(env.ANTSEED_MAX_DAY_USDC, 'ANTSEED_MAX_DAY_USDC') ?? amount(file.maxPerDayUsdc, 'maxPerDayUsdc') ?? DEFAULT_LIMITS.perDay
  return { perJob: perJob > MAX_GENERATION_USDC ? MAX_GENERATION_USDC : perJob, perDay }
}

export interface Budget {
  limits: Limits
  /** Spent in the last 24 hours. */
  spentToday(): bigint
  /** Why `usdc` more may not be spent now, or null when it may. */
  refusal(usdc: bigint): string | null
  /**
   * Counts a spend from now on, before the request for it leaves. Checking the
   * limit and reserving happen without a pause between them, so requests made
   * side by side cannot each pass a limit only one of them fits under. The
   * same id again changes the amount, for a seller that accepted at another price.
   */
  reserve(spend: Pick<Spend, 'id' | 'what'> & { usdc: bigint }): void
  /** Marks a reserved spend as charged: it can no longer be released. `changes` corrects what it was reserved as. */
  settle(id: string, changes?: { usdc?: bigint; what?: string }): void
  /** True when the spend is still counted and was settled. */
  settled(id: string): boolean
  /** What the spend is counted as, or null when no spend is under this id. */
  amount(id: string): bigint | null
  /**
   * Takes back a reserved spend that turned out not to be charged (a request
   * that was refused, a video that failed). A settled spend is left alone.
   * `formerId` is the seller's job id, for a video started before rows had ids
   * of their own: only a row from such a ledger is found by it.
   */
  release(id: string, formerId?: string): void
}

export function openBudget(ledgerPath: string, limits: Limits, now: () => number = Date.now): Budget {
  const recent = (): Spend[] => readJson<Spend[]>(ledgerPath, []).filter((spend) => now() - spend.at < DAY_MS)
  const save = (spends: Spend[]) => writeWhole(ledgerPath, `${JSON.stringify(spends, null, 2)}\n`)
  const spentToday = () => recent().reduce((sum, spend) => sum + BigInt(spend.usdc), 0n)
  return {
    limits,
    spentToday,
    refusal(usdc) {
      if (usdc > limits.perJob) {
        return `This costs ${amountText(usdc)} USDC, above the limit of ${amountText(limits.perJob)} USDC for one job. Nothing was sent. The limit is set by the person who runs this server, not by a tool.`
      }
      const spent = spentToday()
      if (spent + usdc > limits.perDay) {
        return `This costs ${amountText(usdc)} USDC and ${amountText(spent)} of the ${amountText(limits.perDay)} USDC daily limit is already spent. Nothing was sent. The limit is set by the person who runs this server, not by a tool.`
      }
      return null
    },
    reserve(spend) {
      const others = recent().filter((each) => !(each.id === spend.id && each.settled === false))
      save([...others, { id: spend.id, at: now(), usdc: spend.usdc.toString(), what: spend.what, settled: false }])
    },
    settle(id, changes = {}) {
      save(
        recent().map((spend) =>
          spend.id === id && spend.settled === false
            ? { ...spend, ...(changes.usdc !== undefined ? { usdc: changes.usdc.toString() } : {}), ...(changes.what !== undefined ? { what: changes.what } : {}), settled: true }
            : spend,
        ),
      )
    },
    settled(id) {
      return recent().some((spend) => spend.id === id && spend.settled === true)
    },
    amount(id) {
      const spend = recent().find((each) => each.id === id)
      return spend ? BigInt(spend.usdc) : null
    },
    release(id, formerId) {
      const all = recent()
      const own = all.filter((spend) => !(spend.id === id && spend.settled === false))
      // Nothing under our own id: the job may come from a ledger that named it by the seller's id.
      const kept = own.length < all.length || formerId === undefined ? own : all.filter((spend) => !(spend.id === formerId && spend.settled === undefined))
      if (kept.length < all.length) save(kept)
    },
  }
}
