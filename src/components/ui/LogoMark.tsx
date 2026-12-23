export function LogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 128 128" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="nxLogoGrad" x1="20" y1="20" x2="112" y2="108" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="1" stopColor="#14B8A6" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill="#111524" />
      <rect x="6" y="6" width="116" height="116" rx="24" stroke="url(#nxLogoGrad)" strokeOpacity="0.55" strokeWidth="2.5" />
      <path
        d="M34 90V38L66 76V38"
        stroke="#F8FAFC"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M78 44C88.5 52 94 60 94 64C94 68 88.5 76 78 84" stroke="url(#nxLogoGrad)" strokeWidth="8" strokeLinecap="round" />
      <path
        d="M89 34C103 44 110 54 110 64C110 74 103 84 89 94"
        stroke="#14B8A6"
        strokeOpacity="0.7"
        strokeWidth="6"
        strokeLinecap="round"
      />
    </svg>
  );
}
