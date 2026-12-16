/** Logo do Playmat Live: playmat com duas cartas em leque e a luz de "ao vivo". */
export function Logo({ size = 56 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="lg-mat" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1d3a6e" />
          <stop offset="1" stopColor="#0d1a33" />
        </linearGradient>
        <linearGradient id="lg-card" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f7d27a" />
          <stop offset="1" stopColor="#e09a1f" />
        </linearGradient>
        <linearGradient id="lg-card2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff6a5c" />
          <stop offset="1" stopColor="#c22f27" />
        </linearGradient>
      </defs>
      <rect x="5" y="9" width="54" height="46" rx="10" fill="url(#lg-mat)" stroke="#f2b134" strokeWidth="2.5" />
      <path d="M11 47 Q32 39 53 47" stroke="#f2b134" strokeOpacity=".35" strokeWidth="1.5" fill="none" />
      <g transform="rotate(-14 32 34)">
        <rect x="17" y="17" width="17" height="24" rx="2.5" fill="url(#lg-card2)" stroke="#fff" strokeWidth="1.6" />
      </g>
      <g transform="rotate(10 32 34)">
        <rect x="29" y="16" width="17" height="24" rx="2.5" fill="url(#lg-card)" stroke="#fff" strokeWidth="1.6" />
        <circle cx="37.5" cy="28" r="4.2" fill="none" stroke="#7a4a05" strokeWidth="1.6" />
        <path d="M37.5 23.8v8.4M33.3 28h8.4" stroke="#7a4a05" strokeWidth="1.2" />
      </g>
      <circle cx="54" cy="11" r="7" fill="#e0483e" stroke="#0f1420" strokeWidth="3" />
      <circle className="logo-live" cx="54" cy="11" r="2.6" fill="#fff" />
    </svg>
  )
}
