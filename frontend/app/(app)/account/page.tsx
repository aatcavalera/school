"use client";

import { useState } from "react";
import { ROLE_LABEL } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useSchool } from "@/lib/school";

export default function AccountPage() {
  const { me, schools } = useSchool();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (newPassword !== confirm) {
      setMsg({ type: "err", text: "Konfirmasi password tidak sama." });
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/auth/change-password", { method: "POST", body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }) });
      setMsg({ type: "ok", text: "Password diperbarui." });
      setOldPassword(""); setNewPassword(""); setConfirm("");
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const access = me?.school_roles || {};

  return (
    <div className="grid max-w-5xl grid-cols-1 items-start gap-5 lg:grid-cols-2">
      <section className="card">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-royal to-brand-cyan text-sm font-bold text-white">
            {(me?.username || "?").slice(0, 2).toUpperCase()}
          </div>
          <div>
            <p className="text-lg font-semibold text-slate-900 dark:text-white">{me?.username}</p>
            <p className="text-sm text-slate-500">{me ? ROLE_LABEL[me.role] || me.role : ""}</p>
          </div>
        </div>
        <h3 className="mt-6 text-sm font-medium text-slate-700 dark:text-slate-200">Akses sekolah</h3>
        <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {schools.map((s) => (
            <li key={s.id} className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-slate-800 dark:text-slate-100">{s.name}</span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800">
                {ROLE_LABEL[(access as Record<string, string>)[s.id]] || "Viewer Sekolah"}
              </span>
            </li>
          ))}
          {schools.length === 0 && <li className="py-3 text-sm text-slate-400">Belum ada akses sekolah.</li>}
        </ul>
      </section>

      <section className="card">
        <h2 className="card-title">Ganti password</h2>
        <p className="card-desc">Minimal 10 karakter. Sesi lain tetap aktif sampai kedaluwarsa.</p>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Password saat ini</span>
            <input type="password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} required autoComplete="current-password" className="input w-full" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Password baru</span>
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={10} autoComplete="new-password" className="input w-full" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Ulangi password baru</span>
            <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={10} autoComplete="new-password" className="input w-full" />
          </label>
          <button type="submit" disabled={saving} className="btn-primary w-full">{saving ? "Menyimpan…" : "Perbarui password"}</button>
          {msg && (
            <p role={msg.type === "err" ? "alert" : "status"} className={`rounded-lg px-3 py-2 text-sm ${msg.type === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{msg.text}</p>
          )}
        </form>
      </section>
    </div>
  );
}
