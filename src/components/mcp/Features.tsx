import { Clapperboard, Coins, Image, Scissors, Wallet, type LucideIcon } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { Badge } from '../../ui/Badge'
import { FEATURES, type ClientSetup, type Feature } from './content'
import { CopyPrompt } from './CopyPrompt'

const ICONS: Record<string, LucideIcon> = { image: Image, video: Clapperboard, edit: Scissors, models: Coins, wallet: Wallet }

/** The studio's name where a prompt opens with it, so it can be picked out in the caption. */
const NAMED = 'Antseed Studio'

/** What fills a card: the feature's own picture or film, or an example answer over a dimmed picture. Only the card in the middle plays its film. */
function Picture({ feature, front }: { feature: Feature; front: boolean }) {
  if (feature.picture) {
    return front && feature.picture.film ? (
      <video src={feature.picture.film} poster={feature.picture.still} autoPlay muted loop playsInline className="absolute inset-0 size-full object-cover" />
    ) : (
      <img src={feature.picture.still} alt="" className="absolute inset-0 size-full object-cover" />
    )
  }
  return (
    <>
      {feature.backdrop ? <img src={feature.backdrop} alt="" className="absolute inset-0 size-full scale-110 object-cover opacity-45 blur-xl" /> : null}
      <div className="absolute inset-x-0 top-[14%] flex justify-center px-10">
        <div className="w-full max-w-[36rem] rounded-2xl border border-white/10 bg-bench/85 p-5 shadow-[0_24px_60px_rgb(0_0_0/0.45)]">
          <p className="flex items-center justify-between gap-2">
            <code className="font-mono text-[0.8125rem] font-semibold text-seed">{feature.tool}</code>
            <Badge tone="plain">Example</Badge>
          </p>
          <pre className="mt-3 font-mono text-[0.8125rem] leading-6 whitespace-pre-wrap text-ink">{feature.answer.join('\n')}</pre>
        </div>
      </div>
    </>
  )
}

/**
 * What to ask for, one kind at a time: a row of pills, and under it the
 * features as a row of large cards. The chosen one sits in the middle with a
 * prompt to copy; its neighbours show dimmed at the sides and come to the
 * middle when clicked. The row runs the full width of the window, past the
 * page's column, so a neighbour is cut by the window's edge and nowhere else.
 */
export function Features({ client }: { client: ClientSetup }) {
  const [value, setValue] = useState(FEATURES[0].value)
  const at = Math.max(
    0,
    FEATURES.findIndex((each) => each.value === value),
  )
  const toSetup = () => document.getElementById('mcp-setup')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <section aria-label="What to ask for" className="mx-[calc(50%-50vw)] flex flex-col gap-8 overflow-hidden" style={{ '--card': 'min(64rem, 66vw)', '--gap': '2rem' } as CSSProperties}>
      <div role="tablist" aria-label="What to ask for" className="flex flex-wrap justify-center gap-1.5">
        {FEATURES.map((each) => {
          const Icon = ICONS[each.value] ?? Image
          const chosen = each.value === value
          return (
            <button
              key={each.value}
              type="button"
              role="tab"
              aria-selected={chosen}
              onClick={() => setValue(each.value)}
              className={`inline-flex h-10 items-center gap-2.5 rounded-full pr-4 pl-1.5 text-[0.9375rem] font-medium transition-colors ${chosen ? 'bg-white/10 text-white' : 'text-ink-3 hover:text-ink'}`}
            >
              <span className={`flex size-7 items-center justify-center rounded-full border transition-colors ${chosen ? 'border-white/25 bg-white/10 text-white' : 'border-white/12 bg-white/4 text-ink-2'}`} aria-hidden="true">
                <Icon size={14} />
              </span>
              {each.label}
            </button>
          )
        })}
      </div>
      <ul
        className="ml-[50%] flex w-max gap-(--gap) transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{ transform: `translateX(calc(${-at} * (var(--card) + var(--gap)) - var(--card) / 2))` }}
      >
        {FEATURES.map((feature, index) => {
          const front = index === at
          return (
            <li
              key={feature.value}
              aria-hidden={front ? undefined : true}
              className={`relative aspect-[16/9] w-(--card) shrink-0 overflow-hidden rounded-[20px] bg-panel transition-[opacity,scale] duration-500 motion-reduce:transition-none ${front ? 'ring-1 ring-white/12 ring-inset' : 'scale-[0.94] opacity-30'}`}
            >
              <Picture feature={feature} front={front} />
              {front ? (
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-8 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-8 pt-28 pb-7">
                  <div className="min-w-0">
                    <h2 className="text-2xl leading-8 font-semibold tracking-[-0.4px] text-white">{feature.title}</h2>
                    <p className="mt-2 line-clamp-3 max-w-[38rem] text-[0.9375rem] leading-6 text-white/65">
                      {feature.prompt.includes(NAMED) ? (
                        <>
                          {feature.prompt.slice(0, feature.prompt.indexOf(NAMED))}
                          <span className="font-medium text-seed">{NAMED}</span>
                          {feature.prompt.slice(feature.prompt.indexOf(NAMED) + NAMED.length)}
                        </>
                      ) : (
                        feature.prompt
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <button type="button" onClick={toSetup} className="inline-flex h-10 items-center rounded-[10px] border border-white/15 bg-black/30 px-4 text-sm font-medium text-white backdrop-blur transition-colors hover:bg-black/45">
                      See the setup
                    </button>
                    <CopyPrompt prompt={feature.prompt} client={client} />
                  </div>
                </div>
              ) : (
                <button type="button" tabIndex={-1} aria-label={feature.label} onClick={() => setValue(feature.value)} className="absolute inset-0 cursor-pointer" />
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
