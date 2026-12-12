"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiFetch, loadMe, type Me } from "@/lib/api";

export type SchoolOption = { id: string; code: string; name: string; is_active: boolean };

type SchoolContextValue = {
  schools: SchoolOption[];
  schoolId: string;
  school: SchoolOption | undefined;
  setSchoolId: (id: string) => void;
  me: Me | null;
  ready: boolean;
};

const STORAGE_KEY = "school-intel:school";
const SchoolContext = createContext<SchoolContextValue | null>(null);

/** Satu pilihan sekolah untuk seluruh aplikasi (disimpan di browser). */
export function SchoolProvider({ children }: { children: ReactNode }) {
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [schoolId, setSchoolIdState] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Promise.all([apiFetch("/api/sync/schools"), loadMe()])
      .then(([rows, profile]: [SchoolOption[], Me]) => {
        setSchools(rows);
        setMe(profile);
        const saved = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
        setSchoolIdState(rows.some((s) => s.id === saved) ? (saved as string) : rows[0]?.id || "");
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const setSchoolId = useCallback((id: string) => {
    setSchoolIdState(id);
    window.localStorage.setItem(STORAGE_KEY, id);
  }, []);

  const value = useMemo(
    () => ({ schools, schoolId, school: schools.find((s) => s.id === schoolId), setSchoolId, me, ready }),
    [schools, schoolId, setSchoolId, me, ready],
  );
  return <SchoolContext.Provider value={value}>{children}</SchoolContext.Provider>;
}

export function useSchool() {
  const value = useContext(SchoolContext);
  if (!value) throw new Error("useSchool harus dipakai di dalam SchoolProvider");
  return value;
}

/** Tampilkan isi hanya setelah sekolah terpilih; beri keadaan kosong yang jelas. */
export function SchoolGate({ children }: { children: (schoolId: string) => ReactNode }) {
  const { schoolId, ready } = useSchool();
  if (!ready) return <div className="h-40 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800" />;
  if (!schoolId)
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
        <p className="font-semibold text-slate-800 dark:text-white">Belum ada sekolah untuk akun ini</p>
        <p className="mt-1 text-sm text-slate-500">Minta administrator memberi akses ke sekolah Anda.</p>
      </div>
    );
  return <>{children(schoolId)}</>;
}
