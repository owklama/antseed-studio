import { Check, Copy } from 'lucide-react'
import { useCopied } from '../../ui/useCopied'
import { ClientMark } from './ClientMark'
import type { ClientSetup } from './content'

const SIZES = { md: 'h-10 gap-2 rounded-[10px] px-4', sm: 'h-8 gap-1.5 rounded-lg px-3' } as const

/** The agent's name as a button says it: the two tabs that are for no one product are "your agent". */
function nameOf(client: ClientSetup): string {
  return client.value === 'prompt' || client.value === 'other' ? 'your agent' : client.label
}

/** The main button under a prompt: it copies the prompt, to paste into the chosen agent, and carries that agent's mark. */
export function CopyPrompt({ prompt, client, size = 'md' }: { prompt: string; client: ClientSetup; size?: keyof typeof SIZES }) {
  const [copied, copy] = useCopied()
  return (
    <button
      type="button"
      onClick={() => copy(prompt)}
      className={`inline-flex shrink-0 items-center bg-white text-sm font-medium text-black shadow-[inset_0_-3px_0_rgb(0_0_0/0.22),0_6px_16px_rgb(0_0_0/0.3)] transition-colors hover:bg-white/90 ${SIZES[size]}`}
    >
      {/* The mark and the words keep the room of the longer state, so the button and what sits beside it stay put when it says "Copied". */}
      <span className={`flex shrink-0 items-center justify-center ${size === 'md' ? 'size-[18px]' : 'size-4'}`} aria-hidden="true">
        {copied ? <Check size={size === 'md' ? 18 : 16} /> : client.value === 'cursor' ? <Copy size={size === 'md' ? 16 : 14} /> : <ClientMark client={client.value} size={size === 'md' ? 18 : 16} />}
      </span>
      <span className="grid text-left">
        <span className={`col-start-1 row-start-1 ${copied ? 'invisible' : ''}`}>{`Copy for ${nameOf(client)}`}</span>
        {copied ? <span className="col-start-1 row-start-1">Copied</span> : null}
      </span>
    </button>
  )
}
