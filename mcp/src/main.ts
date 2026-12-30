/**
 * antseed-studio-mcp            serve an agent over stdio (what an agent's MCP config runs)
 * antseed-studio-mcp wallet     the agent's address, deposit and limits
 * antseed-studio-mcp fund 0x…   the link to fund the agent from your wallet
 * antseed-studio-mcp config     the lines to paste into an agent's MCP config
 * antseed-studio-mcp check      prove the path to a seller from this machine, without paying
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { clientSetups } from '../../src/components/mcp/content.ts'
import { liveBackend } from '../../src/create/liveBackend.ts'
import { reasonOf } from '../../src/lib/errors.ts'
import { amountText } from '../../src/network/usdc.ts'
import { readBuyerAccount } from '../../src/network/wallet.ts'
import { agentAddress, loadAgentKey } from './agentKey.ts'
import { openBudget, readLimits } from './budget.ts'
import { openBuyer } from './buyer.ts'
import { createCuts } from './cuts.ts'
import { createBench } from './ffmpeg.ts'
import { createFinish } from './finish.ts'
import { fundLink } from './funding.ts'
import { fileStore, resolveHome, type Home } from './home.ts'
import { guardedLinkFetch } from './linkFetch.ts'
import { ensureRelay } from './relay.ts'
import { selfCheck } from './selfCheck.ts'
import { createServer } from './server.ts'
import { createStudio, freeName, type Account, type Studio } from './studio.ts'

const ENTRY = fileURLToPath(new URL('../bin/antseed-studio-mcp.mjs', import.meta.url))
const VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version

/** Everything a person should read goes to stderr: stdout carries the protocol and nothing else. */
const log = (line: string) => process.stderr.write(`[antseed-studio] ${line}\n`)

async function accountOf(address: string): Promise<Account> {
  try {
    const { available, reserved, operator } = await readBuyerAccount(address)
    return { address, free: available, held: reserved, operator }
  } catch {
    return { address, free: null, held: null, operator: null }
  }
}

function saver(home: Home) {
  return async (name: string, bytes: Uint8Array): Promise<string> => {
    mkdirSync(home.output, { recursive: true })
    const path = join(home.output, freeName(name, (candidate) => existsSync(join(home.output, candidate))))
    // `wx`: a file that appeared meanwhile is never written over.
    writeFileSync(path, bytes, { flag: 'wx' })
    return path
  }
}

async function serve(home: Home): Promise<void> {
  // Standard output carries the protocol and nothing else: whatever a library prints (the SDK does, with DEBUG set) goes to standard error.
  console.log = console.info = console.debug = (...words: unknown[]) => console.error(...words)
  const key = loadAgentKey(home.path('agent-key'))
  const budget = openBudget(home.path('ledger.json'), readLimits(home.path('config.json')))
  const address = agentAddress(key)
  log(`agent wallet ${address}; results in ${home.output}; limits ${amountText(budget.limits.perJob)} USDC a job, ${amountText(budget.limits.perDay)} USDC a day`)

  let closing: (() => Promise<void>)[] = []
  let opened: Promise<Studio> | null = null
  /** The buyer opens on the first tool call, so an agent can list this server's tools even when the network is not there yet. */
  const studio = (): Promise<Studio> => {
    opened ??= (async () => {
      const relay = await ensureRelay(home.relayUrl, log)
      closing.push(async () => relay.stop())
      if (relay.problem) throw new Error(relay.problem)
      const buyer = await openBuyer(key, home, log, budget.limits.perJob)
      closing.push(() => buyer.close())
      const backend = liveBackend({
        sellers: () => buyer.sellers(),
        connect: (seller) => buyer.connect(seller),
        account: async () => ({ networkReachable: true, freeDepositUsdc: (await accountOf(address)).free }),
        store: fileStore(home.path('state.json')),
        signatures: () => buyer.signatures(),
        // A seller chooses the link and this machine fetches it: not with the plain fetch a browser page is safe with.
        fetchLink: guardedLinkFetch(),
      })
      return createStudio({
        backend,
        budget,
        signedUsdc: () => buyer.signedUsdc(),
        account: () => accountOf(address),
        output: home.output,
        statFile: async (path) => {
          const facts = await stat(path)
          return { isFile: facts.isFile(), size: facts.size }
        },
        readFile: (path) => readFile(path),
        saveFile: saver(home),
      })
    })()
    // A failed start is tried again on the next call instead of being remembered.
    opened.catch(() => {
      opened = null
    })
    return opened
  }

  const lazy = new Proxy({} as Studio, {
    get: (_target, name: keyof Studio) => async (args: never) => ((await studio())[name] as (args: never) => unknown)(args),
  })
  // The local edits run in ffmpeg on this machine: they never wait for the network.
  const bench = createBench({ output: home.output })
  const server = createServer(lazy, { ...createCuts(bench), ...createFinish(bench) }, VERSION)

  let leaving = false
  const leave = async () => {
    if (leaving) return
    leaving = true
    for (const close of closing.reverse()) await close().catch(() => {})
    closing = []
    process.exit(0)
  }
  process.on('SIGINT', () => void leave())
  process.on('SIGTERM', () => void leave())
  // A closed terminal: without this the relay this server started would be left running.
  process.on('SIGHUP', () => void leave())
  // The agent closing its end of the pipe is how a stdio server is told to stop.
  process.stdin.on('close', () => void leave())
  await server.connect(new StdioServerTransport())
}

