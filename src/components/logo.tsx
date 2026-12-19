"use client";
import { useId } from "react";

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id={`relay-g-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5b47f5" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#relay-g-${id})`} />
      <circle cx="20" cy="32" r="6" fill="#fff" />
      <path d="M30 20a16 16 0 0 1 0 24M38 14a24 24 0 0 1 0 36" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-tight">Relay</span>
    </div>
  );
}
