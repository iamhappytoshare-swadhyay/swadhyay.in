import { useEffect, useRef, useState } from 'react'

const DESKTOP_MIN_WIDTH = 769

// 8 Planets in order from the Sun, with realistic relative sizes, colors,
// Keplerian orbital speeds (counter-clockwise prograde orbit), and axial features.
const SOLAR_PLANETS = [
  {
    name: 'Mercury',
    orbitR: 28,
    size: 2.6,
    speed: 0.0155,
    angle: 0.5,
    lit: '#d6d3d1',
    mid: '#9ca3af',
    dark: '#4b5563',
  },
  {
    name: 'Venus',
    orbitR: 41,
    size: 4.1,
    speed: 0.0112,
    angle: 2.1,
    lit: '#fef3c7',
    mid: '#eab308',
    dark: '#854d0e',
    retrograde: true,
  },
  {
    name: 'Earth',
    orbitR: 56,
    size: 4.5,
    speed: 0.0085,
    angle: 3.9,
    lit: '#93c5fd',
    mid: '#2563eb',
    dark: '#1e3a8a',
    hasMoon: true,
    earthLand: true,
  },
  {
    name: 'Mars',
    orbitR: 72,
    size: 3.3,
    speed: 0.0064,
    angle: 5.4,
    lit: '#fca5a5',
    mid: '#dc2626',
    dark: '#7f1d1d',
  },
  {
    name: 'Jupiter',
    orbitR: 98,
    size: 10.2,
    speed: 0.0036,
    angle: 1.2,
    lit: '#fde68a',
    mid: '#d97706',
    dark: '#78350f',
    banded: true,
  },
  {
    name: 'Saturn',
    orbitR: 126,
    size: 8.4,
    speed: 0.0025,
    angle: 4.5,
    lit: '#fef08a',
    mid: '#ca8a04',
    dark: '#713f12',
    saturnRings: true,
  },
  {
    name: 'Uranus',
    orbitR: 150,
    size: 5.8,
    speed: 0.0017,
    angle: 2.8,
    lit: '#cffafe',
    mid: '#22d3ee',
    dark: '#155e75',
    uranusRing: true,
    retrograde: true,
  },
  {
    name: 'Neptune',
    orbitR: 172,
    size: 5.6,
    speed: 0.0012,
    angle: 0.3,
    lit: '#93c5fd',
    mid: '#1d4ed8',
    dark: '#1e1b4b',
  },
]

function getSolarGeometry(width, height) {
  const scale = height < 760 ? 0.78 : 0.92
  const neptuneOrbitR = 172 * scale
  const cx = Math.max(neptuneOrbitR + 16, width * 0.13)
  const cy = Math.min(height - neptuneOrbitR - 16, height * 0.76)
  return { scale, neptuneOrbitR, cx, cy }
}

function isDesktopAndMotionAllowed() {
  if (typeof window === 'undefined') return false
  const wideEnough = window.innerWidth >= DESKTOP_MIN_WIDTH
  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return wideEnough && !reducedMotion
}

