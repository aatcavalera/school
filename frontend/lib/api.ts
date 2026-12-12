export async function apiFetch(path: string, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (!(options.body instanceof FormData) && options.method && options.method !== "GET") {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(path, { ...options, headers, credentials: "same-origin" });
  if (res.status === 401) {
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      // Hapus cookie yang tidak valid agar /login tidak memantulkan kembali ke halaman ini.
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
      const next = window.location.pathname + window.location.search;
      window.location.href = `/login?next=${encodeURIComponent(next)}`;
    }
    throw new Error("Sesi berakhir, silakan login kembali");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || "Terjadi kesalahan");
  }
  return res.json();
}

export async function login(username: string, password: string) {
  const form = new URLSearchParams();
  form.set("username", username);
  form.set("password", password);
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    credentials: "same-origin",
    body: form.toString(),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || "Login gagal");
  }
  mePromise = null;
  return res.json();
}

export type SchoolRole = "viewer" | "operator" | "school_admin";
export type Me = {
  username: string;
  role: string;
  school_roles: Record<string, SchoolRole>;
  can_manage_users: boolean;
  is_super_admin: boolean;
};

const ROLE_LEVEL: Record<SchoolRole, number> = { viewer: 1, operator: 2, school_admin: 3 };

let mePromise: Promise<Me> | null = null;
/** Profil user (di-cache per halaman) - dipakai untuk menampilkan/menyembunyikan aksi sesuai peran. */
export function loadMe(): Promise<Me> {
  mePromise ??= apiFetch("/api/auth/me").catch((e) => { mePromise = null; throw e; });
  return mePromise;
}

export function hasSchoolRole(me: Me | null, schoolId: string | null | undefined, minimum: SchoolRole) {
  if (!me || !schoolId) return false;
  const role = me.school_roles[schoolId];
  return !!role && ROLE_LEVEL[role] >= ROLE_LEVEL[minimum];
}
