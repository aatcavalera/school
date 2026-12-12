import datetime as dt
import re
from collections import Counter, defaultdict
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import distinct, false, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models_multitenant import School, SchoolYearSource, SyncedClassAttendance, SyncedSchedule, SyncedStudent, SyncedStudentAttendance, SyncedSubject, SyncedTeacher, SyncedTeacherAttendance
from app.config import settings

_JENJANG_PREFIX = re.compile(r"^[A-Za-z]+")


def jenjang_from_class(name: str | None) -> str:
    """Level prefix of a class name, e.g. 'XI.7' -> 'XI', 'XII-A' -> 'XII'.

    Class names vary by school ('X.1', 'VII-A', 'XII IPA 2', ...) - only the
    leading run of letters is the level, whatever separator follows it.
    """
    if not name:
        return "-"
    match = _JENJANG_PREFIX.match(name.strip())
    return match.group(0).upper() if match else name.strip()


def normalize_status(
    value: str | None,
    attendance_date: dt.date | None = None,
    timezone_name: str = "Asia/Makassar",
    now: dt.datetime | None = None,
) -> str:
    value = (value or "").strip().lower()
    if value in {"belum clock in", "belum absen masuk", "not clocked in"}:
        if attendance_date is not None:
            local_now = (now or dt.datetime.now(dt.timezone.utc)).astimezone(ZoneInfo(timezone_name))
            cutoff = dt.time.fromisoformat(settings.attendance_sync_end_local)
            if attendance_date < local_now.date() or (attendance_date == local_now.date() and local_now.time() >= cutoff):
                return "Alpha"
        return "Belum Absen Masuk"
    return {
        "hadir": "Hadir", "present": "Hadir", "absen": "Alpha", "alpha": "Alpha",
        "izin": "Izin", "leave": "Izin", "sakit": "Sakit", "sick": "Sakit",
        "terlambat": "Terlambat",
    }.get(value, "Alpha")


_HHMM = re.compile(r"(\d{2}):(\d{2})")


def _hhmm(value: str | None) -> str | None:
    """'07:10:32', '2026-12-01 07:10:32', '2026-12-01T07:10' -> '07:10'."""
    if not value:
        return None
    match = _HHMM.search(str(value).split("T")[-1].split(" ")[-1]) or _HHMM.search(str(value))
    return f"{match.group(1)}:{match.group(2)}" if match else None


def classify_status(
    raw_status: str | None,
    clock_in_time: str | None,
    attendance_date: dt.date | None,
    timezone_name: str,
    late_cutoff_time: str | None,
) -> str:
    """normalize_status(), then upgrade Hadir -> Terlambat by clock-in time.

    School ID rarely sends a distinct "terlambat" status - most schools only
    report Hadir/Absen/Belum Clock In. Lateness has to be derived from
    clock_in_time against the school's configured cutoff (Settings). Without
    a cutoff configured, everyone present stays "Hadir" - we cannot guess.
    """
    label = normalize_status(raw_status, attendance_date, timezone_name)
    if label == "Hadir" and late_cutoff_time:
        clock_in = _hhmm(clock_in_time)
        if clock_in and clock_in > late_cutoff_time:
            return "Terlambat"
    return label


async def synced_filters(db: AsyncSession, school_id: str) -> dict:
    classes = (await db.execute(select(distinct(SyncedStudent.class_name)).where(
        SyncedStudent.school_id == school_id, SyncedStudent.is_deleted.is_(False), SyncedStudent.class_name.isnot(None)
    ).order_by(SyncedStudent.class_name))).scalars().all()
    years = (await db.execute(select(distinct(SchoolYearSource.name)).where(
        SchoolYearSource.school_id == school_id
    ).order_by(SchoolYearSource.name))).scalars().all()
    return {
        "jenjang": sorted({jenjang_from_class(name) for name in classes}),
        "kelas": classes, "wali_kelas": [], "tahun_ajaran": years,
    }


