import { useState, useSyncExternalStore } from 'react'
import { AgentFunding } from './AgentFunding'
import { readAgentLink } from './fundingPlan'
import { ClientTabs } from './ClientTabs'
import { clientSetups, isAgentClient, type AgentClient } from './content'
import { Example } from './Example'
import { Features } from './Features'
import { Recipes } from './Recipes'
import { Setup } from './Setup'

const CLIENTS = clientSetups()

function watchHash(listener: () => void): () => void {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

/** What follows the # in the page's address: where a funding link keeps what it carries. */
function useHash(): string {
  return useSyncExternalStore(
    watchHash,
    () => window.location.hash,
    () => '',
  )
}

/** The agent the address names with `?tab=`, or the first one. */
function clientOfAddress(): AgentClient {
  const named = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('tab')
  return isAgentClient(named) ? named : CLIENTS[0].value
}

/**
 * The MCP page: a tab for each agent, and under it how to connect that agent
 * to the studio's local MCP server and what to ask it for. Opened through a
 * funding link, it is also where the agent's deposit is paid in.
 */
export function McpPage() {
  const hash = useHash()
  const link = readAgentLink(hash)
  const [value, setValue] = useState(clientOfAddress)
  const client = CLIENTS.find((each) => each.value === value) ?? CLIENTS[0]

  function choose(next: AgentClient) {
    setValue(next)
    // The tab goes in the address, so a link to the page opens on the same agent.
    const address = new URL(window.location.href)
    address.searchParams.set('tab', next)
    window.history.replaceState(window.history.state, '', address)
  }

  return (
    <main id="mcp" className="scroll-thin flex min-h-0 flex-col overflow-x-hidden overflow-y-auto">
      <ClientTabs clients={CLIENTS} value={client.value} onChange={choose} />
      <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-16 px-4 pt-10 pb-12">
        <section id="mcp-setup" role="tabpanel" aria-labelledby={`mcp-tab-${client.value}`} className="grid grid-cols-2 gap-4">
          <Setup key={client.value} client={client} />
          <Example client={client} />
        </section>
        {link ? <AgentFunding link={link} /> : null}
        <Features client={client} />
        <Recipes client={client} />
      </div>
    </main>
  )
}
