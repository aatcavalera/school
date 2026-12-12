"use client";

import { RecapDownloadPanel } from "@/components/analytics/panels";
import { Panel } from "@/components/analytics/shared";
import { SchoolGate } from "@/lib/school";

export default function ReportsPage() {
  return (
    <SchoolGate>
      {(schoolId) => (
        <div className="grid max-w-5xl grid-cols-1 gap-5 lg:grid-cols-2">
          <RecapDownloadPanel schoolId={schoolId} />
          <Panel title="Data presensi harian">
            <p className="mb-4 text-sm text-slate-500">
              Catatan presensi siswa per hari (tanggal, kelas, status, jam masuk-pulang) hingga 366 hari ke belakang dari data terakhir. Untuk analisis lanjutan di Excel.
            </p>
            <a href={`/api/analytics/attendance.csv?school_id=${encodeURIComponent(schoolId)}&days=366`} className="btn-primary">Unduh presensi (CSV)</a>
          </Panel>
        </div>
      )}
    </SchoolGate>
  );
}
