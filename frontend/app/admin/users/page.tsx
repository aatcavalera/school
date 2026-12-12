"use client";

import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { apiFetch, loadMe, type Me } from "@/lib/api";

type SchoolGrant = { school_id: string; role: string };
type UserRow = { id: number; username: string; role: string; schools: SchoolGrant[]; diknas_categories: string[]; is_self: boolean };
type SchoolRow = {
  id: string; code: string; name: string; category: string | null; is_active: boolean; last_sync_at: string | null;
  connection?: { enabled: boolean; last_error: string | null; last_verified_at: string | null; username: string | null } | null;
};

const SCHOOL_ROLES = [
  { value: "school_admin", label: "Admin Sekolah", hint: "Lihat dashboard, sinkron manual, koreksi data, atur jam sekolah, kelola user viewer & operator sekolahnya" },
  { value: "operator", label: "Operator Sekolah", hint: "Lihat dashboard, sinkron manual, koreksi data gender" },
  { value: "viewer", label: "Viewer Sekolah", hint: "Hanya melihat dashboard & ekspor - cocok untuk akun layar TV" },
];
const GLOBAL_ROLES = [
  { value: "diknas", label: "Diknas (per kategori)", hint: "Melihat semua sekolah aktif dalam kategori terpilih (hanya baca)" },
  { value: "cluster", label: "Cluster (semua sekolah)", hint: "Melihat semua sekolah terdaftar (hanya baca)" },
  { value: "super_admin", label: "Super Admin", hint: "Akses penuh ke semua sekolah dan pengaturan" },
];
const ALL_ROLES = [...SCHOOL_ROLES, ...GLOBAL_ROLES, { value: "admin", label: "Administrator", hint: "" }];
const CATEGORIES = ["SMA", "SMK", "SMP", "SD", "Lainnya"];
const roleLabel = (r: string) => ALL_ROLES.find((x) => x.value === r)?.label || r;
const isSchoolRole = (r: string) => SCHOOL_ROLES.some((x) => x.value === r);

