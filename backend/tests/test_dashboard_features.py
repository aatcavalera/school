import datetime as dt
import unittest

from fastapi import HTTPException

from app.access import SCHOOL_ROLE_LEVEL
from app.routers.admin_users import Manager
from app.access import CurrentUser
from app.routers.dashboard_synced import _hhmm, resolve_range, schedule_weekday, summarize_attendance
from app.security import create_access_token, renewed_token
from app.sync_service import SyncService

D = dt.date


class DateRangeTests(unittest.TestCase):
    def test_single_date_is_still_supported(self):
        self.assertEqual(resolve_range(D(2026, 12, 1), None, None, None), (D(2026, 12, 1), D(2026, 12, 1)))

    def test_defaults_to_latest_data_and_swaps_reversed_range(self):
        self.assertEqual(resolve_range(None, None, None, D(2026, 12, 11)), (D(2026, 12, 11), D(2026, 12, 11)))
        self.assertEqual(resolve_range(None, D(2026, 12, 9), D(2026, 12, 1), None), (D(2026, 12, 1), D(2026, 12, 9)))

    def test_range_longer_than_a_year_is_rejected(self):
        with self.assertRaises(HTTPException):
            resolve_range(None, D(2025, 1, 1), D(2026, 12, 1), None)


class AttendanceSummaryTests(unittest.TestCase):
    def rows(self):
        return [
            ("A", "X.1", D(2026, 11, 1), "Hadir", "07:00:00", "15:00:00"),   # di luar rentang: hanya untuk trend
            ("A", "X.1", D(2026, 12, 1), "Hadir", "07:00:00", "15:00:00"),
            ("B", "X.1", D(2026, 12, 1), "Alpha", None, None),
            ("A", "X.1", D(2026, 12, 2), "Terlambat", "07:40:00", None),
            ("B", "X.1", D(2026, 12, 2), "Alpha", None, None),
        ]

    def test_cards_count_only_rows_inside_range(self):
        result = summarize_attendance(self.rows(), D(2026, 12, 1), D(2026, 12, 2), 2)
        self.assertEqual(result["kartu"]["record_teramati"], 4)
        self.assertEqual(result["kartu"]["alpha"], 2)
        self.assertEqual(result["tingkat_kehadiran"]["persen"], 50.0)
        self.assertEqual(len(result["trend"]), 3)

    def test_top_lists_and_missing_checkout_are_per_range(self):
        result = summarize_attendance(self.rows(), D(2026, 12, 1), D(2026, 12, 2), 2)
        self.assertEqual(result["top_alpha"][0], {"nama": "B", "kelas": "X.1", "hari": 2})
        self.assertEqual(result["belum_absen_pulang"], [{"nama": "A", "kelas": "X.1", "tanggal": "2026-12-02"}])
        self.assertEqual(result["periode"]["hari"], 2)


class ParsingTests(unittest.TestCase):
    def test_clock_time_formats(self):
        for raw in ("07:10:32", "2026-12-01 07:10:32", "2026-12-01T07:10", "2026-12-01T07:10:00+08:00"):
            self.assertEqual(_hhmm(raw), "07:10", raw)
        self.assertIsNone(_hhmm(None))

    def test_schedule_weekday_accepts_names_and_numbers(self):
        self.assertEqual(schedule_weekday("Senin"), 0)
        self.assertEqual(schedule_weekday("Jum'at"), 4)
        self.assertEqual(schedule_weekday("friday"), 4)
        self.assertEqual(schedule_weekday("1"), 0)
        self.assertEqual(schedule_weekday("7"), 6)
        self.assertIsNone(schedule_weekday(""))

    def test_teacher_attendance_drops_weekend_and_sensitive_fields(self):
        svc = SyncService()
        self.assertIsNone(svc._normalize_teacher_attendance("s1", {"date": "2026-12-06", "user_name": "Guru A", "status": "Weekend"}))
        row = svc._normalize_teacher_attendance("s1", {
            "date": "2026-12-07", "user_name": "Guru  A", "status": "Hadir", "clock_in_time": "07:01:00",
            "clock_in_latitude": "0.5", "token": "secret",
        })
        self.assertEqual(row["teacher_name"], "Guru  A")
        self.assertNotIn("token", row)
        same = svc._normalize_teacher_attendance("s1", {"date": "2026-12-08", "user_name": "guru a", "status": "Absen"})
        self.assertEqual(row["teacher_key"], same["teacher_key"])


