import { describe, expect, it } from 'vitest'
import type { MaskStroke } from '../../studio/types'
import { MIN_POINT_STEP, backingSize, movedEnough, pointOnPicture, replayMask, type MaskContext } from './mask'

const BOX = { left: 100, top: 50, width: 800, height: 450 }

describe('pointOnPicture', () => {
  it('measures from the top-left corner of the picture, as fractions of its sides', () => {
    expect(pointOnPicture(100, 50, BOX)).toEqual([0, 0])
    expect(pointOnPicture(500, 275, BOX)).toEqual([0.5, 0.5])
    expect(pointOnPicture(900, 500, BOX)).toEqual([1, 1])
  })

  it('brings a pointer outside the picture to its nearest edge', () => {
    expect(pointOnPicture(0, 275, BOX)).toEqual([0, 0.5])
    expect(pointOnPicture(2000, -40, BOX)).toEqual([1, 0])
    expect(pointOnPicture(500, 9000, BOX)).toEqual([0.5, 1])
  })

  it('does not divide by a picture that has no size yet', () => {
    expect(pointOnPicture(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual([0, 0])
  })
})

describe('movedEnough', () => {
  const aspect = 16 / 9

  it('always takes the first point', () => {
    expect(movedEnough([], 0.5, 0.5, aspect)).toBe(true)
  })

  it('skips a move shorter than the step and keeps one at least as long', () => {
    expect(movedEnough([0.5, 0.5], 0.5 + MIN_POINT_STEP / 2, 0.5, aspect)).toBe(false)
    expect(movedEnough([0.5, 0.5], 0.5 + MIN_POINT_STEP, 0.5, aspect)).toBe(true)
  })

  it('measures against the last point of the stroke, not the first', () => {
    expect(movedEnough([0.1, 0.1, 0.5, 0.5], 0.5001, 0.5, aspect)).toBe(false)
    expect(movedEnough([0.5, 0.5, 0.1, 0.1], 0.5, 0.5, aspect)).toBe(true)
  })

  it('counts vertical moves in the same units as horizontal ones', () => {
    // On a 16:9 picture the height is 9/16 of the width, so the same fraction of y is a shorter move.
    const sameDistanceInY = MIN_POINT_STEP * aspect
    expect(movedEnough([0.5, 0.5], 0.5, 0.5 + MIN_POINT_STEP, aspect)).toBe(false)
    expect(movedEnough([0.5, 0.5], 0.5, 0.5 + sameDistanceInY * 0.99, aspect)).toBe(false)
    expect(movedEnough([0.5, 0.5], 0.5, 0.5 + sameDistanceInY * 1.01, aspect)).toBe(true)
  })
})

describe('backingSize', () => {
  it('scales by the device pixel ratio and rounds to whole pixels', () => {
    expect(backingSize(800, 450, 2)).toEqual({ width: 1600, height: 900 })
    expect(backingSize(333.4, 187.6, 1.5)).toEqual({ width: 500, height: 281 })
  })

  it('never asks for an empty canvas or trusts a missing ratio', () => {
    expect(backingSize(0, 0, 2)).toEqual({ width: 1, height: 1 })
    expect(backingSize(800, 450, 0)).toEqual({ width: 800, height: 450 })
  })
})

/** A stand-in context that writes down what was asked of it, with the settings in force at each stroke. */
function recorder() {
  const calls: string[] = []
  const context: MaskContext = {
    globalCompositeOperation: 'source-over',
    lineCap: 'butt',
    lineJoin: 'miter',
    lineWidth: 1,
    strokeStyle: '#000',
    clearRect: (x, y, w, h) => calls.push(`clear ${x},${y} ${w}x${h} ${context.globalCompositeOperation}`),
    beginPath: () => calls.push('begin'),
    moveTo: (x, y) => calls.push(`move ${x},${y}`),
    lineTo: (x, y) => calls.push(`line ${x},${y}`),
    stroke: () =>
      calls.push(
        `stroke ${context.globalCompositeOperation} ${context.lineWidth} ${context.lineCap} ${context.lineJoin} ${String(context.strokeStyle)}`,
      ),
  }
  return { context, calls }
}

const paint = (points: number[], size = 0.1): MaskStroke => ({ erase: false, size, points })
const erase = (points: number[], size = 0.1): MaskStroke => ({ erase: true, size, points })

describe('replayMask', () => {
  it('clears the canvas and draws nothing for an empty mask', () => {
    const { context, calls } = recorder()
    context.globalCompositeOperation = 'destination-out'
    replayMask(context, [], 800, 450, 'mint')
    // Cleared in the normal mode, whatever the context was left in.
    expect(calls).toEqual(['clear 0,0 800x450 source-over'])
  })

  it('draws a stroke through its points in canvas pixels, with round ends and joins', () => {
    const { context, calls } = recorder()
    replayMask(context, [paint([0, 0, 0.5, 0.5, 1, 0.2], 0.1)], 800, 450, 'mint')
    expect(calls).toEqual([
      'clear 0,0 800x450 source-over',
      'begin',
      'move 0,0',
      'line 400,225',
      'line 800,90',
      'stroke source-over 80 round round mint',
    ])
  })

  it('makes the line as wide as the brush was against the picture, at any canvas size', () => {
    const small = recorder()
    const large = recorder()
    const strokes = [paint([0.2, 0.2, 0.4, 0.4], 0.05)]
    replayMask(small.context, strokes, 400, 225, 'mint')
    replayMask(large.context, strokes, 1600, 900, 'mint')
    expect(small.calls.at(-1)).toContain(' 20 ')
    expect(large.calls.at(-1)).toContain(' 80 ')
  })

  it('leaves a dab for a click without a drag', () => {
    const { context, calls } = recorder()
    replayMask(context, [paint([0.5, 0.5])], 800, 450, 'mint')
    expect(calls.slice(1)).toEqual(['begin', 'move 400,225', 'line 400,225', 'stroke source-over 80 round round mint'])
  })

  it('replays in order, so the eraser removes only what was painted before it', () => {
    const { context, calls } = recorder()
    replayMask(context, [paint([0, 0, 1, 1]), erase([0.5, 0, 0.5, 1]), paint([0, 1, 1, 0])], 100, 100, 'mint')
    expect(calls.filter((call) => call.startsWith('stroke')).map((call) => call.split(' ')[1])).toEqual([
      'source-over',
      'destination-out',
      'source-over',
    ])
    expect(context.globalCompositeOperation).toBe('source-over')
  })

  it('skips a stroke that has no point', () => {
    const { context, calls } = recorder()
    replayMask(context, [paint([]), paint([0.1])], 100, 100, 'mint')
    expect(calls).toHaveLength(1)
  })
})
