"use client";

import { useCallback, useEffect, useState } from "react";
import AttendanceView from "@/components/dashboard/AttendanceView";
import MapelView from "@/components/dashboard/MapelView";
import { Field, Notice, daysAgo, periodLabel, today } from "@/components/dashboard/ui";
import { apiFetch } from "@/lib/api";

type Filters = { jenjang: string[]; kelas: string[]; wali_kelas: string[]; tahun_ajaran: string[] };
type MapelFilters = { jenjang: string[]; kelas: string[]; mata_pelajaran: string[]; guru: string[] };

function DateRange({ start, end, onChange }: { start: string; end: string; onChange: (start: string, end: string) => void }) {
  const presets: [string, () => [string, string]][] = [
    ["Hari ini", () => [today(), today()]],
    ["7 hari", () => [daysAgo(6), today()]],
    ["30 hari", () => [daysAgo(29), today()]],
    ["Bulan ini", () => [`${today().slice(0, 8)}01`, today()]],
  ];
  return (
    <>
      <Field label="Dari tanggal">
        <input type="date" value={start} max={end || undefined} onChange={(e) => onChange(e.target.value, end && e.target.value > end ? e.target.value : end)} className="input" />
      </Field>
      <Field label="Sampai tanggal">
        <input type="date" value={end} min={start || undefined} onChange={(e) => onChange(start && e.target.value < start ? e.target.value : start, e.target.value)} className="input" />
      </Field>
      <div className="flex gap-1 self-end">
        {presets.map(([label, range]) => (
          <button key={label} type="button" onClick={() => onChange(...range())} className="rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

function useDashboard(url: string | null) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      setData(await apiFetch(url));
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoading(false);
    }
  }, [url]);
  return { data, loading, errorMsg, load };
}

function Status({ loading, data, errorMsg }: { loading: boolean; data: any; errorMsg: string | null }) {
  return (
    <>
      {errorMsg && <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{errorMsg}</div>}
      {loading && !data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />)}
        </div>
      )}
    </>
  );
}

export function SiswaDashboard({ schoolId }: { schoolId: string }) {
  const [filters, setFilters] = useState<Filters>({ jenjang: [], kelas: [], wali_kelas: [], tahun_ajaran: [] });
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [jenjang, setJenjang] = useState("Semua");
  const [kelas, setKelas] = useState("Semua");
  const [waliKelas, setWaliKelas] = useState("Semua");
  const [tahunAjaran, setTahunAjaran] = useState("Semua");
  const [applied, setApplied] = useState(0);

  const qs = new URLSearchParams({ school_id: schoolId, jenjang, kelas, wali_kelas: waliKelas, tahun_ajaran: tahunAjaran });
  if (start) qs.set("start", start);
  if (end) qs.set("end", end);
  const { data, loading, errorMsg, load } = useDashboard(`/api/dashboard?${qs.toString()}`);

  useEffect(() => {
    apiFetch(`/api/dashboard/filters?school_id=${encodeURIComponent(schoolId)}`).then(setFilters).catch(() => {});
    setJenjang("Semua"); setKelas("Semua"); setWaliKelas("Semua"); setTahunAjaran("Semua"); setStart(""); setEnd("");
    setApplied((n) => n + 1);
  }, [schoolId]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (applied) load(); }, [applied]);
  useEffect(() => {
    if (data?.periode && !start && !end) { setStart(data.periode.start); setEnd(data.periode.end); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  function reset() {
    setJenjang("Semua"); setKelas("Semua"); setWaliKelas("Semua"); setTahunAjaran("Semua"); setStart(""); setEnd("");
    setTimeout(() => setApplied((n) => n + 1), 0);
  }

  return (
    <>
      <div className="mb-4 rounded-xl bg-white p-4 shadow-card dark:bg-slate-900">
        <div className="flex flex-wrap items-end gap-3">
          <DateRange start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e); }} />
          <Select label="Jenjang" value={jenjang} onChange={setJenjang} options={filters.jenjang} />
          <Select label="Kelas" value={kelas} onChange={setKelas} options={filters.kelas} />
          {filters.wali_kelas.length > 0 && <Select label="Wali kelas" value={waliKelas} onChange={setWaliKelas} options={filters.wali_kelas} />}
          <Select label="Tahun ajaran" value={tahunAjaran} onChange={setTahunAjaran} options={filters.tahun_ajaran} />
          <button onClick={() => setApplied((n) => n + 1)} className="btn-primary">Terapkan</button>
          <button onClick={reset} className="btn-secondary">Reset</button>
        </div>
      </div>
      <Status loading={loading} data={data} errorMsg={errorMsg} />
      {data && <AttendanceView data={data} kind="siswa" />}
    </>
  );
}

