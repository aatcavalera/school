"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { login } from "@/lib/api";
import { KraniumLogo } from "@/components/brand/Kranium";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(username, password);
      // Kembali ke halaman asal (mis. /tv) setelah sesi habis; hanya path internal.
      const next = new URLSearchParams(window.location.search).get("next") || "";
      router.push(next.startsWith("/") && !next.startsWith("//") ? next : "/analytics");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-dvh bg-[#f4f8fd] lg:grid-cols-[minmax(0,1.4fr)_minmax(26rem,1fr)]">
      <Hero />

      <main className="relative flex items-center justify-center overflow-hidden px-6 py-10 sm:px-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-gradient-to-br from-brand-cyan/20 to-brand-teal/10 blur-2xl" aria-hidden />
        <PlusMark className="pointer-events-none absolute right-8 top-8 text-brand-cyan/25" />

        <div className="relative w-full max-w-md">
          <div className="mb-10"><KraniumLogo size={52} /></div>

          <h1 className="text-3xl font-bold tracking-tight text-brand-navy sm:text-[2.1rem]">Selamat datang kembali</h1>
          <p className="mt-2 text-slate-500">Masuk untuk mengakses platform analitik sekolah.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

            <Field label="Username" icon={<UserIcon />}>
              <input
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder="Masukkan username Anda"
                className="w-full bg-transparent py-3 pr-3 text-sm text-brand-navy outline-none placeholder:text-slate-400"
              />
            </Field>

            <Field
              label="Password"
              icon={<LockIcon />}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="rounded-md p-1.5 text-slate-400 transition hover:text-brand-royal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-royal/30"
                  aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                >
                  <EyeIcon off={showPassword} />
                </button>
              }
            >
              <input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="Masukkan password Anda"
                className="w-full bg-transparent py-3 text-sm text-brand-navy outline-none placeholder:text-slate-400"
              />
            </Field>

            <button
              type="submit"
              disabled={loading}
              className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-royal via-[#2563eb] to-brand-cyan py-3.5 text-base font-semibold text-white shadow-glow transition duration-200 hover:brightness-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cyan/30 active:translate-y-px disabled:opacity-70"
            >
              {loading ? "Memproses…" : "Masuk"}
              {!loading && (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden>
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              )}
            </button>
          </form>

          <p className="mt-7 flex items-center justify-center gap-3 text-sm text-slate-500">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1D4ED8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" /><path d="M9 12l2 2 4-4" />
            </svg>
            <span className="h-5 w-px bg-slate-200" aria-hidden />
            Akses khusus pengguna terdaftar.
          </p>

          <footer className="mt-12 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-slate-200 pt-5 text-xs text-slate-500">
            <span className="font-semibold text-brand-navy">Kranium School Intelligence</span>
            <span className="h-3.5 w-px bg-slate-300" aria-hidden />
            <span>Platform Analitik Sekolah Terintegrasi</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

function Hero() {
  return (
    <section className="relative hidden overflow-hidden bg-brand-navy lg:flex lg:flex-col">
      {/* Foto sekolah opsional: letakkan di public/login-hero.jpg */}
      <div className="absolute inset-0 bg-[url('/login-hero.jpg')] bg-cover bg-center opacity-60" aria-hidden />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,31,75,0.97)_0%,rgba(19,56,160,0.82)_45%,rgba(29,78,216,0.35)_100%)]" aria-hidden />
      <div className="absolute inset-0 bg-[radial-gradient(70%_55%_at_85%_10%,rgba(0,181,255,0.35),transparent_60%)]" aria-hidden />
      <Waves />
      <PlusMark className="absolute right-12 top-10 text-brand-cyan/70" size={44} />

      <div className="relative z-10 flex flex-1 flex-col px-12 pb-12 pt-10 xl:px-16">
        <div className="flex items-center gap-5">
          <KraniumLogo tone="light" size={46} />
          <span className="h-10 w-px bg-white/25" aria-hidden />
          <p className="max-w-[16rem] text-sm leading-snug text-blue-100/85">Education Intelligence for Healthier, Safer, Higher-Performing Schools</p>
        </div>

        <h2 className="mt-12 max-w-2xl text-4xl font-extrabold leading-[1.12] tracking-tight text-white xl:text-5xl">
          Data pendidikan terintegrasi.
          <span className="block bg-gradient-to-r from-cyan-300 to-teal-300 bg-clip-text text-transparent">Keputusan sekolah lebih terarah.</span>
        </h2>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-blue-100/85">
          Platform yang membantu sekolah memantau kehadiran, menganalisis data belajar, dan mengukur kinerja sekolah dalam satu sistem.
        </p>

        <div className="relative mt-auto grid max-w-3xl grid-cols-3 gap-4 pt-12">
          <GlassCard icon={<CalendarIcon />} title="Kehadiran siswa & guru" text="Presensi harian dari School ID, diperbarui otomatis.">
            <Sparkline />
          </GlassCard>
          <GlassCard icon={<BarsIcon />} title="Monitoring mapel" text="Sesi pelajaran dan guru yang belum mengajar." className="-translate-y-6">
            <MiniBars />
          </GlassCard>
          <GlassCard icon={<LayersIcon />} title="Ringkasan sekolah" text="Satu tampilan untuk kepala sekolah, dinas, dan layar TV." />
        </div>
      </div>
    </section>
  );
}

