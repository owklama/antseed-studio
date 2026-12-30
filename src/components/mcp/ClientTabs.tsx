import { ClientMark } from './ClientMark'
import type { AgentClient, ClientSetup } from './content'

/** The row of agents under the top bar. The page below is written for the one that is chosen. */
export function ClientTabs({ clients, value, onChange }: { clients: readonly ClientSetup[]; value: AgentClient; onChange: (client: AgentClient) => void }) {
  return (
    // The line runs the full width; the tabs start where the page below does, which is centred on a wide screen.
    <div
      role="tablist"
      aria-label="Your agent"
      className="flex h-14 shrink-0 items-stretch gap-2.5 border-b border-white/6 px-[max(1rem,calc((100%-90rem)/2+1rem))]"
    >
      {clients.map((client) => {
        const chosen = client.value === value
        return (
          <button
            key={client.value}
            type="button"
            role="tab"
            id={`mcp-tab-${client.value}`}
            aria-selected={chosen}
            aria-controls="mcp-setup"
            onClick={() => onChange(client.value)}
            className={`relative inline-flex items-center gap-2 px-2.5 text-[0.9375rem] font-medium transition-colors ${chosen ? 'text-white' : 'text-ink-3 hover:text-ink'}`}
          >
            <ClientMark client={client.value} size={18} />
            {client.label}
            {chosen ? <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-white" aria-hidden="true" /> : null}
          </button>
        )
      })}
    </div>
  )
}
