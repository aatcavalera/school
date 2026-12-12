"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import KpiCard from "@/components/KpiCard";
import { EmptyChart, IconBag, IconBook, IconCheck, IconDoc, IconUsers, IconX, Notice, Panel, fmt, periodLabel } from "./ui";

/** Absensi guru = kehadiran mengajar (jadwal pelajaran vs Presensi Per Mapel School ID). */
export default function TeacherView({ data, tv = false }: { data: any; tv?: boolean }) {
  const k = data.kartu;
  const chartH = tv ? 200 : 260;
  const rate = k.tingkat_absen_mengajar;

  return (
    <>
      {!tv && (
        <Notice tone="blue">
          <span className="mt-0.5 font-semibold">i</span>
          <p>
            Di School ID, guru tercatat hadir saat mengisi <b>Presensi Per Mapel</b> (mengabsen siswa di kelas). Kehadiran guru di sini
            dihitung dari jadwal pelajaran: sesi yang jamnya sudah lewat tanpa absen kelas dihitung <b>tidak absen mengajar</b>.
            Periode {periodLabel(data.periode)}.
          </p>
        </Notice>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        <KpiCard label="Guru Terjadwal" value={fmt(k.guru_terjadwal)} sub={`dari ${fmt(k.total_guru)} guru aktif`} color="bg-blue-600" icon={<IconUsers />} />
        <KpiCard label="Hadir Mengajar" value={fmt(k.guru_hadir_mengajar)} sub="Guru mengisi absen kelas" color="bg-green-600" icon={<IconCheck />} />
        <KpiCard label="Tidak Absen Mengajar" value={fmt(k.guru_tidak_absen_mengajar)} sub="Terjadwal, tanpa absen kelas" color="bg-red-600" icon={<IconX />} />
        <KpiCard label="Izin" value={fmt(k.izin)} sub="Guru-hari" color="bg-yellow-500" icon={<IconDoc />} />
        <KpiCard label="Sakit" value={fmt(k.sakit)} sub="Guru-hari" color="bg-sky-500" icon={<IconBag />} />
        <KpiCard label="Sesi Diabsen" value={`${fmt(k.sesi_diabsen)} / ${fmt(k.sesi_terjadwal)}`} sub="Sesi terjadwal yang sudah lewat" color="bg-indigo-600" icon={<IconBook />} />
        <KpiCard label="Tingkat Absen Mengajar" value={rate == null ? "—" : `${rate}%`} sub="Sesi diabsen ÷ terjadwal" color="bg-slate-700" icon={<IconCheck />} />
      </div>

      {data.perlu_perhatian.length > 0 && !tv && (
        <Notice>
          <span className="mt-0.5">⚠</span>
          <ul className="list-disc space-y-0.5 pl-4">{data.perlu_perhatian.map((m: string) => <li key={m}>{m}</li>)}</ul>
        </Notice>
      )}

      <div className="mb-4 grid grid-cols-1 gap-3 xl:grid-cols-12">
        <Panel title="Komposisi Guru-Hari" className="xl:col-span-3">
          {data.komposisi.length ? (
            <>
              <ResponsiveContainer width="100%" height={tv ? 160 : 200}>
                <PieChart>
                  <Pie data={data.komposisi} dataKey="jumlah" nameKey="status" innerRadius={tv ? 45 : 55} outerRadius={tv ? 70 : 85} paddingAngle={2}>
                    {data.komposisi.map((c: any, i: number) => <Cell key={i} fill={c.color} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <ul className="mt-2 space-y-1 text-sm">
                {data.komposisi.map((c: any) => (
                  <li key={c.status} className="flex items-center justify-between">
                    <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />{c.status}</span>
                    <span className="font-medium">{fmt(c.jumlah)} ({c.persen}%)</span>
                  </li>
                ))}
              </ul>
            </>
          ) : <EmptyChart />}
        </Panel>

        <Panel title="Guru Terjadwal vs Hadir Mengajar per Hari" className="xl:col-span-5">
          {data.trend.length ? (
            <ResponsiveContainer width="100%" height={chartH}>
              <BarChart data={data.trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="tanggal" tick={{ fontSize: 11 }} tickFormatter={(v) => v.slice(5)} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="guru_terjadwal" name="Guru terjadwal" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="guru_hadir_mengajar" name="Hadir mengajar" fill="#16a34a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <EmptyChart />}
        </Panel>

        <Panel title={`Belum Absen Mengajar Hari Ini (${data.belum_absen_hari_ini.length})`} className="xl:col-span-4">
          <ul className={`${tv ? "max-h-52" : "max-h-72"} space-y-1 overflow-y-auto text-sm`}>
            {data.belum_absen_hari_ini.map((g: any, i: number) => (
              <li key={g.nama} className="border-b border-slate-100 py-1.5 last:border-0 dark:border-slate-800">
                <p className="font-medium">{i + 1}. {g.nama}</p>
                <p className="text-xs text-slate-500">{g.sesi.map((s: any) => `${s.jam} ${s.kelas} · ${s.mapel}`).join("; ")}</p>
              </li>
            ))}
            {data.belum_absen_hari_ini.length === 0 && (
              <li className="py-8 text-center text-slate-400">Tidak ada sesi hari ini yang terlewat tanpa absen.</li>
            )}
          </ul>
        </Panel>
      </div>

      {!tv && (
        <Panel title={`Rekap per Guru (${data.per_guru.length})`}>
          <div className="max-h-[480px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs text-slate-500 dark:bg-slate-900">
                <tr>
                  <th className="pb-2 font-medium">Guru</th>
                  <th className="pb-2 text-right font-medium">Sesi terjadwal</th>
                  <th className="pb-2 text-right font-medium">Sesi diabsen</th>
                  <th className="pb-2 text-right font-medium">Hari hadir</th>
                  <th className="pb-2 text-right font-medium">Hari tidak absen</th>
                  <th className="pb-2 text-right font-medium">Izin / Sakit</th>
                  <th className="w-40 pb-2 pl-4 font-medium">Absen mengajar</th>
                </tr>
              </thead>
              <tbody>
                {data.per_guru.map((g: any) => (
                  <tr key={g.nama} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2 font-medium">{g.nama}</td>
                    <td className="py-2 text-right">{fmt(g.sesi_terjadwal)}</td>
                    <td className="py-2 text-right">{fmt(g.sesi_diabsen)}</td>
                    <td className="py-2 text-right text-green-700">{fmt(g.hari_hadir)}</td>
                    <td className="py-2 text-right text-red-600">{fmt(g.hari_tidak_absen)}</td>
                    <td className="py-2 text-right text-slate-600">{g.izin} / {g.sakit}</td>
                    <td className="py-2 pl-4">
                      {g.persen == null ? <span className="text-xs text-slate-400">Tidak terjadwal</span> : (
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div className={`h-full rounded-full ${g.persen >= 90 ? "bg-green-500" : g.persen >= 60 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${g.persen}%` }} />
                          </div>
                          <span className="w-10 text-right text-xs font-semibold">{g.persen}%</span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {data.per_guru.length === 0 && (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-400">Belum ada guru terjadwal atau absen kelas pada periode ini.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
