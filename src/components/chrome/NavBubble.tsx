import { useEffect, useRef } from 'react'

/**
 * The one pill behind the top bar's words. It slides to the word being
 * pointed at, rests on a word whose menu is open, and fades when there is
 * neither. It must be a direct child of the bar's `nav`, which it listens to
 * and is placed inside.
 */
export function NavBubble() {
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const bubble = ref.current
    const nav = bubble?.parentElement
    if (!bubble || !nav) return
    let hovered: HTMLElement | null = null
    let shown = false

    const update = () => {
      const word = hovered ?? nav.querySelector<HTMLElement>('button[aria-expanded="true"]')
      if (!word) {
        shown = false
        bubble.style.opacity = '0'
        return
      }
      // Coming into view it starts on the word; only from one word to the next does it travel.
      bubble.style.transitionProperty = shown ? '' : 'opacity'
      bubble.style.width = `${word.offsetWidth}px`
      bubble.style.translate = `${word.offsetLeft}px 0`
      bubble.style.opacity = '1'
      shown = true
    }

    const onOver = (event: PointerEvent) => {
      // A finger does not hover.
      if (event.pointerType === 'touch' || !(event.target instanceof Element)) return
      const word = event.target.closest<HTMLElement>('button')
      // Between two words it stays on the last one, so crossing the gap does not make it blink.
      if (!word || word === hovered) return
      hovered = word
      update()
    }
    const onLeave = () => {
      hovered = null
      update()
    }
    // A menu can open and close without the pointer: from the keyboard, or after a delay.
    const menus = new MutationObserver(update)
    menus.observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] })
    nav.addEventListener('pointerover', onOver)
    nav.addEventListener('pointerleave', onLeave)
    return () => {
      menus.disconnect()
      nav.removeEventListener('pointerover', onOver)
      nav.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <span
      ref={ref}
      aria-hidden="true"
      // The curve runs a touch past the word and settles back.
      className="pointer-events-none absolute inset-y-0 left-0 -z-10 rounded-[10px] bg-white/10 opacity-0 transition-[translate,width,opacity] duration-300 ease-[cubic-bezier(0.3,1.25,0.5,1)] motion-reduce:transition-none"
    />
  )
}
