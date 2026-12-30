import { useRef } from 'react'
import { openPage } from './actions'
import { BANNERS, type Banner } from './bannerList'
import { Loop } from './Loop'
import { PageLink } from './PageLink'
import { useInView } from './useInView'

function BannerLink({ banner }: { banner: Banner }) {
  const pictureRef = useRef<HTMLSpanElement>(null)
  const inView = useInView(pictureRef)
  return (
    // Under the pointer the whole card, picture and caption, lifts onto a lighter panel.
    <PageLink
      page={banner.page}
      onOpen={() => openPage(banner.page)}
      className="group block rounded-[26px] p-3 pb-4 transition-colors duration-200 hover:bg-white/8 focus-visible:bg-white/8 motion-reduce:transition-none"
    >
      <span
        ref={pictureRef}
        className="relative block aspect-video overflow-hidden rounded-card border border-white/10 bg-well"
      >
        <span className="absolute inset-0">
          <Loop src={banner.clip} poster={banner.poster} playing={inView} loading="eager" />
        </span>
        {/* Darkens the foot of the picture so the title reads on any frame. */}
        <span className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black/75 via-black/25 to-transparent" aria-hidden="true" />
        {/* For the eye: the caption under the picture says the same and more, and names the link. */}
        <span
          aria-hidden="true"
          className="absolute bottom-4 left-5 font-display text-[1.75rem] leading-8 font-bold tracking-[-0.03em] text-white uppercase"
        >
          {banner.title}
        </span>
      </span>
      {/* The size eases down on a narrow window, so the longest caption still fits its card whole. */}
      <span className="mt-3.5 block truncate px-0.5 font-display text-[clamp(0.9375rem,1.36vw,1.0625rem)] leading-6 font-bold tracking-[0.01em] text-white uppercase" title={banner.caption}>
        {banner.caption}
      </span>
    </PageLink>
  )
}

/** The row at the top of the page: one wide picture for each thing the studio does. */
export function Banners() {
  return (
    // The cards carry their own padding for the hover panel, so the row is pulled out by as much to keep the pictures on the page's edges.
    <section aria-label="Start here" className="-mx-3 -mt-3 grid grid-cols-3 gap-1">
      {BANNERS.map((banner) => (
        <BannerLink key={banner.page} banner={banner} />
      ))}
    </section>
  )
}