class AccessTests(unittest.TestCase):
    def test_role_levels_are_ordered(self):
        self.assertLess(SCHOOL_ROLE_LEVEL["viewer"], SCHOOL_ROLE_LEVEL["operator"])
        self.assertLess(SCHOOL_ROLE_LEVEL["operator"], SCHOOL_ROLE_LEVEL["school_admin"])

    def test_school_admin_can_only_delegate_viewer_and_operator_in_own_school(self):
        manager = Manager(CurrentUser(id=5, username="adm", role="school_admin"), {"school-a"})
        manager.check_role("viewer")
        manager.check_role("operator")
        with self.assertRaises(HTTPException):
            manager.check_role("school_admin")
        with self.assertRaises(HTTPException):
            manager.check_role("super_admin")
        manager.check_school("school-a")
        with self.assertRaises(HTTPException):
            manager.check_school("school-b")

    def test_session_is_renewed_only_after_half_life(self):
        self.assertIsNone(renewed_token(create_access_token("tv")))
        self.assertIsNone(renewed_token("not-a-token"))
        self.assertIsNone(renewed_token(None))


class ClassAttendanceSourceFormatTests(unittest.TestCase):
    def test_school_id_display_date_and_count_text(self):
        from app.sync_service import leading_int, parse_date
        self.assertEqual(parse_date("15/11/2025"), D(2025, 11, 15))
        self.assertEqual(parse_date("2025-11-15"), D(2025, 11, 15))
        self.assertEqual(leading_int("12 Siswa"), 12)
        self.assertEqual(leading_int(3), 3)
        self.assertEqual(leading_int(None), 0)

    def test_real_shaped_row_maps_teacher_and_times(self):
        row = {
            "uuid": "u1", "id": 9, "date": "03/12/2026", "time_from": "08:45:00", "time_to": "10:15:00",
            "class": "X.1", "subject": "Matematika", "present_count": "30 Siswa", "absent_count": "2 Siswa",
            "actor_id": 77, "actor_type": "App\\Models\\Teacher",
        }
        result = SyncService()._normalize_class_attendance("s1", row, {"77": "Guru Mat"})
        self.assertEqual(result["attendance_date"], D(2026, 12, 3))
        self.assertEqual(result["teacher_name"], "Guru Mat")
        self.assertEqual((result["present_count"], result["absent_count"]), (30, 2))
        self.assertEqual(result["start_time"], "08:45:00")


class SchoolRegistrationTests(unittest.TestCase):
    def test_school_create_requires_https_and_known_category(self):
        from pydantic import ValidationError
        from app.routers.admin_users import DEFAULT_SCHOOL_ID_URL, SchoolCreate
        self.assertTrue(DEFAULT_SCHOOL_ID_URL.startswith("https://"))
        with self.assertRaises(ValidationError):
            SchoolCreate(username="", password="x")
        self.assertEqual(SchoolCreate(username="u", password="p").base_url, DEFAULT_SCHOOL_ID_URL)


class ScheduleSourceFormatTests(unittest.TestCase):
    """Format asli /ajax/get/schedules: tanpa uuid, day angka, mapel di `school_subjects`."""

    ROW = {
        "id": 98765, "class_student_id": 54401, "day": 1, "semester": 1, "type": 1,
        "start_time": "07:15:00", "end_time": "08:00:00", "school_subjects": "Upacara",
        "school_subjects_id": 11, "teacher_id": 501, "teacher": None, "updated_at": "2026-07-10 08:00:00",
    }

    def test_normalize_real_row(self):
        from app.integrations.school_id.contracts import CONTRACTS, sanitize_row
        row = sanitize_row(CONTRACTS["schedules"], self.ROW | {"secret_field": "x"})
        self.assertNotIn("secret_field", row)
        out = SyncService()._normalize_schedule("s1", "y1", "class-uuid", "X-1", row, {"501": "Guru A"})
        self.assertEqual(out["source_uuid"], "schedule:98765")
        self.assertEqual(out["day_of_week"], "Senin")
        self.assertEqual(schedule_weekday(out["day_of_week"]), 0)
        self.assertEqual((out["start_time"], out["end_time"]), ("07:15", "08:00"))
        self.assertEqual(out["subject_name"], "Upacara")
        self.assertEqual(out["teacher_name"], "Guru A")

    def test_teacher_optional(self):
        out = SyncService()._normalize_schedule("s1", "y1", "c", "X-1", self.ROW | {"teacher_id": None}, {})
        self.assertIsNone(out["teacher_name"])

    def test_current_semester(self):
        from types import SimpleNamespace
        from app.sync_service import current_semester
        year = SimpleNamespace(even_start=dt.date(2027, 1, 4))
        self.assertEqual(current_semester(year, dt.date(2026, 12, 12)), "1")
        self.assertEqual(current_semester(year, dt.date(2027, 2, 1)), "2")
        self.assertEqual(current_semester(SimpleNamespace(even_start=None), dt.date(2027, 2, 1)), "1")

    def test_class_contract_keeps_numeric_id(self):
        from app.integrations.school_id.contracts import CONTRACTS
        self.assertIn("id", CONTRACTS["classes"].fields)


