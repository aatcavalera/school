"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Panel, format } from "@/components/analytics/shared";

export function defaultSemesterStart(): string {
  const now = new Date();
  const year = now.getFullYear();
  // Semester ganjil: Juli-Des, semester genap: Jan-Jun.
  const start = now.getMonth() >= 6 ? new Date(year, 6, 1) : new Date(year, 0, 1);
  return start.toISOString().slice(0, 10);
}

export function RecapDownloadPanel({ schoolId }: { schoolId: string }) {
  const [start, setStart] = useState(defaultSemesterStart());
  const [end, setEnd] = useState(new Date().toISOString().slice(0, 10));

  const url = `/api/analytics/attendance-recap.csv?school_id=${encodeURIComponent(schoolId)}&start=${start}&end=${end}`;
  const invalid = !start || !end || end < start;

  return (
    <Panel title="Rekap kehadiran per siswa">
      <p className="mb-4 text-sm text-slate-500">
        Jumlah Hadir, Terlambat, Sakit, Izin, dan Alpa per siswa dalam rentang tanggal. Cocok untuk penilaian
        per semester. File dibuat saat diunduh dan tidak disimpan di server.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Dari tanggal</label>
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="input" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Sampai tanggal</label>
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="input" />
        </div>
        {invalid ? (
          <span className="rounded-lg bg-slate-100 px-4 py-1.5 text-sm font-semibold text-slate-400 dark:bg-slate-800">
            Unduh rekap (CSV)
          </span>
        ) : (
          <a href={url} className="btn-primary inline-flex">Unduh rekap (CSV)</a>
        )}
      </div>
      {invalid && <p className="mt-2 text-xs text-red-500">Tanggal akhir harus sama atau setelah tanggal awal.</p>}
    </Panel>
  );
}

export type GenderReviewItem = { entity_type: "student" | "teacher"; source_uuid: string; name: string; detail: string | null; suggested_gender: string | null; confidence: number };

export function GenderReviewPanel({ schoolId, onCorrected }: { schoolId: string; onCorrected: () => void }) {
  const [items, setItems] = useState<GenderReviewItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  function load() {
    setLoading(true);
    apiFetch(`/api/analytics/gender-review?school_id=${encodeURIComponent(schoolId)}`)
      .then((res) => { setItems(res.items); setTotal(res.total_unresolved); })
      .finally(() => setLoading(false));
  }

  useEffect(() => { if (schoolId) load(); }, [schoolId]);

  async function correct(item: GenderReviewItem, gender: "Laki-laki" | "Perempuan") {
    const key = `${item.entity_type}:${item.source_uuid}`;
    setSavingKey(key);
    try {
      await apiFetch(`/api/analytics/gender-override?school_id=${encodeURIComponent(schoolId)}`, {
        method: "PUT",
        body: JSON.stringify({ entity_type: item.entity_type, source_uuid: item.source_uuid, gender }),
      });
      setItems((prev) => prev.filter((row) => !(row.entity_type === item.entity_type && row.source_uuid === item.source_uuid)));
      setTotal((prev) => prev - 1);
      onCorrected();
    } finally {
      setSavingKey(null);
    }
  }

  if (loading) return null;
  if (items.length === 0) return null;

  return (
    <section className="card mb-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="card-title">Koreksi jenis kelamin</h2>
        <span className="text-sm text-slate-500">{format(total)} perlu ditinjau</span>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        Nama di bawah ini tidak memiliki jenis kelamin resmi dari School ID. Sistem menebak dari pola nama —
        konfirmasi atau perbaiki sekali, tersimpan permanen dan tidak akan ditebak ulang.
      </p>
      <div className="max-h-80 space-y-2 overflow-y-auto">
        {items.map((item) => {
          const key = `${item.entity_type}:${item.source_uuid}`;
          return (
            <div
              key={key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800"
            >
              <div>
                <p className="text-sm font-medium">
                  {item.name}
                  <span className="ml-2 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800">
                    {item.entity_type === "student" ? "Siswa" : "Guru"}
                  </span>
                </p>
                <p className="text-[11px] text-slate-400">
                  {item.detail ? `${item.detail} · ` : ""}
                  {item.suggested_gender
                    ? `Tebakan: ${item.suggested_gender} (${Math.round(item.confidence * 100)}%)`
                    : "Tidak dapat ditebak dari nama"}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  disabled={savingKey === key}
                  onClick={() => correct(item, "Laki-laki")}
                  className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
                >
                  Laki-laki
                </button>
                <button
                  disabled={savingKey === key}
                  onClick={() => correct(item, "Perempuan")}
                  className="rounded-lg border border-pink-200 bg-pink-50 px-3 py-1.5 text-xs font-semibold text-pink-700 transition hover:bg-pink-100 disabled:opacity-50"
                >
                  Perempuan
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