export function GuruDashboard({ schoolId }: { schoolId: string }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [applied, setApplied] = useState(0);
  const qs = new URLSearchParams({ school_id: schoolId });
  if (start) qs.set("start", start);
  if (end) qs.set("end", end);
  const { data, loading, errorMsg, load } = useDashboard(`/api/dashboard/guru?${qs.toString()}`);

  useEffect(() => { setStart(""); setEnd(""); setApplied((n) => n + 1); }, [schoolId]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (applied) load(); }, [applied]);
  useEffect(() => {
    if (data?.periode && !start && !end) { setStart(data.periode.start); setEnd(data.periode.end); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  return (
    <>
      <div className="mb-4 rounded-xl bg-white p-4 shadow-card dark:bg-slate-900">
        <div className="flex flex-wrap items-end gap-3">
          <DateRange start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e); }} />
          <button onClick={() => setApplied((n) => n + 1)} className="btn-primary">Terapkan</button>
          <button onClick={() => { setStart(""); setEnd(""); setTimeout(() => setApplied((n) => n + 1), 0); }} className="btn-secondary">Reset</button>
        </div>
      </div>
      <Status loading={loading} data={data} errorMsg={errorMsg} />
      {data && (
        <>
          <Notice tone="blue">
            <span className="mt-0.5">i</span>
            <p>Presensi masuk-pulang guru dari aplikasi School ID ({periodLabel(data.periode)}). Guru yang tidak melakukan presensi dan tidak mengajukan izin tercatat sebagai Alpha.</p>
          </Notice>
          <AttendanceView data={data} kind="guru" />
        </>
      )}
    </>
  );
}

export function MapelDashboard({ schoolId }: { schoolId: string }) {
  const [filters, setFilters] = useState<MapelFilters>({ jenjang: [], kelas: [], mata_pelajaran: [], guru: [] });
  const [start, setStart] = useState(daysAgo(6));
  const [end, setEnd] = useState(today());
  const [jenjang, setJenjang] = useState("Semua");
  const [kelas, setKelas] = useState("Semua");
  const [mapel, setMapel] = useState("Semua");
  const [guru, setGuru] = useState("Semua");
  const [applied, setApplied] = useState(0);
  const qs = new URLSearchParams({ school_id: schoolId, start, end, jenjang, kelas, mapel, guru });
  const { data, loading, errorMsg, load } = useDashboard(`/api/dashboard/guru-siswa?${qs.toString()}`);

  useEffect(() => {
    apiFetch(`/api/dashboard/guru-siswa/filters?school_id=${encodeURIComponent(schoolId)}`).then(setFilters).catch(() => {});
    setApplied((n) => n + 1);
  }, [schoolId]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (applied) load(); }, [applied]);

  function reset() {
    setStart(daysAgo(6)); setEnd(today()); setJenjang("Semua"); setKelas("Semua"); setMapel("Semua"); setGuru("Semua");
    setTimeout(() => setApplied((n) => n + 1), 0);
  }

  return (
    <>
      <div className="mb-4 rounded-xl bg-white p-4 shadow-card dark:bg-slate-900">
        <div className="flex flex-wrap items-end gap-3">
          <DateRange start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e); }} />
          <Select label="Jenjang" value={jenjang} onChange={setJenjang} options={filters.jenjang} />
          <Select label="Kelas" value={kelas} onChange={setKelas} options={filters.kelas} />
          <Select label="Mata pelajaran" value={mapel} onChange={setMapel} options={filters.mata_pelajaran} />
          <Select label="Guru" value={guru} onChange={setGuru} options={filters.guru} />
          <button onClick={() => setApplied((n) => n + 1)} className="btn-primary">Terapkan</button>
          <button onClick={reset} className="btn-secondary">Reset</button>
        </div>
      </div>
      <Status loading={loading} data={data} errorMsg={errorMsg} />
      {data && <MapelView data={data} />}
    </>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="input max-w-56">
        <option>Semua</option>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </Field>
  );
}
