"use client";

import Link from "next/link";
import { Loading, Stat, format, relativeTime, useAnalytics, type Analytics } from "@/components/analytics/shared";
import { SchoolGate } from "@/lib/school";

export default function OverviewPage() {
  return <SchoolGate>{(schoolId) => <Overview key={schoolId} schoolId={schoolId} />}</SchoolGate>;
}

function Overview({ schoolId }: { schoolId: string }) {
  const { data, error } = useAnalytics(schoolId);
  if (!data) return <Loading error={error} />;
  const e = data.executive;
  const issues = qualityIssues(data);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Siswa" value={format(e.students)} detail="Master aktif" />
        <Stat label="Guru" value={format(e.teachers)} detail={`${format(data.teachers.active)} aktif`} />
        <Stat label="Kelas" value={format(e.classes)} detail={`± ${e.average_class_size} siswa/kelas`} />
        <Stat label="Mata pelajaran" value={format(e.subjects)} />
        <Stat label="Rasio siswa : guru" value={`${e.student_teacher_ratio} : 1`} />
        <Stat label="Tahun ajaran" value={e.active_year || "—"} detail={`Data ${relativeTime(e.last_sync_at)}`} />
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Shortcut
          href="/dashboard/siswa"
          title="Kehadiran terbaru"
          value={`${data.attendance.attendance_rate}%`}
          detail={data.attendance.latest_date ? `sudah check-in pada ${data.attendance.latest_date}` : "Belum ada data presensi"}
          cta="Buka absensi siswa"
        />
        <Shortcut
          href="/analytics/siswa"
          title="Profil siswa"
          value={`${avgCompleteness(data)}%`}
          detail="rata-rata kelengkapan data siswa"
          cta="Lihat profil siswa"
        />
        <Shortcut
          href="/analytics/kelas"
          title="Wali kelas terpetakan"
          value={`${format(data.teachers.homeroom_assignments)} / ${format(e.classes)}`}
          detail="kelas yang sudah punya wali kelas"
          cta="Lihat kelas & guru"
        />
      </section>

      <section className="card">
        <h2 className="card-title">Kualitas data</h2>
        {issues.length ? (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {issues.map((issue) => (
              <li key={issue.text} className="flex items-center justify-between gap-4 py-3 text-sm">
                <span className="flex items-center gap-2.5"><span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />{issue.text}</span>
                <Link href={issue.href} className="shrink-0 text-sm font-medium text-blue-700 hover:underline">Tinjau</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-emerald-700">Tidak ada masalah kelengkapan data.</p>
        )}
      </section>
    </div>
  );
}

function Shortcut({ href, title, value, detail, cta }: { href: string; title: string; value: string; detail: string; cta: string }) {
  return (
    <Link href={href} className="card group flex flex-col transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <p className="text-sm font-medium text-slate-500">{title}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{value}</p>
      <p className="mt-1 text-sm text-slate-500">{detail}</p>
      <span className="mt-4 text-sm font-medium text-blue-700 group-hover:underline">{cta} →</span>
    </Link>
  );
}

function avgCompleteness(data: Analytics) {
  const rows = data.students.completeness;
  return rows.length ? Math.round(rows.reduce((sum, r) => sum + r.percent, 0) / rows.length) : 0;
}

function qualityIssues(data: Analytics) {
  const issues: { text: string; href: string }[] = [];
  const sMissing = data.students.by_gender.find((r) => r.name === "Belum terisi")?.value || 0;
  const tMissing = data.teachers.by_gender.find((r) => r.name === "Belum terisi")?.value || 0;
  if (sMissing) issues.push({ text: `${format(sMissing)} siswa belum punya jenis kelamin resmi di School ID`, href: "/analytics/siswa" });
  if (tMissing) issues.push({ text: `${format(tMissing)} guru belum punya jenis kelamin di School ID`, href: "/analytics/kelas" });
  for (const row of data.students.completeness) {
    if (row.percent < 90) issues.push({ text: `Data ${row.field.toLowerCase()} siswa baru terisi ${row.percent}%`, href: "/analytics/siswa" });
  }
  const noHomeroom = data.academic.classes.filter((c) => !c.has_homeroom_teacher).length;
  if (noHomeroom) issues.push({ text: `${format(noHomeroom)} kelas belum punya wali kelas`, href: "/analytics/kelas" });
  return issues;
}
