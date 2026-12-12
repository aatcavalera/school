"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { apiFetch, type Me } from "@/lib/api";
import { SchoolProvider, useSchool } from "@/lib/school";

type NavItem = { href: string; label: string; icon: ReactNode; show?: (me: Me | null) => boolean; external?: boolean };

const icon = (d: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const I = {
  overview: icon(<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>),
  student: icon(<><path d="M22 10 12 5 2 10l10 5 10-5Z" /><path d="M6 12v5c3 2 9 2 12 0v-5" /></>),
  teacher: icon(<><circle cx="9" cy="7" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4h6M16 8h6M18 12h4" /></>),
  book: icon(<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z" /><path d="M8 7h8M8 11h5" /></>),
  tv: icon(<><rect x="2.5" y="4" width="19" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></>),
  school: icon(<><path d="M3 21h18M5 21V10l7-5 7 5v11" /><path d="M10 21v-5h4v5" /></>),
  users: icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><circle cx="17.5" cy="9" r="2.5" /><path d="M16 14.5a5 5 0 0 1 6 5.5" /></>),
  settings: icon(<><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>),
  system: icon(<><path d="M3 12h4l3-8 4 16 3-8h4" /></>),
  logout: icon(<><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5M5 12h11" /></>),
  account: icon(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>),
  menu: icon(<path d="M4 7h16M4 12h16M4 17h16" />),
  close: icon(<path d="M6 6l12 12M18 6 6 18" />),
};

const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Monitoring",
    items: [
      { href: "/analytics", label: "Ringkasan sekolah", icon: I.overview },
      { href: "/dashboard/siswa", label: "Absensi siswa", icon: I.student },
      { href: "/dashboard/guru", label: "Absensi guru", icon: I.teacher },
      { href: "/dashboard/mapel", label: "Monitoring mapel", icon: I.book },
      { href: "/tv", label: "Layar TV", icon: I.tv, external: true },
    ],
  },
  {
    group: "Administrasi",
    items: [
      { href: "/settings", label: "Pengaturan sekolah", icon: I.settings },
      { href: "/admin/users", label: "Pengguna", icon: I.users, show: (me) => !!me?.can_manage_users },
      { href: "/admin/schools", label: "Sekolah", icon: I.school, show: (me) => !!me?.is_super_admin },
      { href: "/operations", label: "Sistem", icon: I.system, show: (me) => !!me?.is_super_admin },
    ],
  },
];

const PAGES: { prefix: string; title: string; subtitle: string; schoolScoped: boolean }[] = [
  { prefix: "/analytics", title: "Ringkasan sekolah", subtitle: "Kesiswaan, guru, akademik, dan kesehatan data", schoolScoped: true },
  { prefix: "/dashboard/siswa", title: "Absensi siswa", subtitle: "Kehadiran harian siswa dari School ID", schoolScoped: true },
  { prefix: "/dashboard/guru", title: "Absensi guru", subtitle: "Presensi masuk-pulang guru dari School ID", schoolScoped: true },
  { prefix: "/dashboard/mapel", title: "Monitoring mapel", subtitle: "Sesi pelajaran, guru mengajar, dan kehadiran per mata pelajaran", schoolScoped: true },
  { prefix: "/settings", title: "Pengaturan sekolah", subtitle: "Jam sekolah dan sinkronisasi School ID", schoolScoped: true },
  { prefix: "/admin/users", title: "Pengguna", subtitle: "Akun dan hak akses per sekolah", schoolScoped: false },
  { prefix: "/admin/schools", title: "Sekolah", subtitle: "Sekolah terdaftar dan akun School ID-nya", schoolScoped: false },
  { prefix: "/operations", title: "Sistem", subtitle: "Kinerja API, antrean sinkronisasi, dan storage", schoolScoped: false },
  { prefix: "/account", title: "Akun saya", subtitle: "Profil dan keamanan akun", schoolScoped: false },
];

export const ROLE_LABEL: Record<string, string> = {
  admin: "Administrator", super_admin: "Super Admin", cluster: "Cluster", diknas: "Diknas",
  school_admin: "Admin Sekolah", operator: "Operator Sekolah", viewer: "Viewer Sekolah",
};

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <SchoolProvider>
      <Shell>{children}</Shell>
    </SchoolProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const { me, schools, schoolId, setSchoolId, school } = useSchool();
  const [mobileOpen, setMobileOpen] = useState(false);
  const page = PAGES.find((p) => pathname.startsWith(p.prefix));

  useEffect(() => setMobileOpen(false), [pathname]);

  async function logout() {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.localStorage.removeItem("school-intel:school");
    router.push("/login");
  }

  const initials = (me?.username || "?").slice(0, 2).toUpperCase();

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 pb-6 pt-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white ring-1 ring-inset ring-white/15">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M12 3L2 8l10 5 10-5-10-5z" /><path d="M2 12l10 5 10-5" /><path d="M2 16l10 5 10-5" /></svg>
        </div>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-white">School Intelligence</p>
          <p className="text-[11px] text-blue-200/70">Monitoring absensi</p>
        </div>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3" aria-label="Menu utama">
        {NAV.map((group) => {
          const items = group.items.filter((item) => !item.show || item.show(me));
          if (!items.length) return null;
          return (
            <div key={group.group}>
              <p className="mb-1.5 px-3 text-[11px] font-medium tracking-wide text-blue-200/50">{group.group}</p>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = !item.external && pathname.startsWith(item.href);
                  const href = item.external && schoolId ? `${item.href}?school=${encodeURIComponent(schoolId)}` : item.href;
                  return (
                    <li key={item.href}>
                      <Link
                        href={href}
                        target={item.external ? "_blank" : undefined}
                        aria-current={active ? "page" : undefined}
                        className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                          active ? "bg-white/10 text-white" : "text-blue-100/70 hover:bg-white/5 hover:text-white"
                        }`}
                      >
                        {active && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-amber-400" aria-hidden />}
                        <span className={active ? "text-amber-300" : "text-blue-200/60 group-hover:text-blue-100"}>{item.icon}</span>
                        <span className="flex-1">{item.label}</span>
                        {item.external && <span className="text-[10px] text-blue-200/40">↗</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="m-3 rounded-xl bg-white/5 p-3 ring-1 ring-inset ring-white/10">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-400/90 text-xs font-bold text-[#0b1f4d]">{initials}</div>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-semibold text-white">{me?.username || "…"}</p>
            <p className="truncate text-[11px] text-blue-200/70">{me ? ROLE_LABEL[me.role] || me.role : ""}</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-1.5">
          <Link href="/account" className="flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-blue-100/80 transition hover:bg-white/10 hover:text-white">
            {I.account} Akun
          </Link>
          <button onClick={logout} className="flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-blue-100/80 transition hover:bg-white/10 hover:text-white">
            {I.logout} Keluar
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950">
      <a href="#konten" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow">
        Lewati ke konten
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 bg-[#0b1f4d] lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-[#0b1f4d] shadow-2xl">
            <button onClick={() => setMobileOpen(false)} className="absolute right-3 top-5 rounded-md p-1 text-blue-100/70 hover:text-white" aria-label="Tutup menu">{I.close}</button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
          <div className="mx-auto flex max-w-[1600px] items-center gap-4 px-4 py-3 sm:px-6">
            <button onClick={() => setMobileOpen(true)} className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Buka menu">{I.menu}</button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-semibold tracking-tight text-slate-900 dark:text-white">{page?.title || "School Intelligence"}</h1>
              {page?.subtitle && <p className="hidden truncate text-xs text-slate-500 sm:block">{page.subtitle}</p>}
            </div>
            {page?.schoolScoped && schools.length > 0 && (
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white py-1 pl-3 pr-1 text-sm shadow-sm transition focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800">
                <span className="text-slate-400">{I.school}</span>
                <span className="sr-only">Sekolah</span>
                {schools.length > 1 ? (
                  <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="max-w-[14rem] cursor-pointer bg-transparent py-1 pr-2 font-medium text-slate-800 outline-none dark:text-white">
                    {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                ) : (
                  <span className="py-1 pr-3 font-medium text-slate-800 dark:text-white">{school?.name}</span>
                )}
              </label>
            )}
          </div>
        </header>
        <main id="konten" className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