export default function AdminUsersPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [schools, setSchools] = useState<SchoolRow[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("viewer");
  const [newSchools, setNewSchools] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const isSuper = !!me?.is_super_admin;
  const roleOptions = isSuper ? [...SCHOOL_ROLES, ...GLOBAL_ROLES] : SCHOOL_ROLES.filter((r) => r.value !== "school_admin");

  async function refresh() {
    setError("");
    try {
      const [u, s] = await Promise.all([apiFetch("/api/admin/users"), apiFetch("/api/admin/users/schools")]);
      setUsers(u);
      setSchools(s);
      if (s.length === 1) setNewSchools([s[0].id]);
    } catch (err: any) {
      setError(err.message);
    }
  }

  useEffect(() => { loadMe().then(setMe).catch(() => {}); refresh(); }, []);

  function flash(type: "ok" | "err", text: string) {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 5000);
  }

  async function act(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn();
      flash("ok", ok);
      await refresh();
    } catch (err: any) {
      flash("err", err.message);
    }
  }

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    if (isSchoolRole(newRole) && newSchools.length === 0) {
      flash("err", "Pilih minimal satu sekolah untuk user ini.");
      return;
    }
    setCreating(true);
    await act(
      () => apiFetch("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({ username: newUsername, password: newPassword, role: newRole, school_ids: isSchoolRole(newRole) ? newSchools : [] }),
      }).then(() => { setNewUsername(""); setNewPassword(""); setNewRole("viewer"); if (schools.length !== 1) setNewSchools([]); }),
      `User "${newUsername}" berhasil dibuat sebagai ${roleLabel(newRole)}.`,
    );
    setCreating(false);
  }

  const handlers = {
    grant: (userId: number, schoolId: string, role: string) =>
      act(() => apiFetch(`/api/admin/users/${userId}/schools`, { method: "PUT", body: JSON.stringify({ school_id: schoolId, role }) }), "Akses sekolah diperbarui."),
    revoke: (userId: number, schoolId: string) =>
      act(() => apiFetch(`/api/admin/users/${userId}/schools/${encodeURIComponent(schoolId)}`, { method: "DELETE" }), "Akses sekolah dicabut."),
    resetPassword: (userId: number, password: string) =>
      act(() => apiFetch(`/api/admin/users/${userId}/password`, { method: "PUT", body: JSON.stringify({ password }) }), "Password berhasil diganti."),
    remove: (user: UserRow) => {
      if (!window.confirm(`Hapus user "${user.username}"? Tindakan ini tidak bisa dibatalkan.`)) return;
      act(() => apiFetch(`/api/admin/users/${user.id}`, { method: "DELETE" }), `User "${user.username}" dihapus.`);
    },
    diknas: (userId: number, categories: string[]) =>
      act(() => apiFetch(`/api/admin/users/${userId}/diknas-scope`, { method: "PUT", body: JSON.stringify({ categories }) }), "Scope Diknas diperbarui."),
  };

  const roleHint = ALL_ROLES.find((r) => r.value === newRole)?.hint;

  return (
    <AppShell>
      <h1 className="mb-1 text-xl font-bold text-slate-900 dark:text-white">Kelola User{isSuper ? " & Sekolah" : ""}</h1>
      <p className="mb-6 text-sm text-slate-500">
        {isSuper
          ? "Buat user per sekolah (Admin Sekolah, Operator, Viewer) dengan memilih sekolahnya, atau user lintas sekolah (Diknas, Cluster, Super Admin)."
          : "Sebagai Admin Sekolah, Anda dapat membuat dan mengelola user Operator dan Viewer untuk sekolah Anda."}
      </p>

      {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {msg && (
        <div className={`mb-4 rounded-xl border p-3 text-sm ${msg.type === "ok" ? "border-green-200 bg-green-50 text-green-700" : "border-red-200 bg-red-50 text-red-700"}`}>
          {msg.text}
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Buat User Baru</h2>
          <form onSubmit={createUser} className="space-y-3">
            <input placeholder="Username" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} required minLength={3} maxLength={64} className="input w-full" />
            <input type="password" placeholder="Password (min. 10 karakter)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={10} className="input w-full" autoComplete="new-password" />
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Peran</label>
              <select value={newRole} onChange={(e) => setNewRole(e.target.value)} className="input w-full">
                {isSuper && <optgroup label="Per sekolah">{SCHOOL_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</optgroup>}
                {isSuper && <optgroup label="Lintas sekolah">{GLOBAL_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</optgroup>}
                {!isSuper && roleOptions.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              {roleHint && <p className="mt-1 text-[11px] text-slate-400">{roleHint}</p>}
            </div>
            {isSchoolRole(newRole) && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Sekolah</label>
                <div className="max-h-40 space-y-1 overflow-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                  {schools.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={newSchools.includes(s.id)}
                        onChange={() => setNewSchools((prev) => (prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]))}
                      />
                      {s.name}
                    </label>
                  ))}
                  {schools.length === 0 && <p className="text-xs text-slate-400">Belum ada sekolah.</p>}
                </div>
              </div>
            )}
            <button type="submit" disabled={creating} className="btn-primary w-full">{creating ? "Membuat..." : "Buat User"}</button>
          </form>
        </div>

        {isSuper && <SchoolsPanel schools={schools} act={act} />}

        {!isSuper && (
          <div className="rounded-xl border border-slate-100 bg-white p-5 text-sm text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 xl:col-span-2">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Hak Akses per Peran</h2>
            <ul className="space-y-2">
              {SCHOOL_ROLES.map((r) => (
                <li key={r.value}><span className="font-semibold">{r.label}:</span> {r.hint}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Daftar User ({users.length})</h2>
        <div className="space-y-3">
          {users.map((u) => (
            <UserCard key={u.id} user={u} schools={schools} isSuper={isSuper} handlers={handlers} />
          ))}
          {users.length === 0 && <p className="text-sm text-slate-400">Belum ada user.</p>}
        </div>
      </div>
    </AppShell>
  );
}

function UserCard({
  user, schools, isSuper, handlers,
}: {
  user: UserRow; schools: SchoolRow[]; isSuper: boolean;
  handlers: {
    grant: (userId: number, schoolId: string, role: string) => void;
    revoke: (userId: number, schoolId: string) => void;
    resetPassword: (userId: number, password: string) => void;
    remove: (user: UserRow) => void;
    diknas: (userId: number, categories: string[]) => void;
  };
}) {
  const [grantSchoolId, setGrantSchoolId] = useState("");
  const [grantRole, setGrantRole] = useState(isSchoolRole(user.role) ? user.role : "viewer");
  const [diknasCategories, setDiknasCategories] = useState<string[]>(user.diknas_categories);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const schoolName = (id: string) => schools.find((s) => s.id === id)?.name || id;
  const grantRoles = isSuper ? SCHOOL_ROLES : SCHOOL_ROLES.filter((r) => r.value !== "school_admin");
  const ungranted = schools.filter((s) => !user.schools.some((g) => g.school_id === s.id));

  return (
    <div className="rounded-lg border border-slate-100 p-4 dark:border-slate-800">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold">{user.username}</span>
          <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-500 dark:bg-slate-800">{roleLabel(user.role)}</span>
          {user.is_self && <span className="ml-2 text-[11px] text-slate-400">(akun Anda)</span>}
        </div>
        {!user.is_self && (
          <div className="flex gap-2">
            <button onClick={() => setShowPassword((v) => !v)} className="btn-secondary text-xs">Ganti Password</button>
            <button onClick={() => handlers.remove(user)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50">Hapus</button>
          </div>
        )}
      </div>

      {showPassword && (
        <form
          onSubmit={(e) => { e.preventDefault(); handlers.resetPassword(user.id, newPassword); setNewPassword(""); setShowPassword(false); }}
          className="mb-3 flex flex-wrap items-center gap-2"
        >
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Password baru (min. 10 karakter)" minLength={10} required className="input text-xs" autoComplete="new-password" />
          <button type="submit" className="btn-primary text-xs">Simpan Password</button>
        </form>
      )}

      {isSchoolRole(user.role) && (
        <div>
          {user.schools.length > 0 ? (
            <ul className="mb-2 space-y-1">
              {user.schools.map((g) => (
                <li key={g.school_id} className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-medium">{schoolName(g.school_id)}</span>
                  <select value={g.role} onChange={(e) => handlers.grant(user.id, g.school_id, e.target.value)} className="input py-0.5 text-xs" disabled={!isSuper && g.role === "school_admin"}>
                    {(isSuper || g.role === "school_admin" ? SCHOOL_ROLES : grantRoles).map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                  {(isSuper || user.schools.length > 1) && (
                    <button onClick={() => handlers.revoke(user.id, g.school_id)} className="text-red-600 hover:underline">Cabut</button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-2 text-xs font-medium text-amber-600">Belum punya akses sekolah - user ini belum bisa melihat data apa pun.</p>
          )}
          {ungranted.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select value={grantSchoolId} onChange={(e) => setGrantSchoolId(e.target.value)} className="input text-xs">
                <option value="">Tambah sekolah...</option>
                {ungranted.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={grantRole} onChange={(e) => setGrantRole(e.target.value)} className="input text-xs">
                {grantRoles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              <button
                disabled={!grantSchoolId}
                onClick={() => { if (grantSchoolId) { handlers.grant(user.id, grantSchoolId, grantRole); setGrantSchoolId(""); } }}
                className="btn-secondary text-xs disabled:opacity-50"
              >
                Beri Akses
              </button>
            </div>
          )}
        </div>
      )}

      {user.role === "diknas" && isSuper && (
        <div>
          <div className="mb-2 flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <label key={c} className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" checked={diknasCategories.includes(c)} onChange={() => setDiknasCategories((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))} />
                {c}
              </label>
            ))}
          </div>
          <button onClick={() => handlers.diknas(user.id, diknasCategories)} className="btn-secondary text-xs">Simpan Scope</button>
        </div>
      )}

      {["cluster", "super_admin", "admin"].includes(user.role) && (
        <p className="text-xs text-slate-400">Akses ke semua sekolah aktif, tidak perlu diatur per sekolah.</p>
      )}
    </div>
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
    <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Sekolah ({schools.length})</h2>

      <form onSubmit={addSchool} className="mb-4 rounded-lg border border-dashed border-blue-200 bg-blue-50/50 p-3 dark:border-blue-900 dark:bg-blue-950/20">
        <p className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Tambah Sekolah</p>
        <p className="mb-2 text-[11px] text-slate-500">
          Masukkan akun login School ID (dashboard.skul.id) milik sekolah. Nama sekolah diambil otomatis setelah login berhasil; password disimpan terenkripsi.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <input placeholder="Username School ID" value={username} onChange={(e) => setUsername(e.target.value)} required className="input" autoComplete="off" />
          <input type="password" placeholder="Password School ID" value={password} onChange={(e) => setPassword(e.target.value)} required className="input" autoComplete="new-password" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="input">
            <option value="">Kategori (opsional)</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button type="submit" disabled={saving} className="btn-primary">{saving ? "Memeriksa login..." : "Tambah Sekolah"}</button>
        </div>
      </form>

      <div className="space-y-2">
        {schools.map((s) => (
          <div key={s.id} className={`rounded-lg border px-3 py-2 dark:border-slate-800 ${s.is_active ? "border-slate-100" : "border-slate-100 bg-slate-50 opacity-70 dark:bg-slate-900/50"}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">
                  {s.name}
                  {!s.is_active && <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">NONAKTIF</span>}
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
                  Ganti Akun School ID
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
                <button type="submit" disabled={saving} className="btn-primary text-xs">{saving ? "Memeriksa..." : "Simpan & Uji Login"}</button>
              </form>
            )}
          </div>
        ))}
        {schools.length === 0 && <p className="text-sm text-slate-400">Belum ada sekolah terdaftar.</p>}
      </div>
    </div>
  );
}
