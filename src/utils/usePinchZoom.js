import { useEffect, useRef, useState } from 'react'

/**
 * Enables 2-finger pinch-to-zoom reflow (via CSS `zoom`) on a container element.
 * Mirrors the post reader's 2-finger zoom behavior so text wraps cleanly instead of overflowing.
 */
export function usePinchZoom({
  initialScale = 1,
  minScale = 0.85,
  maxScale = 2.2,
  enabled = true,
  resetKey = '',
} = {}) {
  const [zoomScale, setZoomScale] = useState(initialScale)
  const zoomScaleRef = useRef(initialScale)
  zoomScaleRef.current = zoomScale
  const containerRef = useRef(null)

  useEffect(() => {
    setZoomScale(initialScale)
  }, [resetKey, initialScale])

  useEffect(() => {
    const el = containerRef.current
    if (!el || !enabled) return undefined

    let startDist = 0
    let startScale = zoomScaleRef.current

    const getTouchDist = (touches) => {
      const dx = touches[0].clientX - touches[1].clientX
      const dy = touches[0].clientY - touches[1].clientY
      return Math.hypot(dx, dy)
    }

    const onTouchStart = (e) => {
      if (e.touches && e.touches.length === 2) {
        startDist = getTouchDist(e.touches)
        startScale = zoomScaleRef.current
      }
    }

    const onTouchMove = (e) => {
      if (e.touches && e.touches.length === 2 && startDist > 0) {
        e.preventDefault()
        const currDist = getTouchDist(e.touches)
        const nextScale = Math.min(
          maxScale,
          Math.max(minScale, Number((startScale * (currDist / startDist)).toFixed(2))),
        )
        setZoomScale(nextScale)
      }
    }

    const onTouchEnd = (e) => {
      if (!e.touches || e.touches.length < 2) {
        startDist = 0
      }
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    el.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [enabled, minScale, maxScale])

  return { containerRef, zoomScale, setZoomScale }
}
