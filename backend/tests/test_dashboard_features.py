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
