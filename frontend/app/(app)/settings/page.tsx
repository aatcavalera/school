"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, hasSchoolRole } from "@/lib/api";
import { SchoolGate, useSchool } from "@/lib/school";

type SyncRun = {
  id: string; domain: string; started_at: string; status: string;
  rows_seen: number; rows_inserted: number; rows_updated: number; rows_unchanged: number;
};
type Msg = { type: "ok" | "err"; text: string } | null;

const DOMAIN_LABEL: Record<string, string> = {
  school_years: "Tahun ajaran", students: "Siswa", teachers: "Guru", classes: "Kelas", subjects: "Mata pelajaran",
  schedules: "Jadwal pelajaran", student_attendance_summary: "Ringkasan presensi", student_attendance_daily: "Presensi siswa",
  teacher_attendance_daily: "Presensi guru", class_attendances: "Presensi mapel",
};
const MANUAL_SYNC = ["student_attendance_daily", "teacher_attendance_daily", "class_attendances"];

export default function SettingsPage() {
  return <SchoolGate>{(schoolId) => <SchoolSettings key={schoolId} schoolId={schoolId} />}</SchoolGate>;
}

function SchoolSettings({ schoolId }: { schoolId: string }) {
  const { me, school } = useSchool();
  const canEditHours = hasSchoolRole(me, schoolId, "school_admin");
  const canSync = hasSchoolRole(me, schoolId, "operator");

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <SyncSection schoolId={schoolId} canSync={canSync} schoolName={school?.name} />
      <HoursSection schoolId={schoolId} canEdit={canEditHours} />
    </div>
  );
}

function HoursSection({ schoolId, canEdit }: { schoolId: string; canEdit: boolean }) {
  const [startTime, setStartTime] = useState("");
  const [cutoffTime, setCutoffTime] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch(`/api/settings/school-hours?school_id=${encodeURIComponent(schoolId)}`)
      .then((h) => { setStartTime(h.school_start_time || ""); setCutoffTime(h.late_cutoff_time || ""); })
      .catch((e) => setMsg({ type: "err", text: e.message }));
  }, [schoolId]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      await apiFetch(`/api/settings/school-hours?school_id=${encodeURIComponent(schoolId)}`, {
        method: "PUT",
        body: JSON.stringify({ school_start_time: startTime, late_cutoff_time: cutoffTime }),
      });
      setMsg({ type: "ok", text: "Jam sekolah tersimpan." });
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card h-fit">
      <h2 className="card-title">Jam sekolah</h2>
      <p className="card-desc">Dipakai untuk menentukan siswa terlambat dari jam clock-in.</p>
      <form onSubmit={save} className="mt-5 space-y-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Jam masuk</span>
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required disabled={!canEdit} className="input w-full" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Batas terlambat</span>
          <input type="time" value={cutoffTime} onChange={(e) => setCutoffTime(e.target.value)} required disabled={!canEdit} className="input w-full" />
        </label>
        {canEdit ? (
          <button type="submit" disabled={saving} className="btn-primary w-full">{saving ? "Menyimpan…" : "Simpan jam sekolah"}</button>
        ) : (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">Hanya Admin Sekolah yang dapat mengubah jam sekolah.</p>
        )}
        {msg && <Message msg={msg} />}
      </form>
    </section>
  );
}

