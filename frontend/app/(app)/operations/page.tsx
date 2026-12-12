"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useSchool } from "@/lib/school";

type ParamRow = { key: string; value: string; keterangan: string | null };

export default function OperationsPage() {
  const { me, ready } = useSchool();
  if (ready && !me?.is_super_admin) {
    return <div className="card text-center text-sm text-slate-500">Halaman Sistem hanya untuk Super Admin.</div>;
  }
  return <SystemView />;
}

function SystemView() {
  const [params, setParams] = useState<ParamRow[]>([]);
  const [status, setStatus] = useState<any>(null);
  const [storage, setStorage] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([apiFetch("/api/operations/status"), apiFetch("/api/operations/storage")])
      .then(([statusRows, storageRows]) => { setStatus(statusRows); setStorage(storageRows); })
      .catch((reason) => setError(reason.message));
    apiFetch("/api/settings/parameters").then(setParams).catch(() => {});
  }, []);
  async function saveParam(row: ParamRow) {
    await apiFetch("/api/settings/parameters", { method: "PUT", body: JSON.stringify(row) }).catch((e) => setError(e.message));
  }
  return <>
    {error && <div className="rounded-xl bg-red-50 p-4 text-red-700">{error}</div>}
    {!status ? <div className="h-40 animate-pulse rounded-xl bg-slate-100" /> : <>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card label="API p50" value={`${status.telemetry.latency_ms.p50} ms`} />
        <Card label="API p95" value={`${status.telemetry.latency_ms.p95} ms`} />
        <Card label="Request" value={format(status.telemetry.request_count)} />
        <Card label="Queue" value={format(status.queue.queued || 0)} />
        <Card label="Database" value={bytes(status.database_bytes)} />
      </div>
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title={`Alert aktif (${status.alerts.length})`}>{status.alerts.length ? <div className="space-y-2">{status.alerts.map((row:any,index:number)=><div key={index} className={`rounded-lg border p-3 text-sm ${row.severity === "critical" ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}><b className="mr-2 uppercase">{row.severity}</b>{row.message}<p className="mt-1 text-[11px] opacity-70">{row.domain || "platform"}</p></div>)}</div> : <p className="py-8 text-center text-sm text-emerald-600">Tidak ada alert aktif.</p>}</Panel>
        <Panel title="Antrean sinkronisasi"><div className="grid grid-cols-2 gap-2">{Object.entries(status.queue).map(([name,value])=><div key={name} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><p className="text-xs capitalize text-slate-500">{name}</p><p className="text-2xl font-bold">{format(value as number)}</p></div>)}</div></Panel>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Storage per sekolah">{storage?.tenants.map((row:any)=><div key={row.school_id} className="mb-2 flex items-center justify-between rounded-lg border border-slate-100 p-3 dark:border-slate-800"><div><p className="font-semibold">{row.school_name}</p><p className="text-xs text-slate-400">Seluruh domain terstruktur</p></div><b>{format(row.total_rows)} baris</b></div>)}</Panel>
        <Panel title="Tabel terbesar"><div className="space-y-2">{storage?.relations.slice(0,10).map((row:any)=><div key={row.name} className="flex justify-between border-b border-slate-100 pb-2 text-sm dark:border-slate-800"><span>{row.name}</span><b>{bytes(row.bytes)}</b></div>)}</div></Panel>
      </div>
      <div className="mt-6">
        <Panel title="Parameter legacy">{params.length ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{params.map((p)=><label key={p.key} className="block"><span className="mb-1 block font-mono text-xs text-slate-500">{p.key}</span><input defaultValue={p.value} onBlur={(e)=>e.target.value!==p.value&&saveParam({...p,value:e.target.value})} className="input w-full" /></label>)}</div> : <p className="text-sm text-slate-400">Belum ada parameter.</p>}</Panel>
      </div>
    </>}
  </>;
}
function Card({label,value}:{label:string;value:string}) { return <div className="card p-4"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{value}</p></div>; }
function Panel({title,children}:{title:string;children:React.ReactNode}) { return <section className="card"><h2 className="card-title mb-4">{title}</h2>{children}</section>; }
function format(value:number){return value.toLocaleString("id-ID");}
function bytes(value:number){const units=["B","KB","MB","GB"];let size=value,index=0;while(size>=1024&&index<units.length-1){size/=1024;index++;}return `${size.toFixed(index?1:0)} ${units[index]}`;}