function GlassCard({ icon, title, text, children, className = "" }: { icon: ReactNode; title: string; text: string; children?: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl bg-white/90 p-4 shadow-[0_20px_40px_-20px_rgba(0,0,0,0.5)] ring-1 ring-white/60 backdrop-blur ${className}`}>
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-light text-brand-royal">{icon}</span>
        <p className="text-sm font-semibold leading-tight text-brand-navy">{title}</p>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">{text}</p>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}

function Field({ label, icon, trailing, children }: { label: string; icon: ReactNode; trailing?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-brand-navy">{label}</span>
      <span className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white pl-4 pr-2 shadow-sm transition duration-200 focus-within:border-brand-royal focus-within:ring-4 focus-within:ring-brand-royal/10 hover:border-slate-300">
        <span className="text-slate-400">{icon}</span>
        {children}
        {trailing}
      </span>
    </label>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
function UserIcon() { return <svg width="20" height="20" viewBox="0 0 24 24" {...stroke} aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>; }
function LockIcon() { return <svg width="20" height="20" viewBox="0 0 24 24" {...stroke} aria-hidden><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /><path d="M12 15v2" /></svg>; }
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" {...stroke} aria-hidden>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}
function CalendarIcon() { return <svg width="18" height="18" viewBox="0 0 24 24" {...stroke} aria-hidden><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4" /></svg>; }
function BarsIcon() { return <svg width="18" height="18" viewBox="0 0 24 24" {...stroke} aria-hidden><path d="M6 20V12M12 20V5M18 20v-9" /></svg>; }
function LayersIcon() { return <svg width="18" height="18" viewBox="0 0 24 24" {...stroke} aria-hidden><path d="M12 3 2 8l10 5 10-5-10-5z" /><path d="m2 13 10 5 10-5" /></svg>; }
function PlusMark({ className = "", size = 36 }: { className?: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" fill="currentColor" /></svg>;
}
function Sparkline() {
  return (
    <svg viewBox="0 0 120 32" className="h-8 w-full" aria-hidden>
      <defs><linearGradient id="spark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#00B5FF" stopOpacity="0.35" /><stop offset="1" stopColor="#00B5FF" stopOpacity="0" /></linearGradient></defs>
      <path d="M0 26 L18 20 L34 23 L52 14 L70 17 L88 9 L104 11 L120 3 L120 32 L0 32Z" fill="url(#spark)" />
      <path d="M0 26 L18 20 L34 23 L52 14 L70 17 L88 9 L104 11 L120 3" fill="none" stroke="#1D4ED8" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
function MiniBars() {
  return (
    <div className="flex h-8 items-end gap-1.5" aria-hidden>
      {[35, 45, 55, 65, 80, 100].map((h, i) => (
        <span key={i} className="flex-1 rounded-t bg-gradient-to-t from-brand-cyan/60 to-brand-teal" style={{ height: `${h}%`, opacity: 0.55 + i * 0.08 }} />
      ))}
    </div>
  );
}
function Waves() {
  return (
    <svg viewBox="0 0 800 220" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-48 w-full" aria-hidden>
      <path d="M0 160 C 180 90, 360 210, 560 130 S 800 90, 800 90 V220 H0Z" fill="rgba(0,181,255,0.18)" />
      <path d="M0 190 C 220 130, 420 220, 620 160 S 800 140, 800 140 V220 H0Z" fill="rgba(20,184,166,0.22)" />
    </svg>
  );
}