STATUS_COLORS = {"Hadir": "#22c55e", "Terlambat": "#f59e0b", "Izin": "#eab308", "Sakit": "#3b82f6", "Alpha": "#ef4444"}
ARRIVAL_BUCKETS = [("< 06:45", None, "06:45"), ("06:45 - 07:00", "06:45", "07:01"), ("07:01 - 07:15", "07:01", "07:16"), ("07:16 - 07:30", "07:16", "07:31"), ("07:31 - 08:00", "07:31", "08:01"), ("> 08:00", "08:01", None)]
DEPARTURE_BUCKETS = [("< 15:00", None, "15:00"), ("15:00 - 15:15", "15:00", "15:16"), ("15:16 - 15:30", "15:16", "15:31"), ("15:31 - 16:00", "15:31", "16:01"), ("16:01 - 16:30", "16:01", "16:31"), ("> 16:30", "16:31", None)]
TREND_MIN_DAYS = 30


def _bucket(value: str | None, boundaries) -> str | None:
    value = _hhmm(value)
    if not value:
        return None
    for label, low, high in boundaries:
        if (low is None or value >= low) and (high is None or value < high):
            return label
    return None


def _pct(part: int, whole: int) -> float:
    return round(100 * part / whole, 1) if whole else 0.0


def _rating(persen: float, pending: bool) -> str:
    if pending:
        return "Data Berjalan"
    return "Sangat Baik" if persen >= 95 else "Baik" if persen >= 90 else "Cukup" if persen >= 80 else "Perlu Tindak Lanjut"


def resolve_range(tanggal: dt.date | None, start: dt.date | None, end: dt.date | None, latest: dt.date | None) -> tuple[dt.date, dt.date]:
    """Rentang tanggal efektif. `tanggal` tunggal tetap didukung (start = end)."""
    if start is None and end is None:
        start = end = tanggal or latest or dt.date.today()
    elif start is None:
        start = end
    elif end is None:
        end = start
    if start > end:
        start, end = end, start
    if (end - start).days > 366:
        raise HTTPException(status_code=400, detail="Rentang tanggal maksimal 1 tahun")
    return start, end


def summarize_attendance(rows: list[tuple], start: dt.date, end: dt.date, total_people: int) -> dict:
    """Ringkasan kehadiran yang dipakai dashboard siswa maupun guru.

    rows: (nama, grup, tanggal, label, jam_masuk, jam_pulang) untuk rentang
    [min(start, end - 29 hari), end] - baris di luar [start, end] hanya
    dipakai untuk grafik trend. `label` sudah dinormalisasi lewat classify_status.
    """
    in_range = [row for row in rows if start <= row[2] <= end]
    counts = Counter(row[3] for row in in_range)
    for key in ("Hadir", "Terlambat", "Izin", "Sakit", "Alpha", "Belum Absen Masuk"):
        counts.setdefault(key, 0)
    observed = len(in_range)
    hadir = counts["Hadir"] + counts["Terlambat"]
    tingkat = _pct(hadir, observed)

    daily = defaultdict(Counter)
    for row in rows:
        daily[row[2]][row[3]] += 1
    trend = [
        {"tanggal": day.isoformat(), "persentase": _pct(daily[day]["Hadir"] + daily[day]["Terlambat"], sum(daily[day].values()))}
        for day in sorted(daily)
    ]

    single_day = start == end
    belum_masuk = [
        {"nama": name, "kelas": group or "-", "tanggal": day.isoformat()}
        for name, group, day, label, _, _ in in_range if label == "Belum Absen Masuk"
    ]
    belum_pulang = [
        {"nama": name, "kelas": group or "-", "tanggal": day.isoformat()}
        for name, group, day, label, _, clock_out in in_range if label in {"Hadir", "Terlambat"} and not clock_out
    ]
    late = Counter((name, group) for name, group, _, label, _, _ in in_range if label == "Terlambat")
    alpha = Counter((name, group) for name, group, _, label, _, _ in in_range if label == "Alpha")
    arrival_counts = Counter(label for row in in_range if (label := _bucket(row[4], ARRIVAL_BUCKETS)))
    departure_counts = Counter(label for row in in_range if (label := _bucket(row[5], DEPARTURE_BUCKETS)))

    composition = [{"status": status, "jumlah": counts[status], "persen": _pct(counts[status], observed), "color": color} for status, color in STATUS_COLORS.items()]
    composition += [
        {"status": "Belum Pulang", "jumlah": len(belum_pulang), "persen": _pct(len(belum_pulang), observed), "color": "#8b5cf6"},
        {"status": "Belum Masuk", "jumlah": len(belum_masuk), "persen": _pct(len(belum_masuk), observed), "color": "#6b7280"},
    ]
    days_with_data = len({row[2] for row in in_range})
    return {
        "periode": {"start": start.isoformat(), "end": end.isoformat(), "hari": (end - start).days + 1, "hari_berdata": days_with_data, "satu_hari": single_day},
        "tanggal": end.isoformat(),
        "kartu": {
            "total": total_people, "record_teramati": observed, "hadir": counts["Hadir"], "terlambat": counts["Terlambat"],
            "izin": counts["Izin"], "sakit": counts["Sakit"], "alpha": counts["Alpha"],
            "belum_absen_pulang": len(belum_pulang), "belum_absen_masuk": len(belum_masuk),
        },
        "komposisi_kehadiran": composition,
        "tingkat_kehadiran": {"persen": tingkat, "rating": _rating(tingkat, bool(belum_masuk))},
        "trend": trend,
        "top_terlambat": [{"nama": n, "kelas": g or "-", "hari": c} for (n, g), c in late.most_common(10)],
        "top_alpha": [{"nama": n, "kelas": g or "-", "hari": c} for (n, g), c in alpha.most_common(10)],
        "belum_absen_masuk": belum_masuk,
        "belum_absen_pulang": belum_pulang,
        "distribusi_jam_kedatangan": [{"label": label, "jumlah": arrival_counts[label]} for label, _, _ in ARRIVAL_BUCKETS],
        "distribusi_jam_pulang": [{"label": label, "jumlah": departure_counts[label]} for label, _, _ in DEPARTURE_BUCKETS],
        "metadata": {"observed": observed, "pending_check_in": len(belum_masuk)},
        "_in_range": in_range,
    }


