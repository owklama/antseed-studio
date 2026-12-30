import { Check, Copy } from 'lucide-react'
import { useCopied } from '../../ui/useCopied'

/** Lines to copy: a command or a piece of config, with the copy button at its corner. The text stays selectable. A long one is cut short and fades out. */
export function Code({ children, label, short = false }: { children: string; label: string; short?: boolean }) {
  const [copied, copy] = useCopied()
  const Icon = copied ? Check : Copy
  return (
    <div className="relative overflow-hidden rounded-xl bg-white/4 ring-1 ring-white/8 ring-inset">
      <pre
        className={`py-3 pr-12 pl-4 font-mono text-[0.8125rem] leading-5 break-words whitespace-pre-wrap text-ink ${short ? 'max-h-32 overflow-hidden [mask-image:linear-gradient(#000_55%,transparent)]' : ''}`}
      >
        <code>{children}</code>
      </pre>
      <button
        type="button"
        aria-label={copied ? 'Copied' : label}
        title={copied ? 'Copied' : label}
        onClick={() => copy(children)}
        className={`absolute top-1.5 right-1.5 inline-flex size-8 items-center justify-center rounded-lg bg-white/6 transition-colors hover:bg-white/12 ${copied ? 'text-seed' : 'text-ink-2 hover:text-ink'}`}
      >
        <Icon size={15} aria-hidden="true" />
      </button>
    </div>
  )
}
