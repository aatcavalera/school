"use client";

import { SiswaDashboard } from "@/components/dashboard/Dashboards";
import { SchoolGate } from "@/lib/school";

export default function Page() {
  return <SchoolGate>{(schoolId) => <SiswaDashboard key={schoolId} schoolId={schoolId} />}</SchoolGate>;
}
