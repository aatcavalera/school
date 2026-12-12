"use client";

import { useEffect, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { useSchool } from "@/lib/school";

type ParamRow = { key: string; value: string; keterangan: string | null };

export default function SystemPage() {
  const { me, ready } = useSchool();
  if (ready && !me?.is_super_admin) {
    return <div className="card text-center text-sm text-slate-500">Halaman Sistem hanya untuk Super Admin.</div>;
  }
  return <SystemView />;
}

function SystemView() {
  const [status, setStatus] = useState<any>(null);
  const [storage, setStorage] = useState<any>(null);
  const [params, setParams] = useState<ParamRow[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([apiFetch("/api/operations/status"), apiFetch("/api/operations/storage")])
      .then(([s, st]) => { setStatus(s); setStorage(st); })
      .catch((e) => setError(e.message));
    apiFetch("/api/settings/parameters").then(setParams).catch(() => {});
  }, []);

  async function saveParam(row: ParamRow) {
    await apiFetch("/api/settings/parameters", { method: "PUT", body: JSON.stringify(row) }).catch((e) => setError(e.message));
  }

  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!status) return <div className="h-40 animate-pulse rounded-xl bg-slate-200/70" />;

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Respons API (median)" value={`${status.telemetry.latency_ms.p50} ms`} />
        <Stat label="Respons API (p95)" value={`${status.telemetry.latency_ms.p95} ms`} />
        <Stat label="Jumlah request" value={format(status.telemetry.request_count)} />
        <Stat label="Ukuran database" value={bytes(status.database_bytes)} />
      </section>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Data per sekolah">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {storage?.tenants.map((row: any) => (
              <li key={row.school_id} className="flex items-center justify-between py-3 text-sm">
                <span className="font-medium">{row.school_name}</span>
                <span className="text-slate-600">{format(row.total_rows)} baris</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Tabel terbesar">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {storage?.relations.slice(0, 10).map((row: any) => (
              <li key={row.name} className="flex justify-between py-2 text-sm">
                <span className="font-mono text-xs text-slate-600">{row.name}</span>
                <span className="font-medium">{bytes(row.bytes)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <Panel title="Parameter legacy">
        {params.length ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {params.map((p) => (
              <label key={p.key} className="block">
                <span className="mb-1 block font-mono text-xs text-slate-500">{p.key}</span>
                <input defaultValue={p.value} onBlur={(e) => e.target.value !== p.value && saveParam({ ...p, value: e.target.value })} className="input w-full" />
              </label>
            ))}
          </div>
        ) : <p className="text-sm text-slate-400">Belum ada parameter.</p>}
      </Panel>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="card p-4"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-1.5 text-2xl font-semibold tracking-tight">{value}</p></div>;
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="card"><h2 className="card-title mb-3">{title}</h2>{children}</section>;
}
function format(v: number) { return v.toLocaleString("id-ID"); }
function bytes(v: number) { const u = ["B", "KB", "MB", "GB"]; let s = v, i = 0; while (s >= 1024 && i < u.length - 1) { s /= 1024; i++; } return `${s.toFixed(i ? 1 : 0)} ${u[i]}`; }
