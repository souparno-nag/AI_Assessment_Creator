type EmptyIllustrationProps = { className?: string };

/** Simplified SVG take on the "no assignments" illustration from the design. */
export function EmptyIllustration({ className }: EmptyIllustrationProps) {
  return (
    <svg viewBox="0 0 320 280" className={className} aria-hidden="true" fill="none">
      <circle cx="168" cy="146" r="118" fill="#F4F4F4" />
      <path
        d="M30 112c26-10 52-30 60-50 6-15-12-22-22-12-10 11 6 28 26 18 18-9 34-30 44-48"
        stroke="#14213D"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect x="114" y="58" width="118" height="152" rx="14" fill="#fff" />
      <rect x="130" y="78" width="54" height="10" rx="5" fill="#0F1A2A" />
      {[106, 130, 154, 178].map((y) => (
        <rect key={y} x="130" y={y} width="84" height="9" rx="4.5" fill="#E8E8E8" />
      ))}
      <rect x="236" y="30" width="72" height="42" rx="9" fill="#fff" />
      <circle cx="254" cy="51" r="6" fill="#D5D1E6" />
      <rect x="266" y="46" width="30" height="10" rx="5" fill="#D5D1E6" />
      <path d="M232 176l46 46" stroke="#CFCAE4" strokeWidth="18" strokeLinecap="round" />
      <circle cx="198" cy="140" r="50" fill="#fff" fillOpacity="0.9" stroke="#D9D5EA" strokeWidth="10" />
      <path d="M181 123l34 34M215 123l-34 34" stroke="#FF4040" strokeWidth="12" strokeLinecap="round" />
      <path
        d="M78 206c2 10 6 14 16 16-10 2-14 6-16 16-2-10-6-14-16-16 10-2 14-6 16-16z"
        stroke="#3E7BA6"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <circle cx="292" cy="156" r="6" fill="#3E7BA6" />
    </svg>
  );
}
