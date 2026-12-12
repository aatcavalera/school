"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import AttendanceView from "@/components/dashboard/AttendanceView";
import TeacherView from "@/components/dashboard/TeacherView";
import MapelView from "@/components/dashboard/MapelView";
import { periodLabel, today } from "@/components/dashboard/ui";
import { apiFetch } from "@/lib/api";
import { KraniumMark } from "@/components/brand/Kranium";

type View = "siswa" | "guru" | "mapel";
const VIEW_TITLE: Record<View, string> = {
  siswa: "Dashboard Monitoring Absensi Siswa",
  guru: "Monitoring Kehadiran Mengajar Guru",
  mapel: "Monitoring Mapel",
};
type School = { id: string; name: string };

/**
 * Tampilan TV: layar penuh, data diperbarui otomatis, berganti antar dashboard.
 * Parameter URL: ?school=<id>&views=siswa,guru,mapel&rotate=30&refresh=60
 */
export default function TvPage() {
  return (
    <Suspense fallback={null}>
      <TvScreen />
    </Suspense>
  );
}

function TvScreen() {
  const params = useSearchParams();
  const views = (params.get("views") || "siswa,guru,mapel").split(",").filter((v): v is View => v in VIEW_TITLE);
  const rotateSec = Math.max(10, Number(params.get("rotate")) || 30);
  const refreshSec = Math.max(30, Number(params.get("refresh")) || 60);

  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState(params.get("school") || "");
  const [data, setData] = useState<Partial<Record<View, any>>>({});
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [offline, setOffline] = useState(false);
  const [index, setIndex] = useState(0);
  const [now, setNow] = useState(new Date());
  const [paused, setPaused] = useState(false);
  const wakeLock = useRef<any>(null);

  useEffect(() => {
    apiFetch("/api/sync/schools").then((rows: School[]) => {
      setSchools(rows);
      setSchoolId((current) => (current && rows.some((s) => s.id === current) ? current : rows[0]?.id || ""));
    }).catch(() => setOffline(true));
  }, []);

  const refresh = useCallback(async () => {
    if (!schoolId) return;
    const sid = encodeURIComponent(schoolId);
    const urls: Record<View, string> = {
      siswa: `/api/dashboard?school_id=${sid}`,
      guru: `/api/dashboard/guru?school_id=${sid}&start=${today()}&end=${today()}`,
      mapel: `/api/dashboard/guru-siswa?school_id=${sid}&start=${today()}&end=${today()}`,
    };
    const results = await Promise.allSettled(views.map((v) => apiFetch(urls[v])));
    const next: Partial<Record<View, any>> = {};
    results.forEach((r, i) => { if (r.status === "fulfilled") next[views[i]] = r.value; });
    setData((prev) => ({ ...prev, ...next }));
    setOffline(results.some((r) => r.status === "rejected"));
    if (Object.keys(next).length) setUpdatedAt(new Date());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId, views.join(",")]);

  useEffect(() => {
    setData({});
    refresh();
    const timer = setInterval(refresh, refreshSec * 1000);
    return () => clearInterval(timer);
  }, [refresh, refreshSec]);

  useEffect(() => {
    const clock = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(clock);
  }, []);

  useEffect(() => {
    if (paused || views.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % views.length), rotateSec * 1000);
    return () => clearInterval(timer);
  }, [paused, views.length, rotateSec]);

  // Cegah layar TV/monitor tidur selama dashboard tampil.
  useEffect(() => {
    async function lock() {
      try { wakeLock.current = await (navigator as any).wakeLock?.request("screen"); } catch { /* tidak didukung */ }
    }
    lock();
    const onVisible = () => document.visibilityState === "visible" && lock();
    document.addEventListener("visibilitychange", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); wakeLock.current?.release?.(); };
  }, []);

  // Muat ulang halaman sekali sehari (dini hari) agar versi aplikasi selalu terbaru.
  useEffect(() => {
    const started = new Date().toDateString();
    const timer = setInterval(() => { if (new Date().toDateString() !== started) window.location.reload(); }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const view = views[index % Math.max(views.length, 1)];
  const current = view ? data[view] : null;
  const school = schools.find((s) => s.id === schoolId);

  return (
    <div className="min-h-screen bg-[#eef4fb] dark:bg-slate-950">
      <header className="flex items-center justify-between gap-6 bg-brand-navy bg-[radial-gradient(80%_120%_at_100%_0%,rgba(0,181,255,0.22),transparent_60%)] px-6 py-3 text-white">
        <div className="flex items-center gap-4">
          <KraniumMark size={44} />
          <div>
            <h1 className="text-2xl font-extrabold uppercase tracking-wide">{view ? VIEW_TITLE[view] : "Dashboard"}</h1>
            {schools.length > 1 ? (
              <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="mt-0.5 cursor-pointer bg-transparent text-lg font-bold text-cyan-300 outline-none">
                {schools.map((s) => <option key={s.id} value={s.id} className="text-slate-900">{s.name}</option>)}
              </select>
            ) : (
              <p className="text-lg font-bold text-cyan-300">{school?.name || ""}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-6 text-right">
          {current?.periode && (
            <div>
              <p className="text-[11px] uppercase text-blue-200">Data</p>
              <p className="text-lg font-bold">{periodLabel(current.periode)}</p>
            </div>
          )}
          <div>
            <p className="text-lg font-bold">{now.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
            <p className="text-2xl font-bold tabular-nums">{now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</p>
          </div>
          <div className="border-l border-white/20 pl-6">
            <p className="text-[11px] uppercase text-blue-200">Update terakhir</p>
            <p className="text-sm font-semibold tabular-nums">{updatedAt ? updatedAt.toLocaleTimeString("id-ID") : "—"}</p>
            {offline && <p className="text-xs font-semibold text-amber-300">Koneksi terganggu – mencoba lagi</p>}
          </div>
          <button
            onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
            title="Layar penuh"
            className="rounded-lg bg-white/10 p-2 hover:bg-white/20"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></svg>
          </button>
        </div>
      </header>

      <main className="p-4">
        {!current ? (
          <div className="py-32 text-center text-lg text-slate-400">{schoolId ? "Memuat data…" : "Tidak ada sekolah yang dapat ditampilkan untuk akun ini."}</div>
        ) : view === "mapel" ? (
          <MapelView data={current} tv />
        ) : view === "guru" ? (
          <TeacherView data={current} tv />
        ) : (
          <AttendanceView data={current} kind={view} tv />
        )}
      </main>

      <footer className="flex items-center justify-between px-6 pb-3 text-xs text-slate-500">
        <span>Sumber data: School ID (skul.id) · diperbarui otomatis setiap {refreshSec} detik</span>
        <div className="flex items-center gap-2">
          {views.map((v, i) => (
            <button key={v} onClick={() => setIndex(i)} className={`rounded-full px-3 py-1 font-semibold ${i === index % views.length ? "bg-[#0b1f4d] text-white" : "bg-white text-slate-500"}`}>
              {VIEW_TITLE[v].replace("Dashboard Monitoring ", "")}
            </button>
          ))}
          {views.length > 1 && (
            <button onClick={() => setPaused((p) => !p)} className="rounded-full bg-white px-3 py-1 font-semibold text-slate-500">
              {paused ? "▶ Putar" : "❚❚ Jeda"}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