function SyncSection({ schoolId, canSync, schoolName }: { schoolId: string; canSync: boolean; schoolName?: string }) {
  const [runs, setRuns] = useState<SyncRun[] | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [alerts, setAlerts] = useState<{ severity: string; message: string; domain?: string; school_id?: string }[]>([]);

  const load = useCallback(() => {
    apiFetch(`/api/sync/runs?school_id=${encodeURIComponent(schoolId)}`).then(setRuns).catch((e) => { setRuns([]); setMsg({ type: "err", text: e.message }); });
  }, [schoolId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    apiFetch("/api/operations/status")
      .then((st) => setAlerts(st.alerts.filter((a: any) => !a.school_id || a.school_id === schoolId)))
      .catch(() => {});
  }, [schoolId]);

  async function syncNow() {
    setBusy(true);
    setMsg(null);
    try {
      for (const domain of MANUAL_SYNC) {
        await apiFetch("/api/sync/enqueue", { method: "POST", body: JSON.stringify({ school_id: schoolId, domain }) });
      }
      setMsg({ type: "ok", text: "Sinkronisasi presensi masuk antrean. Riwayat diperbarui dalam 1–2 menit." });
      setTimeout(load, 15000);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const last = runs?.find((r) => r.status === "success");

  return (
    <section className="card min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="card-title">Sinkronisasi School ID</h2>
          <p className="card-desc">
            Data {schoolName || "sekolah"} diperbarui otomatis; presensi setiap 5 menit pada jam sekolah.
            {last && <> Sinkron berhasil terakhir: <b className="font-medium text-slate-700">{new Date(last.started_at).toLocaleString("id-ID")}</b>.</>}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="btn-secondary">Muat ulang</button>
          {canSync && <button onClick={syncNow} disabled={busy} className="btn-primary">{busy ? "Mengantrekan…" : "Sinkron sekarang"}</button>}
        </div>
      </div>
      {msg && <div className="mt-4"><Message msg={msg} /></div>}
      {alerts.length > 0 && (
        <ul className="mt-4 space-y-2">
          {alerts.map((a, i) => (
            <li key={i} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${a.severity === "critical" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.severity === "critical" ? "bg-red-500" : "bg-amber-500"}`} />
              <span>{a.domain ? <b className="font-medium">{DOMAIN_LABEL[a.domain] || a.domain}: </b> : null}{a.message}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500 dark:border-slate-800">
              <th className="py-2 pr-3 font-medium">Waktu</th>
              <th className="py-2 pr-3 font-medium">Data</th>
              <th className="py-2 pr-3 text-right font-medium">Dibaca</th>
              <th className="py-2 pr-3 text-right font-medium">Baru</th>
              <th className="py-2 pr-3 text-right font-medium">Berubah</th>
              <th className="py-2 pr-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {runs === null && Array.from({ length: 6 }).map((_, i) => (
              <tr key={i}><td colSpan={6} className="py-2"><div className="h-5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" /></td></tr>
            ))}
            {runs?.map((r) => (
              <tr key={r.id} className="border-b border-slate-50 last:border-0 dark:border-slate-800/50">
                <td className="whitespace-nowrap py-2 pr-3 text-slate-500">{new Date(r.started_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</td>
                <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-100">{DOMAIN_LABEL[r.domain] || r.domain}</td>
                <td className="py-2 pr-3 text-right">{r.rows_seen.toLocaleString("id-ID")}</td>
                <td className="py-2 pr-3 text-right">{r.rows_inserted.toLocaleString("id-ID")}</td>
                <td className="py-2 pr-3 text-right">{r.rows_updated.toLocaleString("id-ID")}</td>
                <td className="py-2 pr-3"><StatusBadge status={r.status} /></td>
              </tr>
            ))}
            {runs?.length === 0 && (
              <tr><td colSpan={6} className="py-10 text-center text-sm text-slate-400">Belum ada riwayat sinkronisasi untuk sekolah ini.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    success: ["Berhasil", "bg-emerald-50 text-emerald-700 ring-emerald-600/20"],
    running: ["Berjalan", "bg-blue-50 text-blue-700 ring-blue-600/20"],
    partial: ["Sebagian", "bg-amber-50 text-amber-700 ring-amber-600/20"],
  };
  const [label, cls] = map[status] || ["Gagal", "bg-red-50 text-red-700 ring-red-600/20"];
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}>{label}</span>;
}

function Message({ msg }: { msg: NonNullable<Msg> }) {
  return (
    <p role={msg.type === "err" ? "alert" : "status"} className={`rounded-lg px-3 py-2 text-sm ${msg.type === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
      {msg.text}
    </p>
  );
}
