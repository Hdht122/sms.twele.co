export function AppBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 min-h-lvh z-0 pointer-events-none overflow-x-clip bg-[#F7F6FB]"
    >
      {/* Top soft purple wavy accent */}
      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="absolute top-0 left-0 w-full h-36 sm:h-44 opacity-80"
      >
        <defs>
          <linearGradient id="tw-top-wave-1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E9D5FF" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#A855F7" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.6" />
          </linearGradient>
          <linearGradient id="tw-top-wave-2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#DDD6FE" stopOpacity="0.55" />
            <stop offset="65%" stopColor="#C084FC" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#9333EA" stopOpacity="0.45" />
          </linearGradient>
        </defs>
        <path
          fill="url(#tw-top-wave-1)"
          d="M0,128L80,117.3C160,107,320,85,480,106.7C640,128,800,192,960,197.3C1120,203,1280,149,1360,122.7L1440,96L1440,0L1360,0C1280,0,1120,0,960,0C800,0,640,0,480,0C320,0,160,0,80,0L0,0Z"
        />
        <path
          fill="url(#tw-top-wave-2)"
          d="M0,192L90,176C180,160,360,128,540,138.7C720,149,900,203,1080,202.7C1260,203,1350,149,1440,128L1440,0L0,0Z"
        />
      </svg>

      {/* Bottom soft purple wavy accent with seamless downward bleed for iOS standalone viewports */}
      <svg
        viewBox="0 0 1440 240"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 w-full h-32 sm:h-40 opacity-85 overflow-visible"
      >
        <defs>
          <linearGradient id="tw-bot-wave-1" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#E9D5FF" stopOpacity="0.6" />
            <stop offset="55%" stopColor="#9333EA" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#6D28D9" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient
            id="tw-bot-wave-bleed"
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="240"
            x2="1440"
            y2="240"
          >
            <stop offset="0%" stopColor="#E9D5FF" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#9B42EC" stopOpacity="0.691" />
          </linearGradient>
        </defs>
        <path
          fill="url(#tw-bot-wave-1)"
          d="M0,160L96,170.7C192,181,384,203,576,181.3C768,160,960,96,1152,85.3C1344,75,1392,117,1440,138.7L1440,240L0,240Z"
        />
        <rect x="0" y="240" width="1440" height="240" fill="url(#tw-bot-wave-bleed)" />
      </svg>
    </div>
  );
}