export default function PcBackgroundAnimation({ theme }) {
  const bgCanvasRef = useRef(null)
  const [enabled, setEnabled] = useState(() => isDesktopAndMotionAllowed())

  useEffect(() => {
    const mqWidth = window.matchMedia(`(min-width: ${DESKTOP_MIN_WIDTH}px)`)
    const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setEnabled(isDesktopAndMotionAllowed())

    sync()
    mqWidth.addEventListener?.('change', sync)
    mqMotion.addEventListener?.('change', sync)
    window.addEventListener('resize', sync)

    return () => {
      mqWidth.removeEventListener?.('change', sync)
      mqMotion.removeEventListener?.('change', sync)
      window.removeEventListener('resize', sync)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    const bgCanvas = bgCanvasRef.current
    if (!bgCanvas) return
    const ctx = bgCanvas.getContext('2d')
    if (!ctx) return

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      bgCanvas.width = Math.floor(width * dpr)
      bgCanvas.height = Math.floor(height * dpr)
      bgCanvas.style.width = `${width}px`
      bgCanvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    // Clone planet state for animation
    const planets = SOLAR_PLANETS.map((p) => ({ ...p }))

    // Subtle asteroid belt particles between Mars (72) and Jupiter (98)
    const asteroids = Array.from({ length: 28 }, (_, i) => ({
      orbitR: 82 + (i % 5) * 2.2,
      angle: (i / 28) * Math.PI * 2 + Math.random() * 0.2,
      speed: 0.0046 + Math.random() * 0.0008,
      size: 0.9 + Math.random() * 0.8,
    }))

    let moonAngle = 0
    let rafId = 0
    let lastDrawTs = 0
    let isScrolling = false
    let scrollPauseTimer = 0
    const FRAME_INTERVAL_MS = 33

    const handleScrollPause = () => {
      isScrolling = true
      if (scrollPauseTimer) window.clearTimeout(scrollPauseTimer)
      scrollPauseTimer = window.setTimeout(() => {
        isScrolling = false
      }, 160)
    }
    window.addEventListener('scroll', handleScrollPause, { passive: true })

    const draw = (nowTs = 0) => {
      if (isScrolling || (nowTs && lastDrawTs && nowTs - lastDrawTs < FRAME_INTERVAL_MS)) {
        if (document.visibilityState === 'visible') {
          rafId = window.requestAnimationFrame(draw)
        }
        return
      }
      lastDrawTs = nowTs || performance.now()
      const isDark =
        theme === 'dark' || document.documentElement.getAttribute('data-theme') === 'dark'
      const { scale, cx, cy } = getSolarGeometry(width, height)

      ctx.clearRect(0, 0, width, height)

      // Animated Solar System in Left Bottom
      ctx.save()
      ctx.globalAlpha = isDark ? 0.88 : 0.8

      // Sun outer corona & core
      const sunR = 14 * scale
      const coronaGrad = ctx.createRadialGradient(cx, cy, sunR * 0.2, cx, cy, sunR * 2.5)
      coronaGrad.addColorStop(0, 'rgba(254, 240, 138, 0.95)')
      coronaGrad.addColorStop(0.35, 'rgba(251, 146, 60, 0.55)')
      coronaGrad.addColorStop(1, 'rgba(249, 115, 22, 0)')
      ctx.beginPath()
      ctx.arc(cx, cy, sunR * 2.5, 0, Math.PI * 2)
      ctx.fillStyle = coronaGrad
      ctx.fill()

      const sunCoreGrad = ctx.createRadialGradient(
        cx - sunR * 0.25,
        cy - sunR * 0.25,
        1,
        cx,
        cy,
        sunR,
      )
      sunCoreGrad.addColorStop(0, '#fef9c3')
      sunCoreGrad.addColorStop(0.6, '#facc15')
      sunCoreGrad.addColorStop(1, '#ea580c')
      ctx.beginPath()
      ctx.arc(cx, cy, sunR, 0, Math.PI * 2)
      ctx.fillStyle = sunCoreGrad
      ctx.fill()

      // Advance planet & moon angles
      moonAngle -= 0.045
      for (const p of planets) {
        p.angle -= p.speed
      }

      // Asteroid belt (prograde counter-clockwise)
      ctx.save()
      ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(100, 116, 139, 0.3)'
      for (const a of asteroids) {
        a.angle -= a.speed
        const ax = cx + Math.cos(a.angle) * (a.orbitR * scale)
        const ay = cy + Math.sin(a.angle) * (a.orbitR * scale)
        ctx.beginPath()
        ctx.arc(ax, ay, a.size * scale, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()

      // Draw all 8 planets
      for (const p of planets) {
        const orbitR = p.orbitR * scale
        const r = p.size * scale
        const isNeptune = p.name === 'Neptune'

        ctx.save()
        ctx.beginPath()
        ctx.arc(cx, cy, orbitR, 0, Math.PI * 2)
        ctx.strokeStyle = isNeptune
          ? isDark
            ? 'rgba(96, 165, 250, 0.32)'
            : 'rgba(37, 99, 235, 0.28)'
          : isDark
            ? 'rgba(148, 163, 184, 0.14)'
            : 'rgba(100, 116, 139, 0.16)'
        ctx.lineWidth = isNeptune ? 1.4 : 1
        ctx.stroke()
        ctx.restore()

        const px = cx + Math.cos(p.angle) * orbitR
        const py = cy + Math.sin(p.angle) * orbitR
        const toSunX = -Math.cos(p.angle)
        const toSunY = -Math.sin(p.angle)

        if (p.saturnRings) {
          ctx.save()
          ctx.translate(px, py)
          ctx.rotate(-0.42)
          ctx.beginPath()
          ctx.ellipse(0, 0, r * 2.15, r * 0.58, 0, Math.PI, Math.PI * 2)
          ctx.strokeStyle = isDark ? 'rgba(253, 230, 138, 0.6)' : 'rgba(180, 130, 50, 0.55)'
          ctx.lineWidth = Math.max(1.4, r * 0.32)
          ctx.stroke()
          ctx.restore()
        }

        if (p.uranusRing) {
          ctx.save()
          ctx.translate(px, py)
          ctx.rotate(1.42)
          ctx.beginPath()
          ctx.ellipse(0, 0, r * 1.65, r * 0.42, 0, 0, Math.PI * 2)
          ctx.strokeStyle = isDark ? 'rgba(165, 243, 252, 0.45)' : 'rgba(14, 116, 144, 0.35)'
          ctx.lineWidth = 1.2
          ctx.stroke()
          ctx.restore()
        }

        const pGrad = ctx.createRadialGradient(
          px + toSunX * r * 0.45,
          py + toSunY * r * 0.45,
          r * 0.1,
          px,
          py,
          r,
        )
        pGrad.addColorStop(0, p.lit)
        pGrad.addColorStop(0.55, p.mid)
        pGrad.addColorStop(1, p.dark)

        ctx.beginPath()
        ctx.arc(px, py, r, 0, Math.PI * 2)
        ctx.fillStyle = pGrad
        ctx.fill()

        if (p.banded) {
          ctx.save()
          ctx.beginPath()
          ctx.arc(px, py, r, 0, Math.PI * 2)
          ctx.clip()
          ctx.fillStyle = 'rgba(120, 53, 15, 0.28)'
          ctx.fillRect(px - r, py - r * 0.45, r * 2, r * 0.22)
          ctx.fillRect(px - r, py + r * 0.12, r * 2, r * 0.24)
          ctx.fillStyle = 'rgba(254, 243, 199, 0.28)'
          ctx.fillRect(px - r, py - r * 0.15, r * 2, r * 0.18)
          ctx.restore()
        }

        if (p.earthLand) {
          ctx.save()
          ctx.beginPath()
          ctx.arc(px, py, r, 0, Math.PI * 2)
          ctx.clip()
          ctx.fillStyle = 'rgba(34, 197, 94, 0.48)'
          ctx.beginPath()
          ctx.arc(px - r * 0.22, py - r * 0.15, r * 0.38, 0, Math.PI * 2)
          ctx.arc(px + r * 0.28, py + r * 0.2, r * 0.28, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }

        if (p.saturnRings) {
          ctx.save()
          ctx.translate(px, py)
          ctx.rotate(-0.42)
          ctx.beginPath()
          ctx.ellipse(0, 0, r * 2.15, r * 0.58, 0, 0, Math.PI)
          ctx.strokeStyle = isDark ? 'rgba(253, 230, 138, 0.72)' : 'rgba(180, 130, 50, 0.68)'
          ctx.lineWidth = Math.max(1.4, r * 0.32)
          ctx.stroke()
          ctx.restore()
        }

        if (p.hasMoon) {
          const mx = px + Math.cos(moonAngle) * (r * 2.1)
          const my = py + Math.sin(moonAngle) * (r * 2.1)
          ctx.beginPath()
          ctx.arc(mx, my, Math.max(1.2, r * 0.27), 0, Math.PI * 2)
          ctx.fillStyle = isDark ? '#e2e8f0' : '#94a3b8'
          ctx.fill()
        }
      }

      ctx.restore()

      if (document.visibilityState === 'visible') {
        rafId = window.requestAnimationFrame(draw)
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        window.cancelAnimationFrame(rafId)
        rafId = window.requestAnimationFrame(draw)
      } else {
        window.cancelAnimationFrame(rafId)
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    rafId = window.requestAnimationFrame(draw)

    return () => {
      window.cancelAnimationFrame(rafId)
      if (scrollPauseTimer) window.clearTimeout(scrollPauseTimer)
      window.removeEventListener('scroll', handleScrollPause)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [enabled, theme])

  if (!enabled) return null

  return <canvas ref={bgCanvasRef} className="pc-bg-anim-canvas" aria-hidden="true" />
}
