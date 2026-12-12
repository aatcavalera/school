"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { GenderReviewPanel } from "@/components/analytics/panels";
import { Donut, Loading, Panel, Progress, QualityNotice, format, useAnalytics } from "@/components/analytics/shared";
import { hasSchoolRole } from "@/lib/api";
import { SchoolGate, useSchool } from "@/lib/school";

export default function StudentProfilePage() {
  return <SchoolGate>{(schoolId) => <StudentProfile key={schoolId} schoolId={schoolId} />}</SchoolGate>;
}

function StudentProfile({ schoolId }: { schoolId: string }) {
  const { me } = useSchool();
  const { data, error, reload } = useAnalytics(schoolId);
  if (!data) return <Loading error={error} />;
  const total = data.executive.students;
  const missing = data.students.by_gender.find((r) => r.name === "Belum terisi")?.value || 0;
  const est = data.students.gender_estimate;
  const gender = [
    ...data.students.by_gender.filter((r) => r.name !== "Belum terisi").map((r) => ({ ...r, name: `${r.name} · terverifikasi` })),
    ...est.counts.filter((r) => r.name !== "Belum dapat ditentukan" && r.value > 0).map((r) => ({ ...r, name: `${r.name} · estimasi` })),
    { name: "Belum dapat ditentukan", value: est.unresolved },
  ];

  return (
    <>
      {missing > 0 && (
        <QualityNotice title={`${format(missing)} siswa belum punya jenis kelamin resmi di School ID`}>
          Pola nama mengestimasi {format(est.estimated)} siswa (keyakinan rata-rata {Math.round(est.average_confidence * 100)}%); {format(est.unresolved)} belum dapat
          ditentukan. Estimasi ditandai dan tidak menimpa data School ID.
        </QualityNotice>
      )}
      {missing > 0 && hasSchoolRole(me, schoolId, "operator") && <GenderReviewPanel schoolId={schoolId} onCorrected={reload} />}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel title="Siswa per tingkat" className="xl:col-span-5">
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={data.students.by_level}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="level" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="students" name="Siswa" fill="#1d4ed8" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title="Jenis kelamin" className="xl:col-span-3"><Donut data={gender} center={format(total)} /></Panel>
        <Panel title="Kelengkapan data" className="xl:col-span-4">
          <div className="space-y-4">
            {data.students.completeness.map((r) => <Progress key={r.field} label={r.field} value={r.percent} detail={`${format(r.filled)} / ${format(total)}`} />)}
          </div>
        </Panel>
      </div>
    </>
  );
}
