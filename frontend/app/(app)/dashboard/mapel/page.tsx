"use client";

import { MapelDashboard } from "@/components/dashboard/Dashboards";
import { SchoolGate } from "@/lib/school";

export default function Page() {
  return <SchoolGate>{(schoolId) => <MapelDashboard key={schoolId} schoolId={schoolId} />}</SchoolGate>;
}
