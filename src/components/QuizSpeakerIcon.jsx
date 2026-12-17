export default function QuizSpeakerIcon({ muted = false, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      {/* Straight horizontal speaker body */}
      <path
        d="M3 9.5C3 8.95 3.45 8.5 4 8.5H7.2L12.1 4.4C12.75 3.86 13.75 4.32 13.75 5.17V18.83C13.75 19.68 12.75 20.14 12.1 19.6L7.2 15.5H4C3.45 15.5 3 15.05 3 14.5V9.5Z"
        fill={muted ? '#94a3b8' : '#38bdf8'}
        stroke={muted ? '#64748b' : '#0284c7'}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <rect
        x="3.5"
        y="9"
        width="3.8"
        height="6"
        rx="0.8"
        fill={muted ? '#cbd5e1' : '#1e40af'}
      />

      {muted ? (
        <>
          {/* Red mute cross/slash */}
          <path
            d="M16.5 9.2L21.2 14.8M21.2 9.2L16.5 14.8"
            stroke="#ef4444"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          {/* Colorful sound waves */}
          <path
            d="M16.3 9.1C17.2 10.1 17.6 11.1 17.6 12C17.6 12.9 17.2 13.9 16.3 14.9"
            stroke="#0ea5e9"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M18.9 6.6C20.5 8.2 21.2 10 21.2 12C21.2 14 20.5 15.8 18.9 17.4"
            stroke="#2563eb"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  )
}