async def _first_active_school(db: AsyncSession) -> str:
    return (await db.execute(select(School.id).where(School.is_active.is_(True)).order_by(School.created_at))).scalars().first()


async def build_synced_dashboard(
    db: AsyncSession, tanggal: dt.date | None, jenjang: str, kelas: str,
    _wali_kelas: str, tahun_ajaran: str, school_id: str | None = None,
    start: dt.date | None = None, end: dt.date | None = None,
) -> dict:
    school_id = school_id or await _first_active_school(db)
    school = await db.get(School, school_id)
    school_timezone = school.timezone if school else "Asia/Makassar"
    late_cutoff = school.late_cutoff_time if school else None
    latest = (await db.execute(select(func.max(SyncedStudentAttendance.attendance_date)).where(
        SyncedStudentAttendance.school_id == school_id
    ))).scalar_one_or_none()
    start, end = resolve_range(tanggal, start, end, latest)

    student_stmt = select(SyncedStudent.class_name).where(SyncedStudent.school_id == school_id, SyncedStudent.is_deleted.is_(False))
    if kelas and kelas != "Semua":
        student_stmt = student_stmt.where(SyncedStudent.class_name == kelas)
    if tahun_ajaran and tahun_ajaran != "Semua":
        selected_year_uuid = (await db.execute(select(SchoolYearSource.source_uuid).where(
            SchoolYearSource.school_id == school_id, SchoolYearSource.name == tahun_ajaran
        ))).scalar_one_or_none()
        student_stmt = student_stmt.where(SyncedStudent.school_year_uuid == selected_year_uuid)
    student_classes = (await db.execute(student_stmt)).scalars().all()
    if jenjang and jenjang != "Semua":
        student_classes = [c for c in student_classes if jenjang_from_class(c) == jenjang]
    allowed_classes = {c for c in student_classes if c}
    total_siswa = len(student_classes)

    trend_start = min(start, end - dt.timedelta(days=TREND_MIN_DAYS - 1))
    raw = (await db.execute(select(
        SyncedStudentAttendance.student_name, SyncedStudentAttendance.class_name, SyncedStudentAttendance.attendance_date,
        SyncedStudentAttendance.status, SyncedStudentAttendance.clock_in_time, SyncedStudentAttendance.clock_out_time,
    ).where(
        SyncedStudentAttendance.school_id == school_id,
        SyncedStudentAttendance.attendance_date.between(trend_start, end),
        SyncedStudentAttendance.class_name.in_(allowed_classes) if allowed_classes else false(),
    ))).all()
    rows = [
        (name, class_name, day, classify_status(status, clock_in, day, school_timezone, late_cutoff), clock_in, clock_out)
        for name, class_name, day, status, clock_in, clock_out in raw
    ]
    summary = summarize_attendance(rows, start, end, total_siswa)
    in_range = summary.pop("_in_range")

    class_status: dict[str, Counter] = defaultdict(Counter)
    for _, class_name, _, label, _, _ in in_range:
        class_status[class_name][label] += 1
    student_totals = Counter(c for c in student_classes if c)
    per_kelas = sorted(
        [{"kelas": c, "persentase": _pct(class_status[c]["Hadir"] + class_status[c]["Terlambat"], sum(class_status[c].values()))} for c in student_totals],
        key=lambda item: item["persentase"], reverse=True,
    )
    level_total, level_present, level_observed = Counter(), Counter(), Counter()
    for class_name, total in student_totals.items():
        level = jenjang_from_class(class_name)
        level_total[level] += total
        level_present[level] += class_status[class_name]["Hadir"] + class_status[class_name]["Terlambat"]
        level_observed[level] += sum(class_status[class_name].values())
    per_jenjang = [
        {"jenjang": level, "persentase": _pct(level_present[level], level_observed[level]), "total_siswa": total}
        for level, total in sorted(level_total.items())
    ]

    kartu = summary["kartu"]
    attention = []
    if kartu["belum_absen_masuk"]:
        attention.append(f"{kartu['belum_absen_masuk']} siswa belum memiliki data check-in; status ini belum dianggap Alpha.")
    if kartu["belum_absen_pulang"]:
        attention.append(f"{kartu['belum_absen_pulang']} record hadir tanpa data absen pulang.")
    if per_kelas and kartu["record_teramati"]:
        attention.append(f"Kelas {per_kelas[-1]['kelas']} memiliki persentase kehadiran terendah ({per_kelas[-1]['persentase']}%).")
    if not late_cutoff:
        attention.append("Batas jam terlambat belum diatur di Settings - status Terlambat belum bisa dihitung.")

    single_day = start == end
    observed = kartu["record_teramati"]
    expected = total_siswa * max(summary["periode"]["hari_berdata"], 1)
    return {
        **summary,
        "kartu": {**kartu, "total_siswa": total_siswa},
        "trend_30_hari": summary["trend"],
        "ringkasan": {
            "jam_masuk_sekolah": (school.school_start_time if school else None) or "-",
            "batas_terlambat": late_cutoff or "-",
            "jam_pulang_sekolah": "-",
            "tingkat_kehadiran": summary["tingkat_kehadiran"]["persen"],
            "siswa_masih_di_sekolah": kartu["belum_absen_pulang"] if single_day else None,
            "total_siswa_hadir": kartu["hadir"] + kartu["terlambat"],
        },
        "per_jenjang": per_jenjang, "per_kelas": per_kelas,
        "siswa_belum_absen_masuk": summary["belum_absen_masuk"],
        "siswa_belum_absen_pulang": summary["belum_absen_pulang"],
        "perlu_perhatian": attention,
        "metadata": {
            **summary["metadata"],
            "source": "School ID", "observed_students": observed, "total_students": total_siswa,
            "coverage_percent": _pct(observed, expected) if total_siswa else 0,
            "is_partial": observed < expected and observed > 0,
        },
    }


