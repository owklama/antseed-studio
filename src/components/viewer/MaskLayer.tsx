import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { useStudio } from '../../studio/store'
import type { MaskStroke } from '../../studio/types'
import { GLASS } from './glass'
import { backingSize, movedEnough, pointOnPicture, replayMask } from './mask'

/**
 * The paint layer of the prompt tool, laid exactly over the picture: drag to
 * paint the part of the frame the edit may change. Finished strokes live in
 * the store; the one being drawn lives here until the pointer lifts.
 *
 * Painting needs a pointer. That is not a dead end for keyboard use: with
 * nothing painted the edit applies to the whole picture.
 */
export function MaskLayer() {
  const mask = useStudio((s) => s.mask)
  const brushSize = useStudio((s) => s.brush.size)
  const erasing = useStudio((s) => s.brush.mode === 'erase')

  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ringRef = useRef<HTMLSpanElement>(null)
  // Read by the drawing code, which runs from observers and pointer events as well as from renders.
  const maskRef = useRef(mask)
  const draftRef = useRef<MaskStroke | null>(null)
  // Which pointer is drawing: a second finger or a resting palm must not take over the stroke or end it.
  const pointerRef = useRef<number | null>(null)
  // Only to take the hint away the moment the first stroke starts, before it is in the store.
  const [drawing, setDrawing] = useState(false)

  const redraw = useCallback(() => {
    const box = boxRef.current
    const canvas = canvasRef.current
    if (!box || !canvas) return
    const size = backingSize(box.clientWidth, box.clientHeight, window.devicePixelRatio)
    // Setting a canvas's size wipes it and is not free, so only when it changed.
    if (canvas.width !== size.width) canvas.width = size.width
    if (canvas.height !== size.height) canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) return
    const strokes = draftRef.current ? [...maskRef.current, draftRef.current] : maskRef.current
    // The canvas carries the accent as its text colour, so the paint follows the theme without repeating the value.
    replayMask(context, strokes, size.width, size.height, getComputedStyle(canvas).color)
  }, [])

  useEffect(() => {
    maskRef.current = mask
    redraw()
  }, [mask, redraw])

  // The canvas is drawn in device pixels, so it is redrawn when the picture
  // changes size and when the window moves to a screen of another density.
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const observer = new ResizeObserver(redraw)
    observer.observe(box)

    let density: MediaQueryList | null = null
    const onDensityChange = () => {
      redraw()
      watchDensity()
    }
    // A resolution query only reports leaving the density it names, so it is set again after each change.
    function watchDensity() {
      density?.removeEventListener('change', onDensityChange)
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      density.addEventListener('change', onDensityChange)
    }
    watchDensity()

    return () => {
      observer.disconnect()
      density?.removeEventListener('change', onDensityChange)
    }
  }, [redraw])

  /** Put the brush ring under the pointer. Moved by hand so following the pointer does not re-render. */
  function moveRing(event: PointerEvent<HTMLDivElement>, box: DOMRect) {
    const ring = ringRef.current
    if (!ring) return
    ring.style.left = `${event.clientX - box.left}px`
    ring.style.top = `${event.clientY - box.top}px`
    ring.style.opacity = '1'
  }

  function hideRing() {
    if (ringRef.current) ringRef.current.style.opacity = '0'
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || draftRef.current) return
    pointerRef.current = event.pointerId
    const box = event.currentTarget.getBoundingClientRect()
    // Captured, so the stroke goes on when the pointer leaves the picture; its points are held to the edge.
    event.currentTarget.setPointerCapture(event.pointerId)
    // A mask is painted on one frame; it cannot be placed on a moving picture.
    useStudio.getState().setPlaying(false)
    const { brush } = useStudio.getState()
    draftRef.current = {
      erase: brush.mode === 'erase',
      size: brush.size,
      points: pointOnPicture(event.clientX, event.clientY, box),
    }
    setDrawing(true)
    moveRing(event, box)
    redraw()
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    moveRing(event, box)
    const draft = draftRef.current
    if (!draft || event.pointerId !== pointerRef.current) return
    const [x, y] = pointOnPicture(event.clientX, event.clientY, box)
    if (!movedEnough(draft.points, x, y, box.width / box.height)) return
    draft.points.push(x, y)
    redraw()
  }

  function finishStroke(event: PointerEvent<HTMLDivElement>) {
    const draft = draftRef.current
    if (!draft || event.pointerId !== pointerRef.current) return
    draftRef.current = null
    pointerRef.current = null
    setDrawing(false)
    useStudio.getState().addMaskStroke(draft)
    // The store may turn a stroke away (an eraser on a clean picture), so do not wait for it to change.
    redraw()
    // A finger leaves no pointer behind to show a ring under.
    if (event.pointerType !== 'mouse') hideRing()
  }

  return (
    <div
      ref={boxRef}
      className="absolute inset-0 cursor-none touch-none"
      // The picture underneath toggles play when clicked; painting must not.
      onClick={(event) => event.stopPropagation()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      onPointerLeave={hideRing}
    >
      {/* One flat colour, made see-through as a whole so overlapping strokes do not darken. */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 size-full text-seed opacity-45"
        aria-hidden="true"
      />

      {mask.length === 0 && !drawing ? (
        <p
          className={`pointer-events-none absolute top-3 left-1/2 flex h-8 max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center rounded-full px-3.5 text-sm leading-4 font-medium whitespace-nowrap text-ink ${GLASS}`}
        >
          Paint over what should change
        </p>
      ) : null}
      <p className="sr-only">
        Painting needs a mouse, pen or touch. With nothing painted, the edit applies to the whole picture.
      </p>

      {/*
        The cursor: a ring as wide as the brush. White with a dark line outside
        it, so it shows on any footage; dashed while erasing.
      */}
      <span
        ref={ringRef}
        className={`pointer-events-none absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border border-paper opacity-0 ring-1 ring-black/60 ${
          erasing ? 'border-dashed' : ''
        }`}
        style={{ width: `${brushSize * 100}%` }}
        aria-hidden="true"
      />
    </div>
  )
}
