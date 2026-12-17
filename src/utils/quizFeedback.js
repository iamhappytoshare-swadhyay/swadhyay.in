const SOUND_MUTE_KEY = 'swadhyay_quiz_sound_muted'
const CONFETTI_DISABLED_KEY = 'swadhyay_quiz_confetti_disabled'
let sharedAudioCtx = null

export function isQuizSoundMuted() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SOUND_MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setQuizSoundMuted(muted) {
  try {
    if (typeof localStorage !== 'undefined') {
      if (muted) localStorage.setItem(SOUND_MUTE_KEY, '1')
      else localStorage.removeItem(SOUND_MUTE_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

export function isQuizConfettiEnabled() {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(CONFETTI_DISABLED_KEY) !== '1'
  } catch {
    return true
  }
}

export function setQuizConfettiEnabled(enabled) {
  try {
    if (typeof localStorage !== 'undefined') {
      if (enabled) localStorage.removeItem(CONFETTI_DISABLED_KEY)
      else localStorage.setItem(CONFETTI_DISABLED_KEY, '1')
    }
  } catch {
    // Ignore storage errors
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return null
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx()
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {})
  }
  return sharedAudioCtx
}

/**
 * Play a joyful major chord swell (~1.2s, Sample 18) for a correct quiz answer.
 */
export function playCorrectSound() {
  if (isQuizSoundMuted()) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const now = ctx.currentTime
    // Joyful Major Chord Swell (C5 -> E5 -> G5 -> C6)
    const notes = [
      { freq: 523.25, offset: 0.0, duration: 1.1, peak: 0.07, type: 'sine' },
      { freq: 659.25, offset: 0.08, duration: 1.05, peak: 0.07, type: 'sine' },
      { freq: 783.99, offset: 0.16, duration: 1.0, peak: 0.08, type: 'triangle' },
      { freq: 1046.5, offset: 0.26, duration: 0.9, peak: 0.1, type: 'sine' },
    ]

    notes.forEach(({ freq, offset, duration, peak, type }) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const start = now + offset

      osc.type = type
      osc.frequency.setValueAtTime(freq, start)

      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.018)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + duration + 0.02)
    })
  } catch {
    // Ignore audio playback errors
  }
}

/**
 * Play a short, gentle error tone for an incorrect quiz answer.
 */
export function playWrongSound() {
  if (isQuizSoundMuted()) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(240, now)
    osc.frequency.exponentialRampToValueAtTime(150, now + 0.16)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.19)
  } catch {
    // Ignore audio playback errors
  }
}

/**
 * Trigger a light error vibration on supported mobile devices.
 */
export function triggerErrorVibration() {
  if (isQuizSoundMuted()) return
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([45, 35, 55])
    }
  } catch {
    // Ignore vibration errors
  }
}

const CONFETTI_COLORS = [
  '#22c55e',
  '#3b82f6',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#ef4444',
  '#fde047',
]

function drawConfettiStar(ctx, x, y, r) {
  ctx.beginPath()
  for (let i = 0; i < 5; i++) {
    const a1 = (i * 2 * Math.PI) / 5 - Math.PI / 2
    const a2 = a1 + Math.PI / 5
    ctx.lineTo(x + Math.cos(a1) * r, y + Math.sin(a1) * r)
    ctx.lineTo(x + Math.cos(a2) * (r * 0.45), y + Math.sin(a2) * (r * 0.45))
  }
  ctx.closePath()
  ctx.fill()
}

/**
 * Launch Gold & Emerald Luxury confetti (Sample 7) near the selected option element.
 */
export function launchCorrectConfetti(anchorEl) {
  if (!isQuizConfettiEnabled()) return
  try {
    if (typeof document === 'undefined' || typeof window === 'undefined') return

    const canvas = document.createElement('canvas')
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const vw = window.innerWidth
    const vh = window.innerHeight

    canvas.width = Math.floor(vw * dpr)
    canvas.height = Math.floor(vh * dpr)
    canvas.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999999;'
    document.body.appendChild(canvas)

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      canvas.remove()
      return
    }
    ctx.scale(dpr, dpr)

    let originX = vw * 0.5
    let originY = vh * 0.45
    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      const rect = anchorEl.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        originX = rect.left + rect.width * 0.5
        originY = rect.top + rect.height * 0.4
      }
    }

    const particles = Array.from({ length: 84 }, () => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9
      const speed = 3.2 + Math.random() * 4.8
      return {
        x: originX + (Math.random() - 0.5) * 28,
        y: originY + (Math.random() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.2,
        size: 4.5 + Math.random() * 4,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        shape: Math.random() > 0.3 ? 'rect' : 'star',
        alpha: 1,
      }
    })

    const startTime = performance.now()
    const maxDuration = 3120

    function frame(now) {
      const elapsed = now - startTime
      ctx.clearRect(0, 0, vw, vh)

      let anyAlive = false
      for (const p of particles) {
        p.x += p.vx
        p.y += p.vy
        p.vy += 0.12 // gentle gravity
        p.vx *= 0.985
        p.rotation += p.vRot
        p.alpha = Math.max(0, 1 - elapsed / maxDuration)

        if (p.alpha > 0.02) {
          anyAlive = true
          ctx.save()
          ctx.globalAlpha = p.alpha
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rotation)
          ctx.fillStyle = p.color
          if (p.shape === 'star') {
            drawConfettiStar(ctx, 0, 0, p.size * 0.65)
          } else {
            ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64)
          }
          ctx.restore()
        }
      }

      if (anyAlive && elapsed < maxDuration) {
        requestAnimationFrame(frame)
      } else {
        canvas.remove()
      }
    }

    requestAnimationFrame(frame)
  } catch {
    // Ignore confetti rendering errors
  }
}