async def build_guru_dashboard(
    db: AsyncSession, school_id: str | None = None,
    start: dt.date | None = None, end: dt.date | None = None,
) -> dict:
    """Dashboard guru dengan tampilan yang sama dengan dashboard siswa.

    Sumber: presensi harian guru (SyncedTeacherAttendance). Status "Absen"
    pada hari berjalan sebelum jam tutup sinkron dianggap "Belum Absen Masuk",
    sama seperti siswa.
    """
    school_id = school_id or await _first_active_school(db)
    school = await db.get(School, school_id)
    school_timezone = school.timezone if school else "Asia/Makassar"
    late_cutoff = school.late_cutoff_time if school else None
    local_now = dt.datetime.now(dt.timezone.utc).astimezone(ZoneInfo(school_timezone))
    latest = (await db.execute(select(func.max(SyncedTeacherAttendance.attendance_date)).where(
        SyncedTeacherAttendance.school_id == school_id, SyncedTeacherAttendance.attendance_date <= local_now.date(),
    ))).scalar_one_or_none()
    start, end = resolve_range(None, start, end, latest)

    teachers = (await db.execute(select(SyncedTeacher).where(
        SyncedTeacher.school_id == school_id, SyncedTeacher.is_deleted.is_(False)
    ))).scalars().all()
    active_teachers = [t for t in teachers if t.is_active]

    cutoff = dt.time.fromisoformat(settings.attendance_sync_end_local)
    trend_start = min(start, end - dt.timedelta(days=TREND_MIN_DAYS - 1))
    raw = (await db.execute(select(
        SyncedTeacherAttendance.teacher_name, SyncedTeacherAttendance.attendance_date, SyncedTeacherAttendance.status,
        SyncedTeacherAttendance.clock_in_time, SyncedTeacherAttendance.clock_out_time,
    ).where(
        SyncedTeacherAttendance.school_id == school_id,
        SyncedTeacherAttendance.attendance_date.between(trend_start, min(end, local_now.date())),
    ))).all()
    rows = []
    for name, day, status, clock_in, clock_out in raw:
        if (status or "").strip().lower() == "absen" and not clock_in and day == local_now.date() and local_now.time() < cutoff:
            status = "Belum Clock In"
        rows.append((name, None, day, classify_status(status, clock_in, day, school_timezone, late_cutoff), clock_in, clock_out))
    summary = summarize_attendance(rows, start, end, len(active_teachers))
    in_range = summary.pop("_in_range")

    per_teacher: dict[str, Counter] = defaultdict(Counter)
    for name, _, _, label, _, _ in in_range:
        per_teacher[name][label] += 1
    per_guru = sorted(
        [{"nama": name, "persentase": _pct(c["Hadir"] + c["Terlambat"], sum(c.values())), "hadir": c["Hadir"] + c["Terlambat"], "hari": sum(c.values())} for name, c in per_teacher.items()],
        key=lambda item: (item["persentase"], item["nama"]),
    )

    gender_counts = Counter(
        {"1": "Laki-laki", "2": "Perempuan", "L": "Laki-laki", "P": "Perempuan"}.get((t.gender or "").upper(), "Belum terisi")
        for t in active_teachers
    )
    gender_colors = {"Laki-laki": "#3b82f6", "Perempuan": "#ec4899", "Belum terisi": "#94a3b8"}
    komposisi_gender = [
        {"status": label, "jumlah": gender_counts[label], "persen": _pct(gender_counts[label], len(active_teachers)), "color": color}
        for label, color in gender_colors.items() if gender_counts[label]
    ]

    kartu = summary["kartu"]
    attention = []
    if not in_range:
        attention.append("Belum ada data presensi guru dari School ID untuk periode ini.")
    elif kartu["hadir"] + kartu["terlambat"] == 0:
        attention.append("Belum ada guru yang melakukan presensi masuk di aplikasi School ID pada periode ini - semua tercatat Alpha.")
    if kartu["belum_absen_masuk"]:
        attention.append(f"{kartu['belum_absen_masuk']} guru belum melakukan presensi masuk hari ini.")
    if kartu["belum_absen_pulang"]:
        attention.append(f"{kartu['belum_absen_pulang']} record guru hadir tanpa presensi pulang.")
    if kartu["alpha"]:
        attention.append(f"{kartu['alpha']} record guru Alpha (tanpa presensi & tanpa izin) pada periode ini.")
    if not late_cutoff:
        attention.append("Batas jam terlambat belum diatur di Settings - status Terlambat belum bisa dihitung.")

    return {
        **summary,
        "kartu": {**kartu, "total_guru": len(active_teachers), "guru_nonaktif": len(teachers) - len(active_teachers)},
        "ringkasan": {
            "jam_masuk_sekolah": (school.school_start_time if school else None) or "-",
            "batas_terlambat": late_cutoff or "-",
            "tingkat_kehadiran": summary["tingkat_kehadiran"]["persen"],
            "guru_masih_di_sekolah": kartu["belum_absen_pulang"] if start == end else None,
            "total_guru_hadir": kartu["hadir"] + kartu["terlambat"],
            "wali_kelas_terpetakan": sum(1 for t in active_teachers if t.homeroom_class_source_id),
        },
        "per_guru": per_guru,
        "komposisi_gender": komposisi_gender,
        "guru_belum_absen_masuk": summary["belum_absen_masuk"],
        "guru_belum_absen_pulang": summary["belum_absen_pulang"],
        "perlu_perhatian": attention,
        "metadata": {**summary["metadata"], "source": "School ID - presensi guru"},
    }


