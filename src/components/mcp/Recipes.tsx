import { Clapperboard, Coins, Image, LayoutGrid, Scissors, Search, SlidersHorizontal, WandSparkles, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '../../ui/Badge'
import { SectionTitle } from '../home/SectionTitle'
import { RECIPE_GROUPS, type ClientSetup, type Recipe } from './content'
import { CopyPrompt } from './CopyPrompt'

const ICONS: Record<string, LucideIcon> = { all: LayoutGrid, pictures: Image, video: Clapperboard, editing: WandSparkles, cutting: Scissors, finishing: SlidersHorizontal, money: Coins }

/** What pictures a prompt: a sample from the studio, whose film plays under the pointer, or an example answer. */
function Sample({ recipe }: { recipe: Recipe }) {
  if (!recipe.picture) {
    return (
      <div className="flex size-full flex-col justify-center gap-2 bg-[radial-gradient(90%_80%_at_0%_0%,rgb(61_255_162/0.14),transparent_60%)] px-6">
        <p className="flex items-center justify-between gap-2">
          <code className="font-mono text-xs font-semibold text-seed">{recipe.tools[0]}</code>
          <Badge tone="plain">Example</Badge>
        </p>
        <pre className="font-mono text-xs leading-5 whitespace-pre-wrap text-ink">{recipe.answer.join('\n')}</pre>
      </div>
    )
  }
  const { still, film } = recipe.picture
  return film ? (
    <video
      src={film}
      poster={still}
      muted
      loop
      playsInline
      preload="none"
      onPointerEnter={(event) => void event.currentTarget.play().catch(() => {})}
      onPointerLeave={(event) => event.currentTarget.pause()}
      className="size-full object-cover"
    />
  ) : (
    <img src={still} alt="" loading="lazy" className="size-full object-cover" />
  )
}

/** Prompts to copy and try, by what they are for: a search and a list of kinds at the side, the prompts as picture cards in a grid. */
export function Recipes({ client }: { client: ClientSetup }) {
  const [kind, setKind] = useState<string>('all')
  const [query, setQuery] = useState('')
  const words = query.trim().toLowerCase()
  const groups = RECIPE_GROUPS.filter((group) => kind === 'all' || group.value === kind)
    .map((group) => ({ ...group, recipes: group.recipes.filter((recipe) => !words || `${recipe.title} ${recipe.prompt} ${recipe.tools.join(' ')}`.toLowerCase().includes(words)) }))
    .filter((group) => group.recipes.length > 0)
  const kinds = [{ value: 'all', label: 'All prompts' }, ...RECIPE_GROUPS.map((group) => ({ value: group.value, label: group.label }))]
  return (
    <section aria-labelledby="mcp-recipes-title">
      <SectionTitle id="mcp-recipes-title">Prompts to try</SectionTitle>
      <div className="mt-6 grid grid-cols-[14rem_minmax(0,1fr)] items-start gap-8">
        <nav aria-label="Kinds of prompt" className="sticky top-4 flex flex-col gap-1.5">
          <label className="flex h-[34px] items-center gap-2.5 rounded-[10px] bg-white/10 px-2.5 text-white/50 focus-within:ring-1 focus-within:ring-white/25">
            <Search size={16} aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search prompts" aria-label="Search prompts" className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/50" />
          </label>
          <ul className="flex flex-col gap-0.5">
            {kinds.map((each) => {
              const Icon = ICONS[each.value] ?? LayoutGrid
              return (
                <li key={each.value}>
                  <button
                    type="button"
                    aria-pressed={each.value === kind}
                    onClick={() => setKind(each.value)}
                    className={`flex h-[38px] w-full items-center gap-2.5 rounded-[10px] pr-2.5 pl-1.5 text-sm font-medium text-white transition-colors ${each.value === kind ? 'bg-white/10' : 'hover:bg-white/5'}`}
                  >
                    <span className="flex size-[26px] items-center justify-center rounded-md bg-white/5" aria-hidden="true">
                      <Icon size={14} />
                    </span>
                    {each.label}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
        <div className="flex min-w-0 flex-col gap-16">
          {groups.length === 0 ? <p className="rounded-xl bg-white/5 px-5 py-10 text-center text-sm text-ink-2">No prompt matches “{query.trim()}”</p> : null}
          {groups.map((group, index) => (
            <div key={group.value} className="flex flex-col gap-6">
              {/* The first group starts level with the search field, so its name is for screen readers only. */}
              <h3 className={index === 0 ? 'sr-only' : 'text-xl leading-6 font-semibold text-white'}>{group.label}</h3>
              <ul className="grid grid-cols-3 gap-x-5 gap-y-10">
                {group.recipes.map((recipe) => (
                  <li key={recipe.title} className="flex min-w-0 flex-col">
                    <div className="aspect-[16/9] overflow-hidden rounded-xl bg-white/6">
                      <Sample recipe={recipe} />
                    </div>
                    <div className="flex flex-col px-1.5">
                      <h4 className="mt-3 text-base leading-[22px] font-semibold text-white">{recipe.title}</h4>
                      <div className="relative mt-2 h-[90px]">
                        <p className="font-mono text-xs leading-[18px] text-white/50 [mask-image:linear-gradient(#000_20%,transparent_72%)]">{recipe.prompt}</p>
                        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2">
                          <CopyPrompt prompt={recipe.prompt} client={client} size="sm" />
                          <span className="inline-flex h-8 min-w-0 items-center rounded-lg bg-white/10 px-3 font-mono text-xs text-white">
                            <span className="truncate">{recipe.tools.join(' · ')}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
