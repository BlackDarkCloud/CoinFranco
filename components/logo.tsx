export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0" aria-hidden>
        <rect width="40" height="40" rx="11" fill="#232b52" />
        <path d="M11 11v18h9" stroke="#f5b024" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        <path d="M29 13.5a8 8 0 1 0 0 13" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        <circle cx="29" cy="29" r="2.4" fill="#1f9d55" />
      </svg>
      <span className="leading-none">
        <span className="block font-display text-[17px] font-semibold tracking-tight text-ink-950">LCFG</span>
        <span className="block text-[10.5px] font-medium uppercase tracking-[0.14em] text-ink-400">Coin Francophone</span>
      </span>
    </span>
  );
}
