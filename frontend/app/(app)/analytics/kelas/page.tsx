"use client";

import { Legend, Loading, Panel, Stat, format, useAnalytics } from "@/components/analytics/shared";
import { SchoolGate } from "@/lib/school";

export default function ClassesPage() {
  return <SchoolGate>{(schoolId) => <Classes key={schoolId} schoolId={schoolId} />}</SchoolGate>;
}

function Classes({ schoolId }: { schoolId: string }) {
  const { data, error } = useAnalytics(schoolId);
  if (!data) return <Loading error={error} />;
  const e = data.executive;

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Stat label="Guru aktif" value={format(data.teachers.active)} detail={`dari ${format(e.teachers)} guru tersinkron`} />
        <Stat label="Wali kelas terpetakan" value={`${format(data.teachers.homeroom_assignments)} / ${format(e.classes)}`} detail="kelas" />
        <section className="card p-4">
          <p className="mb-3 text-xs font-medium text-slate-500">Jenis kelamin guru</p>
          <Legend data={data.teachers.by_gender} />
        </section>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel title="Kelas" className="xl:col-span-8" action={<span className="text-sm text-slate-500">{data.academic.classes.length} kelas</span>}>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs text-slate-500 dark:bg-slate-900">
                <tr><th className="pb-3 font-medium">Kelas</th><th className="pb-3 font-medium">Tingkat</th><th className="pb-3 text-right font-medium">Siswa</th><th className="pb-3 text-center font-medium">Wali kelas</th></tr>
              </thead>
              <tbody>
                {data.academic.classes.map((row) => (
                  <tr key={row.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2.5 font-medium">{row.name}</td>
                    <td className="py-2.5 text-slate-600">{row.level}</td>
                    <td className="py-2.5 text-right">{row.students}</td>
                    <td className="py-2.5 text-center">
                      {row.has_homeroom_teacher
                        ? <span className="text-xs font-medium text-emerald-700">Ada</span>
                        : <span className="text-xs font-medium text-slate-400">Belum</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Mata pelajaran" className="xl:col-span-4" action={<span className="text-sm text-slate-500">{data.academic.subjects.length}</span>}>
          <div className="flex max-h-[420px] flex-wrap content-start gap-2 overflow-auto">
            {data.academic.subjects.map((name) => (
              <span key={name} className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">{name}</span>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
