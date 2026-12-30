import { AudioLines, Frame, Images, Monitor, PenLine, Type, type LucideIcon } from 'lucide-react'
import { brandFor } from '../../assets/brands/brands'
import { BrandMark } from '../../assets/brands/BrandMark'
import { familyBullets, familyLine, type FamilyBullet, type ModelFamily } from '../../network/modelFamilies'

const BULLET_ICONS: Record<FamilyBullet['id'], LucideIcon> = {
  frames: Frame,
  references: Images,
  audio: AudioLines,
  resolution: Monitor,
  text: Type,
  edit: PenLine,
}

/** The surface the menu and its card share. */
export const MENU_SURFACE = 'border border-white/8 bg-[#1c1e21] shadow-[0_24px_60px_rgb(0_0_0/0.5)]'

interface ModelCardProps {
  /** Referred to by the row it describes (aria-describedby). */
  id: string
  family: ModelFamily
}

/** The word on the top bar for the page a family opens. */
const PAGE_WORD: Record<ModelFamily['kind'], string> = { image: 'Image', video: 'Video' }

/**
 * What a model family can do, shown beside the menu while its row is pointed
 * at or focused. Facts from the network's catalog only: no claims about
 * quality, no prices, no sellers.
 */
export function ModelCard({ id, family }: ModelCardProps) {
  const brand = brandFor(family.name)
  return (
    <div id={id} className={`w-[16.5rem] rounded-card p-5 ${MENU_SURFACE}`}>
      {/* The maker's mark where we hold one, and otherwise a monogram of our own. */}
      <span
        className="flex size-10 items-center justify-center rounded-full bg-white/10 font-display text-base font-semibold text-white"
        aria-hidden="true"
      >
        {brand ? <BrandMark brand={brand} className="size-[1.375rem]" /> : family.monogram}
      </span>
      <p className="mt-3 text-[1.1875rem] leading-6 font-semibold text-white">{family.name}</p>
      <p className="mt-1.5 text-sm leading-5 text-[#9a9a9a]">{familyLine(family)}</p>
      <ul className="mt-3 space-y-2">
        {familyBullets(family).map((bullet) => {
          const Icon = BULLET_ICONS[bullet.id]
          return (
            <li key={bullet.id} className="flex items-center gap-2.5 text-sm leading-5 font-medium text-white">
              <Icon size={16} className="shrink-0 text-seed" aria-hidden="true" />
              {bullet.text}
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-[0.8125rem] leading-5 text-[#828282]">
        Opens the {PAGE_WORD[family.kind]} page with this model.
      </p>
    </div>
  )
}
