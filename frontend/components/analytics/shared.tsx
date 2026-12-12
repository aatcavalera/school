"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { apiFetch } from "@/lib/api";

export type Analytics = {
  school: { id: string; code: string; name: string; timezone: string };
  executive: { students: number; teachers: number; classes: number; subjects: number; student_teacher_ratio: number; average_class_size: number; active_year: string | null; last_sync_at: string | null };
  students: { by_gender: Datum[]; gender_estimate: { counts:Datum[]; estimated:number; unresolved:number; average_confidence:number; method:string }; by_status: Datum[]; by_level: { level: string; classes: number; students: number }[]; completeness: { field: string; filled: number; percent: number }[] };
  teachers: { active: number; homeroom_assignments: number; by_gender: Datum[]; gender_estimate:Datum[] };
  academic: { classes: ClassRow[]; subjects: string[]; school_years: { name: string; active: boolean }[] };
  attendance: { latest_date: string | null; dates_available: number; records: number; unique_students:number; historical_coverage_percent:number; latest_observed: number; coverage_percent: number; attendance_rate: number; pending_check_in:number; status: Datum[] };
  operations: { last_success_at: string | null; error_count: number; domains: { domain: string; scope: string; last_success_at: string | null }[]; recent_runs: { domain: string; status: string; started_at: string; rows_seen: number; rows_changed: number }[] };
};
export type Datum = { name: string; value: number };
export type ClassRow = { id: string; name: string; level: string; students: number; source_students: number; has_homeroom_teacher: boolean };


export const COLORS = ["#2563eb", "#ec4899", "#94a3b8", "#22c55e", "#f59e0b", "#ef4444"];

/** Muat /api/analytics sekali per sekolah; dipakai semua sub-halaman Ringkasan. */
export function useAnalytics(schoolId: string) {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    setError("");
    apiFetch(`/api/analytics?school_id=${encodeURIComponent(schoolId)}`).then(setData).catch((e) => setError(e.message));
  }, [schoolId, version]);
  return { data, error, reload: () => setVersion((v) => v + 1) };
}

export function Loading({ error }: { error: string }) {
  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800" />)}
    </div>
  );
}

export function Panel({ title, children, className = "", action }: { title: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={`card ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="card-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-slate-500">{detail}</p>}
    </div>
  );
}

export function Donut({ data, center }: { data: Datum[]; center: string }) {
  return (
    <div>
      <div className="relative">
        <ResponsiveContainer width="100%" height={180}>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={75}>
              {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xl font-semibold">{center}</div>
      </div>
      <Legend data={data} />
    </div>
  );
}

export function Legend({ data }: { data: Datum[] }) {
  return (
    <ul className="space-y-2">
      {data.map((row, i) => (
        <li key={row.name} className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{row.name}</span>
          <b className="font-semibold">{format(row.value)}</b>
        </li>
      ))}
    </ul>
  );
}

export function Progress({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs"><span className="font-medium">{label}</span><span className="text-slate-500">{detail} · {value}%</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className={`h-full rounded-full ${value >= 90 ? "bg-emerald-500" : value >= 60 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export function QualityNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-200 text-xs font-bold text-amber-800">!</span>
      <div><p className="text-sm font-semibold">{title}</p><div className="mt-1 text-xs leading-relaxed opacity-80">{children}</div></div>
    </div>
  );
}

export function format(value: number) { return value.toLocaleString("id-ID"); }
export function relativeTime(value: string | null) {
  if (!value) return "Belum tersinkron";
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "baru saja";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} menit lalu`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} jam lalu`;
  return `${Math.floor(seconds / 86400)} hari lalu`;
}
