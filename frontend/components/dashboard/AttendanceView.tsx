"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import KpiCard from "@/components/KpiCard";
import {
  EmptyChart, IconBag, IconCheck, IconClock, IconDoc, IconDoor, IconHourglass, IconUsers, IconX, NameList, Notice, Panel,
  RankTable, RATING_COLORS, SummaryRow, fmt, pct, periodLabel,
} from "./ui";

/** Dashboard kehadiran harian - dipakai untuk siswa maupun guru (struktur respons API sama). */
export default function AttendanceView({ data, kind, tv = false }: { data: any; kind: "siswa" | "guru"; tv?: boolean }) {
  const isGuru = kind === "guru";
  const who = isGuru ? "Guru" : "Siswa";
  const k = data.kartu;
  const single = data.periode?.satu_hari ?? true;
  const when = single ? "Hari Ini" : "Periode";
  const pending = data.metadata?.pending_check_in > 0;
  const total = isGuru ? k.total_guru : k.total_siswa;
  const trendMin = Math.min(80, Math.floor(Math.min(...(data.trend || []).map((t: any) => t.persentase), 100) / 10) * 10);
  const belumMasuk = isGuru ? data.guru_belum_absen_masuk : data.siswa_belum_absen_masuk;
  const belumPulang = isGuru ? data.guru_belum_absen_pulang : data.siswa_belum_absen_pulang;
  const chartH = tv ? 200 : 280;

  return (
    <>
      {!isGuru && data.metadata?.is_partial && !tv && (
        <Notice>
          <span className="mt-0.5">⚠</span>
          <div>
            <p className="font-semibold">Cakupan presensi parsial</p>
            <p className="text-xs opacity-80">
              School ID mengembalikan {fmt(data.metadata.observed_students)} record untuk {fmt(data.metadata.total_students)} siswa
              ({data.metadata.coverage_percent}% dari yang diharapkan) pada {periodLabel(data.periode)}. Persentase kehadiran dihitung dari record yang tersedia.
            </p>
          </div>
        </Notice>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
        <KpiCard label={`Total ${who}`} value={fmt(total)} sub={`${who} Aktif`} color="bg-blue-600" icon={<IconUsers />} />
        <KpiCard label="Hadir" value={fmt(k.hadir)} sub={`${data.tingkat_kehadiran.persen}%`} color="bg-green-600" icon={<IconCheck />} />
        <KpiCard label="Terlambat" value={fmt(k.terlambat)} sub={pct(k.terlambat, k.record_teramati)} color="bg-orange-500" icon={<IconClock />} />
        <KpiCard label="Izin" value={fmt(k.izin)} sub={pct(k.izin, k.record_teramati)} color="bg-yellow-500" icon={<IconDoc />} />
        <KpiCard label="Sakit" value={fmt(k.sakit)} sub={pct(k.sakit, k.record_teramati)} color="bg-sky-500" icon={<IconBag />} />
        <KpiCard label="Alpha" value={fmt(k.alpha)} sub={pct(k.alpha, k.record_teramati)} color="bg-red-600" icon={<IconX />} />
        <KpiCard label="Belum Absen Pulang" value={fmt(k.belum_absen_pulang)} sub={pct(k.belum_absen_pulang, k.record_teramati)} color="bg-violet-600" icon={<IconDoor />} />
        <KpiCard label="Belum Absen Masuk" value={fmt(k.belum_absen_masuk)} sub={pct(k.belum_absen_masuk, k.record_teramati)} color="bg-slate-600" icon={<IconHourglass />} />
      </div>
      {!single && !tv && (
        <p className="-mt-2 mb-4 text-xs text-slate-400">
          Angka kartu = jumlah record {who.toLowerCase()}-hari selama {data.periode.hari} hari ({data.periode.hari_berdata} hari berdata).
        </p>
      )}

      <div className="mb-4 grid grid-cols-1 gap-3 xl:grid-cols-12">
        <Panel title={`Komposisi Kehadiran ${when}`} className="xl:col-span-3">
          <div className="relative">
            <ResponsiveContainer width="100%" height={tv ? 170 : 220}>
              <PieChart>
                <Pie data={data.komposisi_kehadiran} dataKey="jumlah" nameKey="status" innerRadius={tv ? 50 : 60} outerRadius={tv ? 75 : 90} paddingAngle={2}>
                  {data.komposisi_kehadiran.map((entry: any, i: number) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold text-slate-800 dark:text-white">{data.tingkat_kehadiran.persen}%</span>
              <span className="text-xs text-slate-400">{pending ? "Sudah Check-in" : "Tingkat Kehadiran"}</span>
            </div>
          </div>
          <ul className="mt-2 space-y-1 text-sm">
            {data.komposisi_kehadiran.map((c: any) => (
              <li key={c.status} className="flex items-center justify-between">
                <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />{c.status}</span>
                <span className="font-medium">{fmt(c.jumlah)} ({c.persen}%)</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title={single ? "Trend Kehadiran 30 Hari Terakhir" : `Trend Kehadiran (${periodLabel(data.periode)})`} className="xl:col-span-6">
          {data.trend.length ? (
            <ResponsiveContainer width="100%" height={chartH}>
              <LineChart data={data.trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="tanggal" tick={{ fontSize: 11 }} tickFormatter={(v) => v.slice(5)} />
                <YAxis domain={[trendMin, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Line type="monotone" dataKey="persentase" name="Persentase Kehadiran" stroke="#22c55e" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          ) : <EmptyChart />}
        </Panel>

        <Panel title={`Ringkasan ${when}`} className="xl:col-span-3">
          <ul className="space-y-3 text-sm">
            <SummaryRow label="Jam Masuk Sekolah" value={data.ringkasan.jam_masuk_sekolah} />
            <SummaryRow label="Batas Terlambat" value={data.ringkasan.batas_terlambat} />
            {!isGuru && <SummaryRow label="Jam Pulang Sekolah" value={data.ringkasan.jam_pulang_sekolah} />}
            <SummaryRow label={pending ? "Sudah Check-in" : "Tingkat Kehadiran"} value={`${data.ringkasan.tingkat_kehadiran}%`} highlight="green" />
            {single && (
              <SummaryRow
                label={`${who} Masih di Sekolah`}
                value={fmt(isGuru ? data.ringkasan.guru_masih_di_sekolah : data.ringkasan.siswa_masih_di_sekolah)}
              />
            )}
            <SummaryRow
              label={single ? `Total ${who} Hadir Hari Ini` : `Total Kehadiran ${who} (record)`}
              value={fmt(isGuru ? data.ringkasan.total_guru_hadir : data.ringkasan.total_siswa_hadir)}
            />
            {isGuru && <SummaryRow label="Wali Kelas Terpetakan" value={fmt(data.ringkasan.wali_kelas_terpetakan)} />}
          </ul>
        </Panel>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 xl:grid-cols-12">
        {isGuru ? (
          <Panel title="Komposisi Jenis Kelamin Guru" className="xl:col-span-3">
            <ul className="space-y-2 text-sm">
              {data.komposisi_gender.map((g: any) => (
                <li key={g.status} className="flex items-center justify-between">
                  <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />{g.status}</span>
                  <span className="font-medium">{g.jumlah} ({g.persen}%)</span>
                </li>
              ))}
              {data.komposisi_gender.length === 0 && <li className="text-slate-400">Belum ada data guru.</li>}
            </ul>
          </Panel>
        ) : (
          <Panel title="Persentase Kehadiran per Jenjang" className="xl:col-span-3">
            <div className="grid grid-cols-3 gap-2">
              {data.per_jenjang.map((j: any) => (
                <div key={j.jenjang} className="text-center">
                  <ResponsiveContainer width="100%" height={90}>
                    <PieChart>
                      <Pie data={[{ v: j.persentase }, { v: 100 - j.persentase }]} dataKey="v" innerRadius={28} outerRadius={40} startAngle={90} endAngle={-270}>
                        <Cell fill="#22c55e" />
                        <Cell fill="#e2e8f0" />
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="-mt-14 text-sm font-bold">{j.persentase}%</div>
                  <div className="mt-10 text-xs font-medium">{j.jenjang}</div>
                  <div className="text-[11px] text-slate-400">{j.total_siswa} Siswa</div>
                </div>
              ))}
            </div>
          </Panel>
        )}

        {isGuru ? (
          <Panel title="Kehadiran Guru Terendah" className="xl:col-span-3">
            {data.per_guru.length ? (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={data.per_guru.slice(0, 10)} layout="vertical" margin={{ left: 10 }}>
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <YAxis type="category" dataKey="nama" width={90} tick={{ fontSize: 10 }} tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)} />
                  <Tooltip />
                  <Bar dataKey="persentase" radius={[0, 4, 4, 0]}>
                    {data.per_guru.slice(0, 10).map((g: any, i: number) => <Cell key={i} fill={barColor(g.persentase)} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyChart />}
          </Panel>
        ) : (
          <Panel title={pending ? "Persentase Check-in per Kelas" : "Persentase Kehadiran per Kelas"} className="xl:col-span-3">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.per_kelas} layout="vertical" margin={{ left: 10 }}>
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <YAxis type="category" dataKey="kelas" width={45} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="persentase" radius={[0, 4, 4, 0]}>
                  {data.per_kelas.map((c: any, i: number) => <Cell key={i} fill={barColor(c.persentase)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Panel>
        )}

        <Panel title={`Top 10 ${who} Terlambat`} className="xl:col-span-3">
          <RankTable rows={data.top_terlambat} valueKey="hari" valueLabel="Hari" color="text-orange-600" nameLabel={`Nama ${who}`} groupLabel={isGuru ? null : "Kelas"} />
        </Panel>
        <Panel title={`Top 10 ${who} Alpha`} className="xl:col-span-3">
          <RankTable rows={data.top_alpha} valueKey="hari" valueLabel="Hari" color="text-red-600" nameLabel={`Nama ${who}`} groupLabel={isGuru ? null : "Kelas"} />
        </Panel>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 xl:grid-cols-12">
        <Panel title="Distribusi Jam Kedatangan" className="xl:col-span-3">
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={data.distribusi_jam_kedatangan}>
              <XAxis dataKey="label" tick={{ fontSize: 9 }} interval={0} angle={-20} textAnchor="end" height={50} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip />
              <Bar dataKey="jumlah" fill="#22c55e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title="Distribusi Jam Pulang" className="xl:col-span-3">
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={data.distribusi_jam_pulang}>
              <XAxis dataKey="label" tick={{ fontSize: 9 }} interval={0} angle={-20} textAnchor="end" height={50} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip />
              <Bar dataKey="jumlah" fill="#3b82f6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title={`Perlu Perhatian ${when}`} className="xl:col-span-4">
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
        <Panel title={`Tingkat Kehadiran ${when}`} className="xl:col-span-2">
          <div className="relative">
            <ResponsiveContainer width="100%" height={140}>
              <PieChart>
                <Pie data={[{ v: data.tingkat_kehadiran.persen }, { v: 100 - data.tingkat_kehadiran.persen }]} dataKey="v" innerRadius={45} outerRadius={60} startAngle={90} endAngle={-270}>
                  <Cell fill={RATING_COLORS[data.tingkat_kehadiran.rating] || "#22c55e"} />
                  <Cell fill="#e2e8f0" />
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold">{data.tingkat_kehadiran.persen}%</span>
              <span className="text-[11px] text-slate-400">{data.tingkat_kehadiran.rating}</span>
            </div>
          </div>
          <ul className="mt-2 space-y-1 text-[11px] text-slate-500">
            <li>&ge; 95% Sangat Baik</li>
            <li>90 - 94,9% Baik</li>
            <li>80 - 89,9% Cukup</li>
            <li>&lt; 80% Perlu Tindak Lanjut</li>
          </ul>
        </Panel>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel title={`${who} Belum Absen Masuk (${belumMasuk.length})`}>
          <NameList rows={belumMasuk} showDate={!single} showGroup={!isGuru} maxHeight={tv ? "max-h-40" : "max-h-64"} />
        </Panel>
        <Panel title={`${who} Belum Absen Pulang (${belumPulang.length})`}>
          <NameList rows={belumPulang} showDate={!single} showGroup={!isGuru} maxHeight={tv ? "max-h-40" : "max-h-64"} />
        </Panel>
      </div>
    </>
  );
}

function barColor(p: number) {
  return p >= 95 ? "#22c55e" : p >= 90 ? "#84cc16" : p >= 80 ? "#f59e0b" : "#ef4444";
}
