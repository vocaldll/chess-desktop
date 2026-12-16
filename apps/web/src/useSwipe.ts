import type { TargetedMouseEvent, TargetedPointerEvent } from 'preact'
import { useRef } from 'preact/hooks'

const DRAG_START = 8
const SWIPE_DISTANCE = 50

export function useSwipe(active: number, count: number, onChange: (index: number) => void) {
  const startX = useRef<number | null>(null)
  const dragging = useRef(false)

  const exists = (index: number) => index >= 0 && index < count

  const finish = (event: TargetedPointerEvent<HTMLElement>, accept: boolean) => {
    const distance = event.clientX - (startX.current ?? event.clientX)
    const next = active - Math.sign(distance)
    startX.current = null
    event.currentTarget.classList.remove('swiping')
    event.currentTarget.style.removeProperty('--drag')
    if (accept && Math.abs(distance) >= SWIPE_DISTANCE && exists(next)) onChange(next)
  }

  return {
    onPointerDown: (event: TargetedPointerEvent<HTMLElement>) => {
      dragging.current = false
      startX.current = count > 1 && event.isPrimary && event.button === 0 ? event.clientX : null
    },
    onPointerMove: (event: TargetedPointerEvent<HTMLElement>) => {
      if (startX.current === null || event.buttons === 0) return
      const distance = event.clientX - startX.current

      if (!dragging.current) {
        if (Math.abs(distance) < DRAG_START) return
        dragging.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
        event.currentTarget.classList.add('swiping')
      }

      const drag = exists(active - Math.sign(distance)) ? distance : distance / 4
      event.currentTarget.style.setProperty('--drag', `${drag}px`)
    },
    onPointerUp: (event: TargetedPointerEvent<HTMLElement>) => finish(event, true),
    onPointerCancel: (event: TargetedPointerEvent<HTMLElement>) => finish(event, false),
    // Releasing a mouse drag also clicks. Keyboard clicks have no detail and must still work.
    onClickCapture: (event: TargetedMouseEvent<HTMLElement>) => {
      if (dragging.current && event.detail > 0) event.stopPropagation()
      dragging.current = false
    },
  }
}
