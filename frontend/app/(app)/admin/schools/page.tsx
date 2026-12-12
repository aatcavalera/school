"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

type SchoolRow = {
  id: string; code: string; name: string; category: string | null; is_active: boolean; last_sync_at: string | null;
  connection?: { enabled: boolean; last_error: string | null; last_verified_at: string | null; username: string | null } | null;
};
const CATEGORIES = ["SMA", "SMK", "SMP", "SD", "Lainnya"];

export default function AdminSchoolsPage() {
  const [schools, setSchools] = useState<SchoolRow[] | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function refresh() {
    try {
      setSchools(await apiFetch("/api/admin/users/schools"));
    } catch (err: any) {
      setSchools([]);
      setMsg({ type: "err", text: err.message });
    }
  }
  useEffect(() => { refresh(); }, []);

  async function act(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn();
      setMsg({ type: "ok", text: ok });
      await refresh();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  }

  return (
    <>
      {msg && (
        <p role={msg.type === "err" ? "alert" : "status"} className={`mb-4 rounded-lg px-4 py-3 text-sm ${msg.type === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
          {msg.text}
        </p>
      )}
      {schools === null ? <div className="h-48 animate-pulse rounded-xl bg-slate-200/70" /> : <SchoolsPanel schools={schools} act={act} />}
    </>
  );
}

function SchoolsPanel({ schools, act }: { schools: SchoolRow[]; act: (fn: () => Promise<unknown>, ok: string) => Promise<void> }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [category, setCategory] = useState("");
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editUser, setEditUser] = useState("");
  const [editPass, setEditPass] = useState("");

  async function addSchool(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    await act(
      () => apiFetch("/api/admin/users/schools", {
        method: "POST",
        body: JSON.stringify({ username, password, category: category || null }),
      }).then((r: any) => { setUsername(""); setPassword(""); setCategory(""); return r; }),
      "Sekolah berhasil ditambahkan. Sinkronisasi awal berjalan di latar belakang (sekitar 5-15 menit sampai data tampil).",
    );
    setSaving(false);
  }

  async function saveConnection(schoolId: string) {
    setSaving(true);
    await act(
      () => apiFetch(`/api/admin/users/schools/${schoolId}/connection`, { method: "PUT", body: JSON.stringify({ username: editUser, password: editPass }) })
        .then(() => { setEditId(null); setEditPass(""); }),
      "Akun School ID diperbarui dan berhasil login.",
    );
    setSaving(false);
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[22rem_minmax(0,1fr)]">
      <form onSubmit={addSchool} className="card space-y-3 xl:sticky xl:top-24">
        <h2 className="card-title">Tambah sekolah</h2>
        <p className="text-xs leading-relaxed text-slate-500">
          Masukkan akun login School ID (dashboard.skul.id) milik sekolah. Nama sekolah diambil otomatis setelah login berhasil; password disimpan terenkripsi.
        </p>
        <div className="space-y-3">
          <input placeholder="Username School ID" value={username} onChange={(e) => setUsername(e.target.value)} required className="input w-full" autoComplete="off" />
          <input type="password" placeholder="Password School ID" value={password} onChange={(e) => setPassword(e.target.value)} required className="input w-full" autoComplete="new-password" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="input w-full">
            <option value="">Kategori (opsional)</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button type="submit" disabled={saving} className="btn-primary w-full">{saving ? "Memeriksa login…" : "Tambah sekolah"}</button>
        </div>
      </form>

      <section className="card min-w-0">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="card-title">Sekolah terdaftar</h2>
          <span className="text-sm text-slate-500">{schools.length} sekolah</span>
        </div>
      <div className="space-y-2">
        {schools.map((s) => (
          <div key={s.id} className={`rounded-lg border px-4 py-3 dark:border-slate-800 ${s.is_active ? "border-slate-100" : "border-slate-100 bg-slate-50 opacity-70 dark:bg-slate-900/50"}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {s.name}
                  {!s.is_active && <span className="ml-2 rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">Nonaktif</span>}
                </p>
                <p className="text-[11px] text-slate-400">
                  {s.code} · akun {s.connection?.username || "-"} · sinkron terakhir {s.last_sync_at ? new Date(s.last_sync_at).toLocaleString("id-ID") : "belum pernah"}
                </p>
                {s.connection?.last_error && <p className="text-[11px] text-red-600">{s.connection.last_error}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={s.category || ""}
                  onChange={(e) => e.target.value && act(() => apiFetch(`/api/admin/users/schools/${s.id}/category`, { method: "PUT", body: JSON.stringify({ category: e.target.value }) }), "Kategori sekolah diperbarui.")}
                  className="input text-xs"
                >
                  <option value="" disabled>Kategori</option>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <button
                  onClick={() => { setEditId(editId === s.id ? null : s.id); setEditUser(s.connection?.username || ""); setEditPass(""); }}
                  className="btn-secondary text-xs"
                >
                  Ganti akun School ID
                </button>
                <button
                  onClick={() => {
                    if (s.is_active && !window.confirm(`Nonaktifkan ${s.name}? Sinkronisasi berhenti dan sekolah disembunyikan dari dashboard. Data tidak dihapus.`)) return;
                    act(() => apiFetch(`/api/admin/users/schools/${s.id}/active`, { method: "PUT", body: JSON.stringify({ is_active: !s.is_active }) }), s.is_active ? "Sekolah dinonaktifkan." : "Sekolah diaktifkan kembali.");
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${s.is_active ? "border-red-200 text-red-600 hover:bg-red-50" : "border-green-200 text-green-700 hover:bg-green-50"}`}
                >
                  {s.is_active ? "Nonaktifkan" : "Aktifkan"}
                </button>
              </div>
            </div>
            {editId === s.id && (
              <form onSubmit={(e) => { e.preventDefault(); saveConnection(s.id); }} className="mt-2 flex flex-wrap items-center gap-2">
                <input value={editUser} onChange={(e) => setEditUser(e.target.value)} placeholder="Username School ID" required className="input text-xs" autoComplete="off" />
                <input type="password" value={editPass} onChange={(e) => setEditPass(e.target.value)} placeholder="Password School ID" required className="input text-xs" autoComplete="new-password" />
                <button type="submit" disabled={saving} className="btn-primary text-xs">{saving ? "Memeriksa..." : "Simpan & uji login"}</button>
              </form>
            )}
          </div>
        ))}
        {schools.length === 0 && <p className="py-8 text-center text-sm text-slate-400">Belum ada sekolah terdaftar.</p>}
      </div>
      </section>
    </div>
  );
}
