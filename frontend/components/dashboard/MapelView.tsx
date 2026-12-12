"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import KpiCard from "@/components/KpiCard";
import { EmptyChart, IconBag, IconBook, IconCheck, IconClock, IconDoc, IconUsers, IconX, Notice, Panel, fmt } from "./ui";

function tone(p: number | null) {
  if (p == null) return { text: "text-slate-400", bar: "bg-slate-300" };
  if (p >= 95) return { text: "text-green-600", bar: "bg-green-500" };
  if (p >= 90) return { text: "text-lime-600", bar: "bg-lime-500" };
  if (p >= 80) return { text: "text-amber-600", bar: "bg-amber-500" };
  return { text: "text-red-600", bar: "bg-red-500" };
}

/** Monitoring Mapel: KPI sesi & guru mengajar, lalu kotak per mata pelajaran. */
export default function MapelView({ data, tv = false }: { data: any; tv?: boolean }) {
  const k = data.kartu;
  const scheduleMissing = !data.jadwal_tersedia;

  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        <KpiCard label="Total Sesi Pelajaran" value={fmt(k.total_sesi_pelajaran)} sub={scheduleMissing ? "Sesi tercatat" : `${fmt(k.sesi_terlaksana)} terlaksana`} color="bg-violet-600" icon={<IconClock />} />
        <KpiCard label="Total Guru Hadir Mengajar" value={fmt(k.guru_hadir_mengajar)} sub="Ada absensi mapel" color="bg-green-600" icon={<IconCheck />} />
        <KpiCard label="Total Guru Tidak Hadir Mengajar" value={fmt(k.guru_tidak_hadir_mengajar)} sub={scheduleMissing ? "Butuh Jadwal Pelajaran" : "Ada sesi terlewat"} color={scheduleMissing ? "bg-slate-500" : "bg-red-600"} icon={<IconX />} />
        <KpiCard label="Total Siswa Terdaftar Mapel" value={fmt(k.siswa_terdaftar_mapel)} sub="Siswa di kelas terkait" color="bg-blue-600" icon={<IconUsers />} />
        <KpiCard label="Kehadiran Siswa Mapel" value={`${k.kehadiran_siswa_mapel.persen}%`} sub={`${fmt(k.kehadiran_siswa_mapel.jumlah)} dari ${fmt(k.kehadiran_siswa_mapel.tercatat)} tercatat`} color="bg-emerald-600" icon={<IconBook />} />
        <KpiCard label="Izin" value={fmt(k.izin)} sub="Periode terpilih" color="bg-yellow-500" icon={<IconDoc />} />
        <KpiCard label="Sakit" value={fmt(k.sakit)} sub="Periode terpilih" color="bg-sky-500" icon={<IconBag />} />
      </div>

      <Panel title={`Monitoring per Mata Pelajaran (${data.per_mapel.length})`} className="mb-4">
        {data.per_mapel.length === 0 ? (
          <EmptyChart text="Belum ada Jadwal Pelajaran maupun absensi per mapel dari School ID untuk periode ini." />
        ) : (
          <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 ${tv ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
            {data.per_mapel.map((m: any) => {
              const t = tone(m.persen_kehadiran);
              return (
                <div key={m.mapel} className="flex flex-col rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold leading-tight text-slate-900 dark:text-white">{m.mapel}</p>
                    <span className={`text-2xl font-bold ${t.text}`}>{m.persen_kehadiran == null ? "—" : `${m.persen_kehadiran}%`}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className={`h-full ${t.bar}`} style={{ width: `${m.persen_kehadiran ?? 0}%` }} />
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    Kehadiran siswa · {fmt(m.siswa_hadir)}/{fmt(m.siswa_tercatat)} · {m.sesi_terlaksana}
                    {m.sesi_terjadwal != null ? `/${m.sesi_terjadwal}` : ""} sesi
                  </p>
                  <div className="mt-3 border-t border-slate-100 pt-2 dark:border-slate-800">
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Guru tidak mengajar</p>
                    {m.sesi_terjadwal == null ? (
                      <p className="text-xs text-slate-400">Jadwal belum tersedia</p>
                    ) : m.guru_tidak_mengajar.length === 0 ? (
                      <p className="text-xs font-medium text-green-600">Semua guru mengajar ✓</p>
                    ) : (
                      <ul className="space-y-0.5 text-sm">
                        {m.guru_tidak_mengajar.map((g: any) => (
                          <li key={g.nama} className="flex justify-between gap-2">
                            <span className="text-red-700 dark:text-red-400">{g.nama}</span>
                            <span className="shrink-0 text-xs text-slate-400">{g.sesi} sesi</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      {!tv && (
        <>
          <Panel title={`Detail Sesi (${data.monitoring_sesi.length})`} className="mb-4">
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white text-left text-xs uppercase text-slate-400 dark:bg-slate-900">
                  <tr>
                    <th className="pb-2 pr-3">Tanggal</th>
                    <th className="pb-2 pr-3">Jam</th>
                    <th className="pb-2 pr-3">Kelas</th>
                    <th className="pb-2 pr-3">Mata Pelajaran</th>
                    <th className="pb-2 pr-3">Guru</th>
                    <th className="pb-2 pr-3">Status Guru</th>
                    <th className="pb-2 pr-3 text-right">Hadir</th>
                    <th className="pb-2 pr-3 text-right">Alpha</th>
                    <th className="pb-2 text-right">Kehadiran</th>
                  </tr>
                </thead>
                <tbody>
                  {data.monitoring_sesi.map((s: any, i: number) => (
                    <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-2 pr-3">{s.tanggal}</td>
                      <td className="py-2 pr-3">{s.jam || "-"}</td>
                      <td className="py-2 pr-3">{s.kelas}</td>
                      <td className="py-2 pr-3">{s.mata_pelajaran}</td>
                      <td className="py-2 pr-3">{s.guru || "-"}</td>
                      <td className="py-2 pr-3">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.status_guru === "Hadir Mengajar" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                          {s.status_guru}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right">{s.siswa_hadir ?? "-"}</td>
                      <td className="py-2 pr-3 text-right">{s.siswa_alpha ?? "-"}</td>
                      <td className="py-2 text-right font-semibold">{s.kehadiran_persen == null ? "-" : `${s.kehadiran_persen}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.monitoring_sesi.length === 0 && <p className="py-8 text-center text-sm text-slate-400">Belum ada sesi pelajaran pada periode ini.</p>}
            </div>
          </Panel>

          <div className="mb-4 grid grid-cols-1 gap-3 xl:grid-cols-12">
            <Panel title="Sesi Mengajar per Hari" className="xl:col-span-4">
              {data.trend_guru.length ? (
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={data.trend_guru}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="tanggal" tick={{ fontSize: 10 }} tickFormatter={(v) => v.slice(5)} />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="jumlah_sesi" name="Terlaksana" stroke="#22c55e" strokeWidth={2} />
                    {!scheduleMissing && <Line type="monotone" dataKey="tidak_mengajar" name="Tidak mengajar" stroke="#ef4444" strokeWidth={2} />}
                  </LineChart>
                </ResponsiveContainer>
              ) : <EmptyChart />}
            </Panel>
            <Panel title="Kehadiran Mapel per Kelas" className="xl:col-span-4">
              {data.kehadiran_per_kelas.length ? (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={data.kehadiran_per_kelas} layout="vertical" margin={{ left: 10 }}>
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                    <YAxis type="category" dataKey="kelas" width={45} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="persen" fill="#22c55e" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <EmptyChart />}
            </Panel>
            <Panel title="Perlu Perhatian" className="xl:col-span-4">
              <ul className="space-y-2 text-sm">
                {data.perlu_perhatian.length === 0 && <li className="text-slate-400">Tidak ada catatan khusus.</li>}
                {data.perlu_perhatian.map((p: string, i: number) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-red-500" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <Notice tone="blue">
            <span className="mt-0.5">i</span>
            <p>{data.catatan}</p>
          </Notice>
        </>
      )}
    </>
  );
}
