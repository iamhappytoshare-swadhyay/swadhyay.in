import { useEffect, useState } from 'react'

const SMALL_TICK_ANGLES = [30, 60, 120, 150, 210, 240, 300, 330]

export default function WatchClockBadge({ showDigital = false, showSeconds = true, size = 30 }) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  const hours24 = now.getHours()
  const hours12 = hours24 % 12 || 12
  const mins = now.getMinutes()
  const secs = now.getSeconds()

  const hh = String(hours12).padStart(2, '0')
  const mm = String(mins).padStart(2, '0')
  const ss = String(secs).padStart(2, '0')
  const ampm = hours24 >= 12 ? 'PM' : 'AM'

  const secDeg = secs * 6
  const minDeg = mins * 6 + secs * 0.1
  const hourDeg = (hours24 % 12) * 30 + mins * 0.5

  return (
    <span className="nav-watch-badge">
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className="nav-watch-svg"
        aria-hidden="true"
      >
        {/* Round clock bezel */}
        <circle cx="12" cy="12" r="11" stroke="currentColor" strokeWidth="1.9" fill="none" />
        {/* 12, 3, 6, 9 main hour tick marks */}
        <line x1="12" y1="2.2" x2="12" y2="4.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="21.8" y1="12" x2="19.7" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="12" y1="21.8" x2="12" y2="19.7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="2.2" y1="12" x2="4.3" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        {/* 2 small hour marks between each of 12, 3, 6, 9 */}
        {SMALL_TICK_ANGLES.map((deg) => (
          <line
            key={deg}
            x1="12"
            y1="2.3"
            x2="12"
            y2="3.5"
            stroke="currentColor"
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity="0.82"
            transform={`rotate(${deg} 12 12)`}
          />
        ))}
        {/* Hour hand (Blue / primary color) */}
        <line
          x1="12"
          y1="12"
          x2="12"
          y2="7.2"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          transform={`rotate(${hourDeg} 12 12)`}
        />
        {/* Minute hand (Bright Amber/Gold for clear distinction) */}
        <line
          x1="12"
          y1="12"
          x2="12"
          y2="4.9"
          stroke="#f59e0b"
          strokeWidth="1.7"
          strokeLinecap="round"
          transform={`rotate(${minDeg} 12 12)`}
        />
        {/* Second hand (Red) */}
        <line
          x1="12"
          y1="13.2"
          x2="12"
          y2="4.1"
          stroke="#ef4444"
          strokeWidth="1.1"
          strokeLinecap="round"
          transform={`rotate(${secDeg} 12 12)`}
        />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      </svg>
      {showDigital ? (
        <span className="nav-watch-time">
          {hh}:{mm}
          {showSeconds ? `:${ss}` : ''} <small className="nav-watch-ampm">{ampm}</small>
        </span>
      ) : null}
    </span>
  )
}
