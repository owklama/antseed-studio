import { brandFor } from '../../assets/brands/brands'
import { BrandMark } from '../../assets/brands/BrandMark'
import type { ModelFamily } from '../../network/modelFamilies'
import { NETWORK_FAMILIES } from '../chrome/networkFamilies'
import { openPage } from './actions'
import { familyBadge, familyFact, pickFamilies } from './facts'
import { PageLink } from './PageLink'
import { Badge } from '../../ui/Badge'

interface ModelGridProps {
  /** The network's families, most offered first. The snapshot the menus use, until the catalog is read live. */
  families?: readonly ModelFamily[]
  /** Names of families with a usable offer at no charge right now. None unless the caller knows of one. */
  freeFamilies?: ReadonlySet<string>
}

function ModelLink({ family, badge }: { family: ModelFamily; badge: string | null }) {
  const brand = brandFor(family.name)
  return (
    <PageLink
      page={family.kind}
      onOpen={() => openPage(family.kind, family.name)}
      className="group flex min-h-[6.125rem] min-w-0 flex-col justify-between rounded-card border border-white/8 bg-white/5 p-3 transition-colors hover:bg-white/10 focus-visible:bg-white/10"
    >
      <span className="flex items-start justify-between gap-2">
        {/* The maker's mark where we hold one, and otherwise a monogram of our own. */}
        <span
          aria-hidden="true"
          className="flex size-7 shrink-0 items-center justify-center rounded-strip bg-white/10 font-display text-xs font-semibold text-white transition-colors group-hover:text-seed group-focus-visible:text-seed"
        >
          {brand ? <BrandMark brand={brand} className="size-4" /> : family.monogram}
        </span>
        {badge ? (
          <Badge tone={badge === 'Free' ? 'seed' : 'quiet'}>{badge}</Badge>
        ) : null}
      </span>
      <span className="mt-2 block min-w-0">
        <span className="block truncate text-[0.9375rem] leading-5 font-semibold text-white">{family.name}</span>
        <span className="block truncate text-[0.8125rem] leading-[1.125rem] text-[#8a8a8a]">{familyFact(family)}</span>
      </span>
    </PageLink>
  )
}

/**
 * Six models the network offers, three for video over three for images, each
 * a way into its page with that model chosen. Facts from the catalog only: no
 * prices, no sellers, no praise.
 */
export function ModelGrid({ families = NETWORK_FAMILIES, freeFamilies }: ModelGridProps) {
  return (
    <section aria-label="Models on the network" className="grid min-w-0 auto-rows-fr grid-cols-3 gap-3">
      {pickFamilies(families).map((family) => (
        <ModelLink key={`${family.kind}:${family.name}`} family={family} badge={familyBadge(family, freeFamilies)} />
      ))}
    </section>
  )
}
