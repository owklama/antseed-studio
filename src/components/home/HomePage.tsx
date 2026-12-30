import { useLayoutEffect, useRef } from 'react'
import { usePage } from '../../app/page'
import type { ModelFamily } from '../../network/modelFamilies'
import { Banners } from './Banners'
import { CommunityCard } from './CommunityCard'
import { HomeFooter } from './HomeFooter'
import { HowItWorks } from './HowItWorks'
import { ModelGrid } from './ModelGrid'
import { PaymentCard } from './PaymentCard'
import { ToolRow } from './ToolRow'

export interface HomePageProps {
  /** The network's model families, most offered first. Left out, the snapshot the top bar's menus use. */
  families?: readonly ModelFamily[]
  /** Names of families with a usable offer at no charge right now, which wear "Free". Left out, none does. */
  freeFamilies?: ReadonlySet<string>
}

/** How far down the page was when it was last on screen. */
let leftAt = 0

/**
 * The studio's front page: what it does, how it is paid for, which models
 * and tools are on the network. Everything on
 * it is a way into one of the other pages.
 */
export function HomePage({ families, freeFamilies }: HomePageProps) {
  const scroller = useRef<HTMLElement>(null)
  // Back from another page lands where the page was left, not at its top.
  useLayoutEffect(() => {
    if (usePage.getState().byHistory && scroller.current) scroller.current.scrollTop = leftAt
  }, [])
  return (
    // The studio's shell does not scroll; this page does, inside its row.
    <main
      id="home"
      ref={scroller}
      onScroll={(event) => {
        leftAt = event.currentTarget.scrollTop
      }}
      className="scroll-thin min-h-0 overflow-x-hidden overflow-y-auto"
    >
      {/* Stops growing on a very wide screen rather than stretching every picture, and sits in the middle of it. */}
      <div className="mx-auto flex max-w-[112rem] flex-col gap-14 px-4 pt-4 pb-10">
        <Banners />
        <div className="grid grid-cols-[minmax(0,9fr)_minmax(0,11fr)] gap-4">
          <PaymentCard />
          <ModelGrid families={families} freeFamilies={freeFamilies} />
        </div>
        <ToolRow />
        <HowItWorks />
        <CommunityCard />
        <HomeFooter />
      </div>
    </main>
  )
}