_DAY_NAMES = {
    "senin": 0, "selasa": 1, "rabu": 2, "kamis": 3, "jumat": 4, "jum'at": 4, "sabtu": 5, "minggu": 6, "ahad": 6,
    "monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3, "friday": 4, "saturday": 5, "sunday": 6,
}


NON_LESSON_KEYWORDS = ("upacara", "sholat", "shalat", "salat", "senam", "istirahat", "kokurikuler", "apel", "doa pagi", "literasi pagi")


def is_non_lesson(subject: str | None) -> bool:
    name = (subject or "").strip().lower()
    return not name or any(keyword in name for keyword in NON_LESSON_KEYWORDS)


def schedule_weekday(value: str | None) -> int | None:
    """Hari jadwal -> weekday Python (Senin = 0). Format sumber belum pernah
    terlihat (jadwal masih kosong di semua sekolah), jadi nama hari
    Indonesia/Inggris maupun angka (1 = Senin ... 7 = Minggu, 0 = Minggu) diterima."""
    v = (value or "").strip().lower()
    if not v:
        return None
    if v.isdigit():
        n = int(v)
        return 6 if n in (0, 7) else n - 1 if 1 <= n <= 6 else None
    if v in _DAY_NAMES:
        return _DAY_NAMES[v]
    return next((day for name, day in _DAY_NAMES.items() if name.startswith(v[:3])), None)