async function showWallet(home: Home): Promise<void> {
  const address = agentAddress(loadAgentKey(home.path('agent-key')))
  const limits = readLimits(home.path('config.json'))
  const account = await accountOf(address)
  const lines = [
    `Agent wallet      ${address}`,
    account.free === null ? 'Deposit           Base could not be read right now' : `Deposit           ${amountText(account.free)} USDC free${account.held ? `, ${amountText(account.held)} USDC held for payments` : ''}`,
    `Withdrawable by   ${account.operator ?? 'no wallet yet (set when you fund it)'}`,
    `Limits            ${amountText(limits.perJob)} USDC a job, ${amountText(limits.perDay)} USDC a day`,
    `Spent, last 24 h  ${amountText(openBudget(home.path('ledger.json'), limits).spentToday())} USDC`,
    `Key and state     ${home.dir}`,
    `Results           ${home.output}`,
    '',
    'Do not send USDC to the agent wallet: it would not reach the deposit the agent pays from.',
    'To fund it, run "pnpm mcp fund 0xYourWallet" and open the link it prints.',
  ]
  console.log(lines.join('\n'))
}

async function showFundLink(home: Home, wallet: string | undefined): Promise<void> {
  if (!wallet) throw new Error('Give your wallet address: pnpm mcp fund 0xYourWallet')
  const key = loadAgentKey(home.path('agent-key'))
  const account = await readBuyerAccount(agentAddress(key)).catch((cause) => {
    throw new Error(`Base could not be read (${reasonOf(cause)}). The link needs the agent's standing on Base: try again in a moment.`, { cause })
  })
  const link = await fundLink(key, wallet, account, process.env.ANTSEED_STUDIO_URL || 'http://localhost:5173')
  console.log(
    [
      `Open this in the browser that has your wallet, with the studio running (pnpm dev):`,
      '',
      link.url,
      '',
      link.namesWallet ? `It names ${wallet} as the only wallet that can withdraw the agent's deposit, then deposits from it.` : `${wallet} is already the wallet that can withdraw the agent's deposit.`,
    ].join('\n'),
  )
}

function showConfig(): void {
  // The same lines the studio's MCP page shows, with this clone's own path in them.
  console.log(
    clientSetups(ENTRY)
      .filter((setup) => setup.value !== 'prompt')
      .map((setup) => `${setup.label}\n\n${setup.action.copies}`)
      .join('\n\n\n'),
  )
}

const [command = 'serve', argument] = process.argv.slice(2)
try {
  const home = resolveHome()
  if (command === 'serve') await serve(home)
  else if (command === 'wallet') await showWallet(home)
  else if (command === 'fund') await showFundLink(home, argument)
  else if (command === 'config') showConfig()
  else if (command === 'check') process.exit((await selfCheck(home, (line) => console.log(line))) ? 0 : 1)
  else {
    console.error('Usage: antseed-studio-mcp [serve | wallet | fund <wallet address> | config | check]')
    process.exit(2)
  }
} catch (cause) {
  console.error(reasonOf(cause))
  process.exit(1)
}
