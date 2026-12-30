import { Check } from 'lucide-react'
import { Badge } from '../../ui/Badge'
import { ClientMark } from './ClientMark'
import { EXAMPLE, type ClientSetup } from './content'

/** One request, start to finish, as it looks in the chosen agent: what was asked, the tools it called, what came back and the file it saved. */
export function Example({ client }: { client: ClientSetup }) {
  return (
    <figure className="flex min-w-0 flex-col overflow-hidden rounded-[20px] bg-[radial-gradient(90%_70%_at_100%_0%,rgb(61_255_162/0.16),transparent_60%),linear-gradient(160deg,#1b2420,#0f1412)] p-6">
      <div className="m-auto flex w-full max-w-[34rem] flex-col overflow-hidden rounded-2xl border border-white/8 bg-panel shadow-[0_24px_60px_rgb(0_0_0/0.45)]">
        <figcaption className="flex h-11 items-center gap-2 border-b border-white/6 px-4 text-[0.8125rem] font-medium text-ink-2">
          <ClientMark client={client.value} size={16} />
          {client.label}
          <Badge tone="plain" className="ml-auto">
            Example
          </Badge>
        </figcaption>
        <ol className="flex flex-col gap-3 p-4">
          {EXAMPLE.map((turn) =>
            turn.who === 'tool' ? (
              <li key={turn.name} className="rounded-xl bg-white/4 px-3.5 py-2.5 font-mono text-[0.8125rem] leading-5">
                <p className="flex items-center gap-2">
                  <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-seed text-on-seed" aria-hidden="true">
                    <Check size={11} strokeWidth={3} />
                  </span>
                  <span className="font-semibold text-seed">{turn.name}</span>
                  <span className="truncate text-ink-3">{turn.asks}</span>
                </p>
                <p className="mt-1 pl-6 break-words text-ink">{turn.answers}</p>
              </li>
            ) : (
              <li key={turn.text} className={turn.who === 'you' ? 'ml-10 self-end rounded-2xl rounded-br-md bg-raised px-4 py-2.5' : 'mr-10 self-start rounded-2xl rounded-bl-md bg-seed/12 px-4 py-2.5'}>
                <p className="sr-only">{turn.who === 'you' ? 'You' : 'Agent'}</p>
                <p className="text-[0.9375rem] leading-6 text-ink">{turn.text}</p>
              </li>
            ),
          )}
          <li className="mr-10 w-56 self-start overflow-hidden rounded-xl">
            <img src="/demo/home/video.jpg" alt="The clip the agent saved" className="aspect-video w-full object-cover" />
          </li>
        </ol>
      </div>
    </figure>
  )
}