async def guru_siswa_filters(db: AsyncSession, school_id: str) -> dict:
    classes = (await db.execute(select(distinct(SyncedStudent.class_name)).where(
        SyncedStudent.school_id == school_id, SyncedStudent.is_deleted.is_(False), SyncedStudent.class_name.isnot(None)
    ).order_by(SyncedStudent.class_name))).scalars().all()
    subjects = (await db.execute(select(distinct(SyncedSubject.name)).where(
        SyncedSubject.school_id == school_id, SyncedSubject.is_deleted.is_(False)
    ).order_by(SyncedSubject.name))).scalars().all()
    teachers = (await db.execute(select(distinct(SyncedTeacher.name)).where(
        SyncedTeacher.school_id == school_id, SyncedTeacher.is_deleted.is_(False), SyncedTeacher.is_active.is_(True)
    ).order_by(SyncedTeacher.name))).scalars().all()
    return {
        "jenjang": sorted({jenjang_from_class(name) for name in classes}),
        "kelas": classes, "mata_pelajaran": subjects, "guru": teachers,
    }


async def build_guru_siswa_dashboard(
    db: AsyncSession, start: dt.date, end: dt.date,
    jenjang: str, kelas: str, mapel: str, guru: str, school_id: str | None = None,
) -> dict:
    """Monitoring Mapel: sesi pelajaran, kehadiran guru mengajar, dan kehadiran siswa per mapel.

    - Guru hadir mengajar: guru yang punya sesi absensi per mapel tercatat
      (SyncedClassAttendance) - School ID tidak punya clock-in mengajar tersendiri.
    - Guru tidak hadir mengajar: slot Jadwal Pelajaran (hari x kelas x mapel)
      yang sudah lewat tanpa sesi tercatat untuk kelas & mapel itu pada tanggal
      tersebut. Butuh Jadwal Pelajaran; tanpa jadwal nilainya null.
    """
    school_id = school_id or await _first_active_school(db)
    school = await db.get(School, school_id)
    school_timezone = school.timezone if school else "Asia/Makassar"
    late_cutoff = school.late_cutoff_time if school else None
    today = dt.datetime.now(dt.timezone.utc).astimezone(ZoneInfo(school_timezone)).date()
    start, end = resolve_range(None, start, end, today)

    student_stmt = select(SyncedStudent.class_name).where(SyncedStudent.school_id == school_id, SyncedStudent.is_deleted.is_(False))
    if kelas and kelas != "Semua":
        student_stmt = student_stmt.where(SyncedStudent.class_name == kelas)
    student_classes = [c for c in (await db.execute(student_stmt)).scalars().all() if c]
    if jenjang and jenjang != "Semua":
        student_classes = [c for c in student_classes if jenjang_from_class(c) == jenjang]
    class_size = Counter(student_classes)
    allowed_classes = set(class_size)
    class_filter_active = (kelas and kelas != "Semua") or (jenjang and jenjang != "Semua")

    def scoped(stmt, model):
        if class_filter_active:
            stmt = stmt.where(model.class_name.in_(allowed_classes) if allowed_classes else false())
        if mapel and mapel != "Semua":
            stmt = stmt.where(model.subject_name == mapel)
        if guru and guru != "Semua":
            stmt = stmt.where(model.teacher_name == guru)
        return stmt

    sessions = (await db.execute(scoped(select(SyncedClassAttendance).where(
        SyncedClassAttendance.school_id == school_id,
        SyncedClassAttendance.attendance_date.between(start, end),
        SyncedClassAttendance.is_deleted.is_(False),
    ), SyncedClassAttendance).order_by(SyncedClassAttendance.attendance_date, SyncedClassAttendance.start_time))).scalars().all()
    schedules = (await db.execute(scoped(select(SyncedSchedule).where(
        SyncedSchedule.school_id == school_id, SyncedSchedule.is_deleted.is_(False),
    ), SyncedSchedule))).scalars().all()

    # Kegiatan non-pelajaran di jadwal (upacara, ibadah, senam, kokurikuler, istirahat)
    # tidak pernah punya absensi mapel - jangan dihitung sebagai "guru tidak mengajar".
    schedules = [sch for sch in schedules if not is_non_lesson(sch.subject_name)]
    held = {(s.attendance_date, s.class_name, s.subject_name) for s in sessions}
    schedules_by_day: dict[int, list] = defaultdict(list)
    for sch in schedules:
        if (weekday := schedule_weekday(sch.day_of_week)) is not None:
            schedules_by_day[weekday].append(sch)
    expected, missed = [], []
    day = start
    while day <= min(end, today):
        for sch in schedules_by_day.get(day.weekday(), []):
            expected.append((day, sch))
            if (day, sch.class_name, sch.subject_name) not in held:
                missed.append((day, sch))
        day += dt.timedelta(days=1)
    has_schedule = bool(schedules)

    # --- KPI ---
    teachers_present = {s.teacher_name for s in sessions if s.teacher_name}
    teachers_missing = {sch.teacher_name for _, sch in missed if sch.teacher_name}
    covered_classes = {s.class_name for s in sessions if s.class_name} | {sch.class_name for sch in schedules if sch.class_name}
    siswa_terdaftar = sum(class_size[c] for c in covered_classes) if covered_classes else len(student_classes)
    present_total = sum(s.present_count for s in sessions)
    observed_total = sum(s.present_count + s.absent_count for s in sessions)

    attendance_stmt = select(
        SyncedStudentAttendance.status, SyncedStudentAttendance.clock_in_time, SyncedStudentAttendance.attendance_date,
    ).where(
        SyncedStudentAttendance.school_id == school_id,
        SyncedStudentAttendance.attendance_date.between(start, end),
    )
    if class_filter_active:
        attendance_stmt = attendance_stmt.where(SyncedStudentAttendance.class_name.in_(allowed_classes) if allowed_classes else false())
    status_counts = Counter(
        classify_status(status, clock_in, day, school_timezone, late_cutoff)
        for status, clock_in, day in (await db.execute(attendance_stmt)).all()
    )

    # --- Kotak per mapel ---
    subject_names = sorted({s.subject_name for s in sessions if s.subject_name} | {sch.subject_name for sch in schedules if sch.subject_name})
    per_mapel = []
    for name in subject_names:
        subject_sessions = [s for s in sessions if s.subject_name == name]
        present = sum(s.present_count for s in subject_sessions)
        observed = sum(s.present_count + s.absent_count for s in subject_sessions)
        missing = Counter(sch.teacher_name or "(guru belum diisi)" for _, sch in missed if sch.subject_name == name)
        per_mapel.append({
            "mapel": name,
            "persen_kehadiran": _pct(present, observed) if observed else None,
            "siswa_hadir": present, "siswa_tercatat": observed,
            "sesi_terjadwal": sum(1 for _, sch in expected if sch.subject_name == name) if has_schedule else None,
            "sesi_terlaksana": len(subject_sessions),
            "guru_mengajar": sorted({s.teacher_name for s in subject_sessions if s.teacher_name}),
            "guru_tidak_mengajar": [{"nama": n, "sesi": c} for n, c in sorted(missing.items(), key=lambda item: (-item[1], item[0]))],
        })

    # --- Tabel sesi & grafik ---
    monitoring_sesi = [{
        "tanggal": s.attendance_date.isoformat(), "jam": s.start_time, "sesi": s.session_label, "kelas": s.class_name,
        "mata_pelajaran": s.subject_name, "guru": s.teacher_name, "status_guru": "Hadir Mengajar",
        "siswa_hadir": s.present_count, "siswa_alpha": s.absent_count,
        "kehadiran_persen": _pct(s.present_count, s.present_count + s.absent_count),
    } for s in sessions]
    monitoring_sesi += [{
        "tanggal": day.isoformat(), "jam": sch.start_time, "sesi": sch.session_label, "kelas": sch.class_name,
        "mata_pelajaran": sch.subject_name, "guru": sch.teacher_name, "status_guru": "Tidak Mengajar",
        "siswa_hadir": None, "siswa_alpha": None, "kehadiran_persen": None,
    } for day, sch in missed]
    monitoring_sesi.sort(key=lambda r: (r["tanggal"], r["jam"] or "", r["kelas"] or ""))

    class_totals: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    daily_sessions: Counter = Counter()
    for s in sessions:
        if s.class_name:
            class_totals[s.class_name][0] += s.present_count
            class_totals[s.class_name][1] += s.present_count + s.absent_count
        daily_sessions[s.attendance_date] += 1
    kehadiran_per_kelas = sorted(
        [{"kelas": name, "persen": _pct(p, t)} for name, (p, t) in class_totals.items()],
        key=lambda item: item["persen"], reverse=True,
    )
    daily_missed = Counter(day for day, _ in missed)
    trend_guru = [
        {"tanggal": d.isoformat(), "jumlah_sesi": daily_sessions[d], "tidak_mengajar": daily_missed[d]}
        for d in sorted(set(daily_sessions) | set(daily_missed))
    ]

    perlu_perhatian = []
    if missed:
        perlu_perhatian.append(f"{len(missed)} sesi terjadwal tidak memiliki absensi mapel (guru dianggap tidak mengajar).")
    rated = [m for m in per_mapel if m["persen_kehadiran"] is not None]
    if rated:
        low = min(rated, key=lambda m: m["persen_kehadiran"])
        perlu_perhatian.append(f"Mata pelajaran {low['mapel']} memiliki kehadiran siswa terendah ({low['persen_kehadiran']}%).")
    if kehadiran_per_kelas:
        perlu_perhatian.append(f"Kelas {kehadiran_per_kelas[-1]['kelas']} memiliki kehadiran mapel terendah ({kehadiran_per_kelas[-1]['persen']}%).")
    if not has_schedule:
        perlu_perhatian.append("Jadwal Pelajaran belum diisi di School ID - jumlah guru tidak hadir mengajar belum bisa dihitung.")
    if not sessions:
        perlu_perhatian.append("Belum ada absensi per mata pelajaran tercatat di School ID pada periode ini.")

    return {
        "periode": {"start": start.isoformat(), "end": end.isoformat()},
        "kartu": {
            "total_sesi_pelajaran": len(expected) if has_schedule else len(sessions),
            "sesi_terlaksana": len(sessions),
            "guru_hadir_mengajar": len(teachers_present),
            "guru_tidak_hadir_mengajar": len(teachers_missing) if has_schedule else None,
            "siswa_terdaftar_mapel": siswa_terdaftar,
            "kehadiran_siswa_mapel": {"jumlah": present_total, "tercatat": observed_total, "persen": _pct(present_total, observed_total)},
            "izin": status_counts["Izin"], "sakit": status_counts["Sakit"],
        },
        "jadwal_tersedia": has_schedule,
        "per_mapel": per_mapel,
        "monitoring_sesi": monitoring_sesi,
        "trend_guru": trend_guru,
        "kehadiran_per_kelas": kehadiran_per_kelas,
        "perlu_perhatian": perlu_perhatian,
        "catatan": (
            "Guru dianggap hadir mengajar bila melakukan absensi siswa pada sesi mata pelajaran di School ID. "
            "Guru tidak hadir mengajar = sesi di Jadwal Pelajaran yang sudah lewat tanpa absensi mapel."
        ),
    }
