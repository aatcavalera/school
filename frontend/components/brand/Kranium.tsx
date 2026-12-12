import { useId } from "react";

/** Tanda Kranium: empat lobus membentuk tanda plus (pendidikan × kesehatan). */
export function KraniumMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden>
      <defs>
        <linearGradient id={`kg-${id}`} x1="0.1" y1="0.9" x2="0.9" y2="0.1">
          <stop offset="0" stopColor="#1D4ED8" />
          <stop offset="0.5" stopColor="#2F6BFF" />
          <stop offset="0.55" stopColor="#00B5FF" />
          <stop offset="1" stopColor="#14B8A6" />
        </linearGradient>
      </defs>
      <path
        d="M17 4h14a3 3 0 0 1 3 3v10h7a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7v10a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3V31H7a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3h7V7a3 3 0 0 1 3-3z"
        fill={`url(#kg-${id})`}
      />
      <path d="M27 6c-6 5 2 9-3 15s-8 8-3 13 1 9-3 12" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" opacity="0.95" />
    </svg>
  );
}

/** Logo lengkap: tanda + "Kranium" + "School Intelligence". */
export function KraniumLogo({ tone = "dark", size = 36 }: { tone?: "dark" | "light"; size?: number }) {
  const light = tone === "light";
  return (
    <span className="inline-flex items-center gap-2.5">
      <KraniumMark size={size} />
      <span className="leading-none">
        <span className={`block font-bold tracking-tight ${light ? "text-white" : "text-brand-navy"}`} style={{ fontSize: size * 0.62 }}>Kranium</span>
        <span className={`mt-0.5 block font-semibold ${light ? "text-cyan-200" : "text-brand-royal"}`} style={{ fontSize: size * 0.36 }}>School Intelligence</span>
      </span>
    </span>
  );
}
