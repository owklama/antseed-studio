import './logo.css'
import { useRef, type Ref } from 'react'
import { usePage } from '../../app/page'
import { Ant, type AntPart } from './Ant'
import { prefersReducedMotion } from '../../lib/motion'

/** One step of the walk, in ms. Every part's keyframes begin and end at rest, so a step can end cleanly. */
const STEP = 1100

const turn = (...degrees: number[]) => degrees.map((degree) => ({ transform: `rotate(${degree}deg)` }))

/** What each part does during one step: small movements, opposite limbs against each other, as a walk does. */
const WALK: Record<AntPart, Keyframe[]> = {
  ant: [{ transform: 'translateY(0)' }, { transform: 'translateY(-0.6px)' }, { transform: 'translateY(0)' }],
  'antenna-left': turn(0, -10, 0, 6, 0),
  'antenna-right': turn(0, 6, 0, -10, 0),
  'arm-left': turn(0, 10, 0, -8, 0),
  'arm-right': turn(0, 8, 0, -10, 0),
  'leg-left': turn(0, -9, 0, 10, 0),
  'leg-right': turn(0, -10, 0, 9, 0),
}

/**
 * The studio's mark, and the way back home from anywhere: the ant on a mint
 * tile, the same drawing as the favicon. Under the pointer or keyboard focus
 * it walks gently on the spot; when the pointer leaves it
 * finishes the step it is on and stands still, so nothing snaps. The tile's
 * shimmer and glow are in logo.css.
 */
export function Logo() {
  const parts = useRef(new Map<AntPart, SVGGElement>())
  const walking = useRef<Animation[]>([])

  const partRef =
    (part: AntPart): Ref<SVGGElement> =>
    (node) => {
      if (node) parts.current.set(part, node)
      else parts.current.delete(part)
    }

  const walk = () => {
    if (prefersReducedMotion()) return
    for (const animation of walking.current) animation.cancel()
    walking.current = [...parts.current].map(([part, node]) =>
      node.animate(WALK[part], { duration: STEP, iterations: Infinity, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' }),
    )
  }

  /** Let the step in hand finish, then stop: every part is back at rest at the end of a step. */
  const stand = () => {
    for (const animation of walking.current) {
      const done = animation.effect?.getComputedTiming().currentIteration ?? 0
      animation.effect?.updateTiming({ iterations: done + 1 })
    }
  }

  return (
    <button
      type="button"
      className="logo-tile"
      aria-label="Antseed Studio"
      onClick={() => usePage.getState().goTo('home')}
      onPointerEnter={walk}
      onPointerLeave={stand}
      onFocus={walk}
      onBlur={stand}
    >
      <Ant className="logo-ant" partRef={partRef} />
    </button>
  )
}
