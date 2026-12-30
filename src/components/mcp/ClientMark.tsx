import { Plug, Sparkles, type LucideIcon } from 'lucide-react'
import { AGENT_LOGOS } from '../../assets/agents/agents'
import type { AgentClient } from './content'

const LOGOS: Partial<Record<AgentClient, string>> = AGENT_LOGOS
/** The two tabs that are for no one product have a plain mark. */
const PLAIN: Partial<Record<AgentClient, LucideIcon>> = { prompt: Sparkles, other: Plug }

/** The mark beside an agent's name: the product's own logo where the tab is for one product. The name is always written beside it, so the mark says nothing to a screen reader. */
export function ClientMark({ client, size }: { client: AgentClient; size: number }) {
  const logo = LOGOS[client]
  if (logo) return <img src={logo} alt="" width={size} height={size} className="shrink-0 rounded-[22%] object-contain" />
  const Icon = PLAIN[client] ?? Plug
  return <Icon size={size} aria-hidden="true" className="shrink-0" />
}