class NonLessonTests(unittest.TestCase):
    def test_activities_are_not_lessons(self):
        from app.routers.dashboard_synced import is_non_lesson
        for name in ("Upacara", "Sholat Dhuha", "Senam", "Kokurikuler", None):
            self.assertTrue(is_non_lesson(name), name)
        for name in ("Matematika", "Pendidikan Agama dan Budi Pekerti", "PJOK", "Bahasa Inggris"):
            self.assertFalse(is_non_lesson(name), name)


class TeachingAttendanceTests(unittest.TestCase):
    def test_present_missed_leave_and_pending(self):
        from types import SimpleNamespace as N
        from app.routers.dashboard_synced import teaching_attendance
        sch = lambda day, t, start, end, subj="Matematika": N(day_of_week=day, teacher_name=t, start_time=start, end_time=end, class_name="X-1", subject_name=subj)
        schedules = [
            sch("Senin", "Guru A", "07:30", "09:00"), sch("Senin", "Guru B", "09:00", "10:30"),
            sch("Senin", "Guru C", "13:00", "14:30"), sch("Senin", None, "10:30", "12:00"),
            sch("Senin", "Guru D", "07:00", "07:30", "Upacara"), sch("Senin", "Guru E", "07:30", "09:00"),
        ]
        monday = dt.date(2026, 12, 7)
        sessions = [N(attendance_date=monday, teacher_name="guru a", class_name="X-1", subject_name="Matematika", start_time="07:30")]
        leaves = {("guru e", monday): "Sakit"}
        out = teaching_attendance(schedules, sessions, leaves, monday, monday, dt.datetime(2026, 12, 7, 11, 0))
        k = out["kartu"]
        self.assertEqual(k["guru_hadir_mengajar"], 1)          # A
        self.assertEqual(k["guru_tidak_absen_mengajar"], 1)    # B (C belum lewat, D upacara, E sakit)
        self.assertEqual(k["sakit"], 1)
        self.assertEqual(k["guru_terjadwal"], 3)               # A, B, E (C belum lewat)
        self.assertEqual(out["sesi_tanpa_guru_per_minggu"], 1)
        self.assertEqual([g["nama"] for g in out["belum_absen_hari_ini"]], ["Guru B"])


class FillAbsentTests(unittest.TestCase):
    """Alpha = total siswa - (Hadir + Terlambat + Izin + Sakit); hari berjalan = Belum Absen Masuk."""

    def test_missing_students_become_alpha_or_pending(self):
        from collections import Counter
        from app.routers.dashboard_synced import fill_absent_from_roster
        d1, d2 = dt.date(2026, 12, 10), dt.date(2026, 12, 11)
        roster = [("Ani", "X-1"), ("Budi", "X-1"), ("Cici", "X-1"), ("Dodi", "X-1")]
        rows = [
            ("Ani", "X-1", d1, "Hadir", "07:00", None), ("Budi", "X-1", d1, "Sakit", None, None),
            ("Cici", "X-1", d1, "Alpha", None, None),
            ("ani", "X-1", d2, "Terlambat", "07:40", None),
        ]
        out = fill_absent_from_roster(rows, roster, pending_day=d2)
        day1 = Counter(r[3] for r in out if r[2] == d1)
        day2 = Counter(r[3] for r in out if r[2] == d2)
        self.assertEqual(day1, Counter({"Hadir": 1, "Sakit": 1, "Alpha": 2}))          # 4 - 2
        self.assertEqual(day2, Counter({"Terlambat": 1, "Belum Absen Masuk": 3}))      # 4 - 1
        self.assertEqual(len(out), 8)

    def test_days_without_any_data_are_not_filled(self):
        from app.routers.dashboard_synced import fill_absent_from_roster
        self.assertEqual(fill_absent_from_roster([], [("Ani", "X-1")], None), [])

    def test_duplicate_names_counted_separately(self):
        from app.routers.dashboard_synced import fill_absent_from_roster
        d = dt.date(2026, 12, 10)
        out = fill_absent_from_roster([("Ani", "X-1", d, "Hadir", "07:00", None)], [("Ani", "X-1"), ("Ani", "X-1")], None)
        self.assertEqual(sorted(r[3] for r in out), ["Alpha", "Hadir"])
