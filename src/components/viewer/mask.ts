import type { MaskStroke } from '../../studio/types'

/*
  The geometry and drawing of the painted mask, kept apart from the component
  so they can be tested without a canvas. Everything about a stroke is a
  fraction of the picture, so the same strokes draw the same mask at any size.
*/

/** Pointer moves shorter than this, as a fraction of the picture's width, do not add a point. */
export const MIN_POINT_STEP = 0.004

interface Box {
  left: number
  top: number
  width: number
  height: number
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/**
 * Where a pointer is on the picture: x and y, each 0 to 1 from its top-left
 * corner. A pointer outside the picture is brought to its nearest edge, so a
 * stroke that leaves the picture runs along the edge instead of stopping.
 */
export function pointOnPicture(clientX: number, clientY: number, box: Box): [number, number] {
  if (box.width <= 0 || box.height <= 0) return [0, 0]
  return [clamp01((clientX - box.left) / box.width), clamp01((clientY - box.top) / box.height)]
}

/**
 * Whether a new point is far enough from the stroke's last one to be worth
 * keeping. `aspect` is the picture's width over its height: y runs 0 to 1
 * over a shorter side, so it is scaled to compare like with like.
 */
export function movedEnough(points: readonly number[], x: number, y: number, aspect: number): boolean {
  if (points.length < 2) return true
  const dx = x - points[points.length - 2]
  const dy = (y - points[points.length - 1]) / aspect
  return Math.hypot(dx, dy) >= MIN_POINT_STEP
}

/** The canvas's size in device pixels for a box in CSS pixels, so the paint is sharp on dense screens. */
export function backingSize(cssWidth: number, cssHeight: number, pixelRatio: number): { width: number; height: number } {
  const ratio = pixelRatio > 0 ? pixelRatio : 1
  return { width: Math.max(1, Math.round(cssWidth * ratio)), height: Math.max(1, Math.round(cssHeight * ratio)) }
}

/** The part of a 2D canvas context the mask is drawn with. */
export interface MaskContext {
  globalCompositeOperation: string
  lineCap: string
  lineJoin: string
  lineWidth: number
  strokeStyle: unknown
  clearRect(x: number, y: number, width: number, height: number): void
  beginPath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  stroke(): void
}

/**
 * Draw the mask from nothing: every stroke in the order it was made, on a
 * canvas `width` by `height` pixels. Order matters because an eraser stroke
 * removes only the paint that was under it when it was made; paint added
 * afterwards goes over the erased place again.
 *
 * The paint is one solid colour. The canvas element is given its transparency
 * as a whole, so strokes that overlap do not add up to a darker patch.
 */
export function replayMask(
  context: MaskContext,
  strokes: readonly MaskStroke[],
  width: number,
  height: number,
  color: string,
): void {
  context.globalCompositeOperation = 'source-over'
  context.clearRect(0, 0, width, height)
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.strokeStyle = color

  for (const stroke of strokes) {
    const { points } = stroke
    if (points.length < 2) continue
    context.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over'
    context.lineWidth = stroke.size * width
    context.beginPath()
    context.moveTo(points[0] * width, points[1] * height)
    // A single point still ends in a line to itself: with round caps that draws the dab a click should leave.
    if (points.length === 2) context.lineTo(points[0] * width, points[1] * height)
    for (let i = 2; i + 1 < points.length; i += 2) {
      context.lineTo(points[i] * width, points[i + 1] * height)
    }
    context.stroke()
  }

  // Leave the context as it was found, in case anything else draws with it.
  context.globalCompositeOperation = 'source-over'
}
