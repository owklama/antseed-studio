import { Check, Copy } from 'lucide-react'
import { useCopied } from '../../ui/useCopied'
import { ClientMark } from './ClientMark'
import { Code } from './Code'
import type { ClientSetup } from './content'

/** The chosen agent's setup: the headline, its numbered steps, and one button that copies what the agent needs. */
export function Setup({ client }: { client: ClientSetup }) {
  const [copied, copy] = useCopied()
  const ActionIcon = copied ? Check : Copy
  return (
    <div className="flex min-w-0 flex-col rounded-[20px] border border-white/10 px-6 pt-5 pb-6">
      <h1 id="mcp-title" className="font-display text-[2rem] leading-9 font-bold tracking-[-0.02em] text-white uppercase">
        Make <span className="text-seed">images &amp; videos</span>
        <br />
        from{' '}
        <span className="inline-flex size-8 translate-y-1 items-center justify-center rounded-lg bg-white/8 align-baseline" aria-hidden="true">
          <ClientMark client={client.value} size={22} />
        </span>{' '}
        {client.name}
      </h1>
      <ol className="mt-7 flex flex-col">
        {client.steps.map((step, index) => (
          <li key={step.title} className="relative flex gap-4 pb-6 last:pb-0">
            {index < client.steps.length - 1 ? <span className="absolute top-8 bottom-0 left-4 w-px bg-white/10" aria-hidden="true" /> : null}
            <span className="tnum relative flex size-8 shrink-0 items-center justify-center rounded-full bg-white/8 text-sm font-medium text-white" aria-hidden="true">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <h2 className="text-base leading-6 font-medium text-white">{step.title}</h2>
              <p className="text-sm leading-5 text-ink-3">{step.text}</p>
              {step.code ? (
                <div className="mt-3">
                  <Code label={`Copy step ${index + 1}`} short={step.code.length > 400}>
                    {step.code}
                  </Code>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-7 pl-12">
        <button
          type="button"
          onClick={() => copy(client.action.copies)}
          className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-white px-4 text-sm font-medium text-black shadow-[inset_0_-3px_0_rgb(0_0_0/0.22),0_8px_20px_rgb(0_0_0/0.3)] transition-colors hover:bg-white/90"
        >
          <ActionIcon size={16} aria-hidden="true" />
          {/* The words keep the room of the longer state, so the button does not shrink when it says "Copied". */}
          <span className="grid text-left">
            <span className={`col-start-1 row-start-1 ${copied ? 'invisible' : ''}`}>{client.action.label}</span>
            {copied ? <span className="col-start-1 row-start-1">Copied</span> : null}
          </span>
        </button>
      </div>
    </div>
  )
}
