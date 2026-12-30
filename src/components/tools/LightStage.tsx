import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import {
  LIGHT_STEP_DEGREES,
  lightFromPoint,
  lightPoint,
  lightWords,
  nudgeLight,
  type Light,
} from './lightDirection'

/** The sphere's radius on screen, and so how far from the middle the light can be dragged. */
const RADIUS_PX = 84

interface LightStageProps {
  light: Light
  onChange: (light: Light) => void
  /** The person's own frame, shown in the middle as the thing being lit. Null while there is none. */
  frame: string | null
}

/**
 * A light on a sphere around the picture. The light is dragged (or moved
 * with the arrow keys) and the picture in the middle is lit from its side, as
 * a hint of the direction, not a result.
 */
export function LightStage({ light, onChange, frame }: LightStageProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const point = lightPoint(light)
  const words = lightWords(light)

  function moveTo(event: PointerEvent<HTMLDivElement>) {
    const stage = stageRef.current
    if (!stage) return
    const box = stage.getBoundingClientRect()
    const x = (event.clientX - (box.left + box.width / 2)) / RADIUS_PX
    const y = (event.clientY - (box.top + box.height / 2)) / RADIUS_PX
    // A flat drag cannot say front or back, so the light stays on the half it is on.
    const next = lightFromPoint(x, y, !point.front)
    if (next.azimuth !== light.azimuth || next.elevation !== light.elevation) onChange(next)
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-LIGHT_STEP_DEGREES, 0],
      ArrowRight: [LIGHT_STEP_DEGREES, 0],
      ArrowUp: [0, LIGHT_STEP_DEGREES],
      ArrowDown: [0, -LIGHT_STEP_DEGREES],
    }
    const step = steps[event.key]
    if (!step) return
    event.preventDefault()
    onChange(nudgeLight(light, step[0], step[1]))
  }

  // Where the light falls on the picture, and the shade on its far side.
  const litX = 50 + point.x * 50
  const litY = 50 + point.y * 50
  const glow = point.front ? 0.6 : 0.3

  return (
    <div
      ref={stageRef}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        moveTo(event)
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) moveTo(event)
      }}
      // `touch-none` so a finger drags the light and does not scroll the column.
      className="relative h-50 cursor-grab touch-none overflow-hidden rounded-ctl bg-white/5 select-none active:cursor-grabbing"
    >
      <svg
        viewBox="-100 -100 200 200"
        className="absolute top-1/2 left-1/2 size-50 -translate-1/2 fill-none stroke-white/10"
        aria-hidden
      >
        <circle r={RADIUS_PX} />
        <ellipse rx={RADIUS_PX} ry={RADIUS_PX / 3} />
        <ellipse rx={RADIUS_PX} ry={(RADIUS_PX * 2) / 3} />
        <ellipse rx={RADIUS_PX / 3} ry={RADIUS_PX} />
        <ellipse rx={(RADIUS_PX * 2) / 3} ry={RADIUS_PX} />
      </svg>

      <div className="absolute top-1/2 left-1/2 z-10 h-15 w-24 -translate-1/2 overflow-hidden rounded-strip border border-white/10 bg-raised">
        {frame ? (
          <img
            src={frame}
            alt=""
            draggable={false}
            className="size-full object-cover"
            style={{ filter: `brightness(${point.front ? 0.8 : 0.5})` }}
          />
        ) : null}
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(circle at ${litX}% ${litY}%, rgb(255 255 255 / ${glow}), transparent 70%), radial-gradient(circle at ${100 - litX}% ${100 - litY}%, rgb(0 0 0 / 0.55), transparent 75%)`,
          }}
        />
      </div>

      <div
        role="slider"
        tabIndex={0}
        aria-label="Light position"
        aria-valuemin={-180}
        aria-valuemax={180}
        aria-valuenow={light.azimuth}
        aria-valuetext={words}
        onKeyDown={onKeyDown}
        // In front of the picture, or behind it and dimmer, as the light is.
        className={`absolute size-6 -translate-1/2 rounded-full bg-paper ring-2 ring-seed transition-[opacity,scale] ${
          point.front ? 'z-20 shadow-[0_0_18px_rgb(255_255_255/0.55)]' : 'z-0 scale-75 opacity-50'
        }`}
        style={{
          left: `calc(50% + ${point.x * RADIUS_PX}px)`,
          top: `calc(50% + ${point.y * RADIUS_PX}px)`,
        }}
      />

      <p className="pointer-events-none absolute bottom-2 left-3 z-20 text-xs leading-4 font-medium text-ink/50" aria-hidden>
        {words}
      </p>
    </div>
  )
}
