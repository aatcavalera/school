"use client";

import type { ReactNode } from "react";

export const RATING_COLORS: Record<string, string> = {
  "Sangat Baik": "#22c55e",
  Baik: "#3b82f6",
  Cukup: "#f59e0b",
  "Perlu Tindak Lanjut": "#ef4444",
};

const svg = (children: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    {children}
  </svg>
);

export const IconUsers = () =>
  svg(
    <>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  );
export const IconCheck = () => svg(<path d="M20 6L9 17l-5-5" />);
export const IconClock = () =>
  svg(
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </>
  );
export const IconDoc = () =>
  svg(
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </>
  );
export const IconBag = () =>
  svg(
    <>
      <rect x="2" y="7" width="20" height="14" rx="2" />
      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
    </>
  );
export const IconX = () =>
  svg(
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M15 9l-6 6M9 9l6 6" />
    </>
  );
export const IconDoor = () =>
  svg(
    <>
      <path d="M9 21V3h9v18" />
      <path d="M9 12H3" />
      <path d="M6 9l-3 3 3 3" />
    </>
  );
export const IconHourglass = () => svg(<path d="M5 2h14M5 22h14M5 2c0 6 14 6 14 12S5 16 5 22" />);
export const IconBook = () =>
  svg(
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </>
  );

export function pct(n: number, total: number) {
  if (!total) return "0%";
  return `${((100 * n) / total).toFixed(1)}%`;
}

export function fmt(n: number | null | undefined) {
  return n == null ? "—" : n.toLocaleString("id-ID");
}

export function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

export function periodLabel(periode?: { start: string; end: string }) {
  if (!periode) return "";
  return periode.start === periode.end ? formatDate(periode.start) : `${formatDate(periode.start)} – ${formatDate(periode.end)}`;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-slate-500">{label}</label>
      {children}
    </div>
  );
}

export function Panel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl bg-white p-4 shadow-card dark:bg-slate-900 ${className}`}>
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {children}
    </div>
  );
}

export function SummaryRow({ label, value, highlight }: { label: string; value: ReactNode; highlight?: string }) {
  return (
    <li className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800">
      <span className="text-slate-500">{label}</span>
      <span className={`font-semibold ${highlight === "green" ? "text-green-600" : ""}`}>{value}</span>
    </li>
  );
}

export function RankTable({
  rows, valueKey, valueLabel, color, nameLabel = "Nama Siswa", groupLabel = "Kelas",
}: {
  rows: any[]; valueKey: string; valueLabel: string; color: string; nameLabel?: string; groupLabel?: string | null;
}) {
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-left text-slate-400">
          <th className="pb-2">No</th>
          <th className="pb-2">{nameLabel}</th>
          {groupLabel && <th className="pb-2">{groupLabel}</th>}
          <th className="pb-2 text-right">{valueLabel}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
            <td className="py-1.5">{i + 1}</td>
            <td className="py-1.5">{r.nama}</td>
            {groupLabel && <td className="py-1.5">{r.kelas}</td>}
            <td className={`py-1.5 text-right font-semibold ${color}`}>{r[valueKey]}</td>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr>
            <td colSpan={4} className="py-3 text-center text-slate-400">Tidak ada data</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

export function NameList({
  rows, showDate, showGroup = true, maxHeight = "max-h-64",
}: {
  rows: { nama: string; kelas?: string; tanggal?: string }[]; showDate?: boolean; showGroup?: boolean; maxHeight?: string;
}) {
  return (
    <ul className={`${maxHeight} space-y-1 overflow-y-auto text-sm`}>
      {rows.map((r, i) => (
        <li key={i} className="flex items-center justify-between gap-3 border-b border-slate-100 py-1.5 last:border-0 dark:border-slate-800">
          <span>{i + 1}. {r.nama}</span>
          <span className="shrink-0 text-xs text-slate-400">
            {[showGroup ? r.kelas : null, showDate && r.tanggal ? formatDate(r.tanggal) : null].filter(Boolean).join(" · ")}
          </span>
        </li>
      ))}
      {rows.length === 0 && <li className="py-3 text-center text-slate-400">Tidak ada data</li>}
    </ul>
  );
}

export function EmptyChart({ text = "Belum ada data untuk periode ini." }: { text?: string }) {
  return <p className="py-16 text-center text-sm text-slate-400">{text}</p>;
}

export function Notice({ tone = "amber", children }: { tone?: "amber" | "blue"; children: ReactNode }) {
  const styles =
    tone === "amber"
      ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
      : "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200";
  return <div className={`mb-4 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${styles}`}>{children}</div>;
}

export function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
