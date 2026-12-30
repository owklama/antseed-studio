import type { Ref } from 'react'

/** The square the ant is drawn on. */
export const ANT_VIEW = '0 0 32 32'

/** A limb: where it joins the body, and where its tip is. The right side mirrors the left. */
const LIMBS = [
  { part: 'antenna', from: [14.4, 8], to: [10.2, 2.9] },
  { part: 'arm', from: [13.8, 15], to: [6.6, 12.2] },
  { part: 'leg', from: [13.8, 17.6], to: [7.2, 22.6] },
] as const

export type AntPart = 'ant' | `${(typeof LIMBS)[number]['part']}-${'left' | 'right'}`

interface AntProps {
  className?: string
  /** Called with each moving part as it is drawn, for whoever animates them. */
  partRef?: (part: AntPart) => Ref<SVGGElement>
}

/**
 * The studio's ant, seen from above: a head, a body and a tail, two antennae,
 * two arms and two legs. Drawn in the current text colour with thick round
 * strokes so it reads small. Each limb is a group that turns about the point
 * where it joins the body.
 */
export function Ant({ className, partRef }: AntProps) {
  return (
    <svg viewBox={ANT_VIEW} className={className} fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <g ref={partRef?.('ant')} style={{ transformBox: 'view-box', transformOrigin: '16px 17px' }}>
        {LIMBS.flatMap(({ part, from, to }) =>
          (['left', 'right'] as const).map((side) => {
            const x = (value: number) => (side === 'left' ? value : 32 - value)
            return (
              <g
                key={`${part}-${side}`}
                ref={partRef?.(`${part}-${side}`)}
                data-part={`${part}-${side}`}
                style={{ transformBox: 'view-box', transformOrigin: `${x(from[0])}px ${from[1]}px` }}
              >
                <line x1={x(from[0])} y1={from[1]} x2={x(to[0])} y2={to[1]} />
                <circle cx={x(to[0])} cy={to[1]} r="0.75" />
              </g>
            )
          }),
        )}
        <g stroke="none">
          <circle cx="16" cy="9.4" r="3.2" />
          <ellipse cx="16" cy="16.2" rx="2.8" ry="3.1" />
          <ellipse cx="16" cy="24.2" rx="4.1" ry="5" />
        </g>
      </g>
    </svg>
  )
}
