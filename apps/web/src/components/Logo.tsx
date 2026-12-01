const PAGE_LINES = [6.5, 4.5, 7, 3.5];
const ROWS = [11, 15, 19, 23];

/** Uneven text lines on a page, beside the same lines as neat cells: messy document in, structured data out. */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <rect width="36" height="36" rx="9" fill="#1d2433" />
      <rect x="6" y="8" width="12" height="20" rx="1.5" fill="#f2b43a" />
      {ROWS.map((y, i) => (
        <g key={y}>
          <rect x="8.5" y={y + 0.4} width={PAGE_LINES[i]} height="1.6" rx="0.8" fill="#1d2433" />
          <rect x="21" y={y} width="4" height="2.4" rx="0.6" fill="#f2b43a" />
          <rect x="26" y={y} width="4" height="2.4" rx="0.6" fill="#c98a1b" />
        </g>
      ))}
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <div className="leading-tight">
        <div className="text-lg font-semibold tracking-tight text-ink">PaperClerk</div>
        {/* Sentence case at this size keeps the tagline on one line in the w-64 sidebar. */}
        <div className="mt-0.5 -translate-y-0.5 text-[12px] font-medium whitespace-nowrap text-accent-ink">
          Documents to verified data
        </div>
      </div>
    </div>
  );
}
