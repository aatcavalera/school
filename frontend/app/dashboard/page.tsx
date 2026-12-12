"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import AttendanceView from "@/components/dashboard/AttendanceView";
import MapelView from "@/components/dashboard/MapelView";
import { Field, Notice, daysAgo, periodLabel, today } from "@/components/dashboard/ui";
import { apiFetch } from "@/lib/api";

type Filters = { jenjang: string[]; kelas: string[]; wali_kelas: string[]; tahun_ajaran: string[] };
type MapelFilters = { jenjang: string[]; kelas: string[]; mata_pelajaran: string[]; guru: string[] };
type School = { id: string; code: string; name: string; is_active: boolean };
type SchoolOverview = {
  id: string; name: string; latest_attendance_date: string | null; last_sync_at: string | null;
  total_students: number; observed_students: number; present: number; absent: number;
  attendance_rate: number; pending_check_in: number; sync_status: string;
};
type Mode = "siswa" | "guru" | "mapel";
const MODE_LABEL: Record<Mode, string> = { siswa: "Dashboard Siswa", guru: "Dashboard Guru", mapel: "Monitoring Mapel" };

export default function DashboardPage() {
  const [mode, setMode] = useState<Mode>("siswa");
  const [schools, setSchools] = useState<School[]>([]);
  const [overview, setOverview] = useState<SchoolOverview[]>([]);
  const [schoolId, setSchoolId] = useState("");

  useEffect(() => {
    Promise.all([apiFetch("/api/sync/schools"), apiFetch("/api/dashboard/overview")])
      .then(([schoolRows, overviewData]) => {
        setSchools(schoolRows);
        setOverview(overviewData.schools);
        if (schoolRows.length) setSchoolId(schoolRows[0].id);
      })
      .catch(() => {});
  }, []);

  return (
    <AppShell>
      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {overview.map((school) => (
          <button
            key={school.id}
            onClick={() => setSchoolId(school.id)}
            className={`rounded-xl border p-4 text-left shadow-sm transition ${
              schoolId === school.id
                ? "border-blue-500 bg-blue-50 ring-2 ring-blue-500/10 dark:bg-blue-950/30"
                : "border-slate-200 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{school.name}</p>
                <p className="mt-1 text-xs text-slate-500">{school.total_students.toLocaleString("id-ID")} siswa</p>
              </div>
              <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${school.sync_status === "healthy" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>
                {school.sync_status === "healthy" ? "Tersinkron" : "Menunggu"}
              </span>
            </div>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <p className="text-2xl font-bold text-blue-700 dark:text-blue-300">{school.attendance_rate}%</p>
                <p className="text-[11px] text-slate-400">sudah check-in dari {school.observed_students} record</p>
                {school.pending_check_in > 0 && <p className="text-[11px] font-medium text-amber-600">{school.pending_check_in} belum check-in</p>}
              </div>
              <p className="text-right text-[11px] text-slate-400">Data terakhir<br />{school.latest_attendance_date || "Belum tersedia"}</p>
            </div>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-900">
          {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold transition ${
                mode === m ? "bg-white text-blue-700 shadow-sm dark:bg-slate-800 dark:text-blue-300" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {schools.length > 1 && (
            <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="input min-w-48">
              {schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
            </select>
          )}
          <Link href={schoolId ? `/tv?school=${encodeURIComponent(schoolId)}` : "/tv"} target="_blank" className="btn-secondary inline-flex items-center gap-1.5">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
            Mode TV
          </Link>
        </div>
      </div>

      {schoolId && (mode === "siswa" ? <SiswaDashboard schoolId={schoolId} /> : mode === "guru" ? <GuruDashboard schoolId={schoolId} /> : <MapelDashboard schoolId={schoolId} />)}
    </AppShell>
  );
}

function DateRange({ start, end, onChange }: { start: string; end: string; onChange: (start: string, end: string) => void }) {
  const presets: [string, () => [string, string]][] = [
    ["Hari ini", () => [today(), today()]],
    ["7 hari", () => [daysAgo(6), today()]],
    ["30 hari", () => [daysAgo(29), today()]],
    ["Bulan ini", () => [`${today().slice(0, 8)}01`, today()]],
  ];
  return (
    <>
      <Field label="Dari Tanggal">
        <input type="date" value={start} max={end || undefined} onChange={(e) => onChange(e.target.value, end && e.target.value > end ? e.target.value : end)} className="input" />
      </Field>
      <Field label="Sampai Tanggal">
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

function SiswaDashboard({ schoolId }: { schoolId: string }) {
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
          {filters.wali_kelas.length > 0 && <Select label="Wali Kelas" value={waliKelas} onChange={setWaliKelas} options={filters.wali_kelas} />}
          <Select label="Tahun Ajaran" value={tahunAjaran} onChange={setTahunAjaran} options={filters.tahun_ajaran} />
          <button onClick={() => setApplied((n) => n + 1)} className="btn-primary">Terapkan</button>
          <button onClick={reset} className="btn-secondary">Reset Filter</button>
        </div>
      </div>
      <Status loading={loading} data={data} errorMsg={errorMsg} />
      {data && <AttendanceView data={data} kind="siswa" />}
    </>
  );
}

function GuruDashboard({ schoolId }: { schoolId: string }) {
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
          <button onClick={() => { setStart(""); setEnd(""); setTimeout(() => setApplied((n) => n + 1), 0); }} className="btn-secondary">Reset Filter</button>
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

function MapelDashboard({ schoolId }: { schoolId: string }) {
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
          <Select label="Mata Pelajaran" value={mapel} onChange={setMapel} options={filters.mata_pelajaran} />
          <Select label="Guru" value={guru} onChange={setGuru} options={filters.guru} />
          <button onClick={() => setApplied((n) => n + 1)} className="btn-primary">Terapkan</button>
          <button onClick={reset} className="btn-secondary">Reset Filter</button>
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
