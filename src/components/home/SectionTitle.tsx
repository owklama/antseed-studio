import type { ReactNode } from 'react'

/** The heading over a section of the home page. Its id names the section it heads. */
export function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="font-display text-xl leading-7 font-bold tracking-[-0.02em] text-white uppercase">
      {children}
    </h2>
  )
}
