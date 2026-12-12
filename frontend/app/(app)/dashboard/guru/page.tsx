"use client";

import { GuruDashboard } from "@/components/dashboard/Dashboards";
import { SchoolGate } from "@/lib/school";

export default function Page() {
  return <SchoolGate>{(schoolId) => <GuruDashboard key={schoolId} schoolId={schoolId} />}</SchoolGate>;
}
