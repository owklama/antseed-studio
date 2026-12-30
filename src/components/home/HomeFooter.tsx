import { ArrowUpRight } from 'lucide-react'
import { usePage, type Page } from '../../app/page'
import { Ant } from '../chrome/Ant'
import { PageLink } from './PageLink'

const PAGES: readonly { page: Page; label: string }[] = [
  { page: 'image', label: 'Image' },
  { page: 'video', label: 'Video' },
  { page: 'edit', label: 'Studio' },
  { page: 'assets', label: 'Assets' },
  { page: 'mcp', label: 'MCP' },
]

const LINK = 'text-[0.9375rem] leading-6 text-ink-2 transition-colors hover:text-ink'

/**
 * The home page's last word: the mark, what the studio is, the ways in, and
 * the name set very large and fading into the card's floor.
 */
export function HomeFooter() {
  return (
    <footer className="relative isolate overflow-hidden rounded-[28px] border border-white/6 bg-[#131416]">
      {/* A green dawn behind the name. */}
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-80 bg-[radial-gradient(60%_100%_at_50%_100%,rgb(61_255_162/0.16),transparent)]" />
      <div aria-hidden="true" className="absolute inset-x-12 top-0 h-px bg-linear-to-r from-transparent via-seed/50 to-transparent" />

      <div className="flex flex-wrap items-start justify-between gap-x-16 gap-y-8 px-10 pt-10">
        <div className="max-w-sm">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-seed text-on-seed">
              <Ant className="size-8" />
            </span>
            <span className="font-display text-xl font-semibold text-ink">Antseed Studio</span>
          </div>
          <p className="mt-4 text-[0.9375rem] leading-6 text-ink-2">
            Antseed Studio is an open interface to the Antseed network. Files stay in this browser.
          </p>
        </div>

        <div className="flex gap-16">
          <nav aria-label="Pages">
            <p className="mb-3 text-xs leading-4 font-medium tracking-[0.08em] text-ink-3 uppercase">Create</p>
            <ul className="flex flex-col gap-1.5">
              {PAGES.map((each) => (
                <li key={each.page}>
                  <PageLink page={each.page} onOpen={() => usePage.getState().goTo(each.page)} className={LINK}>
                    {each.label}
                  </PageLink>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Antseed">
            <p className="mb-3 text-xs leading-4 font-medium tracking-[0.08em] text-ink-3 uppercase">Network</p>
            <a href="https://antseed.com/" target="_blank" rel="noreferrer" className={`${LINK} inline-flex items-center gap-1`}>
              antseed.com
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </nav>
        </div>
      </div>

      {/* The name, too large to read as text and cut by the card's floor. For the eye only: the name is above. */}
      <p
        aria-hidden="true"
        className="pointer-events-none -mb-[0.06em] bg-linear-to-b from-white/22 to-white/0 bg-clip-text pt-8 text-center font-display text-[clamp(5rem,16vw,15rem)] leading-[0.8] font-bold tracking-[-0.03em] text-transparent uppercase select-none"
      >
        Antseed
      </p>
    </footer>
  )
}
