from datetime import date, datetime, time
import pytz
from django.test import Client, TestCase

from apps.accounts.models import User
from apps.attendance.models import AttendancePolicy, DailyAttendance, Holiday
from apps.attendance.services import finalize_date, recalculate_employee_day
from apps.devices.models import BiometricDevice, RawPunchLog, UnmappedPunch
from apps.employees.models import Department, Employee
from apps.leaves.models import LeaveRecord, LeaveType

IST = pytz.timezone('Asia/Kolkata')


def _ist_dt(d: date, h: int, m: int, s: int = 0):
    return IST.localize(datetime(d.year, d.month, d.day, h, m, s))


class AttendanceRuleEngineTests(TestCase):
    def setUp(self):
        self.policy = AttendancePolicy.objects.create(
            name='Default Test Policy',
            checkin_cutoff=time(10, 30),
            checkout_cutoff=time(16, 0),
            finalization_time=time(23, 0),
            working_days=[0, 1, 2, 3, 4, 5],  # Mon-Sat working, Sun off
        )
        self.dept = Department.objects.create(name='Engineering')
        self.emp = Employee.objects.create(
            employee_id='EMP001',
            name='Test Employee',
            department=self.dept,
            designation='Engineer',
            biometric_user_id='101',
            joining_date=date(2025, 1, 1),
        )
        self.device = BiometricDevice.objects.create(
            serial_number='DEV-TEST-01',
            name='Main Gate',
            is_active=True,
        )
        self.admin = User.objects.create_superuser(
            username='admin_test',
            email='admin@test.local',
            password='Password@123',
            role=User.Role.ADMIN,
        )
        self.leave_type = LeaveType.objects.create(name='Casual Leave', code='CL')
        self.work_day = date(2026, 3, 2)  # Monday
        self.sunday = date(2026, 3, 1)    # Sunday

    def _add_punch(self, d, h, m, direction='0', bio_id='101', emp=None):
        return RawPunchLog.objects.create(
            employee=emp if emp is not None else self.emp,
            device=self.device,
            biometric_user_id=bio_id,
            punch_timestamp=_ist_dt(d, h, m),
            device_serial_number=self.device.serial_number,
            punch_direction=direction,
        )

    def test_full_day_exact_boundary(self):
        # Check-in at 10:30 AM and check-out at 4:00 PM -> Full Day
        self._add_punch(self.work_day, 10, 30, '0')
        self._add_punch(self.work_day, 16, 0, '1')
        rec = recalculate_employee_day(self.emp.id, self.work_day, self.policy)
        self.assertEqual(rec.status, DailyAttendance.Status.FULL_DAY)
        self.assertFalse(rec.is_late)
        self.assertFalse(rec.is_early_departure)
        self.assertEqual(rec.working_minutes, 330)

    def test_late_checkin_half_day_even_with_late_checkout(self):
        # Check-in at 10:31 AM and check-out at 7:00 PM -> Half Day
        self._add_punch(self.work_day, 10, 31, '0')
        self._add_punch(self.work_day, 19, 0, '1')
        rec = recalculate_employee_day(self.emp.id, self.work_day, self.policy)
        self.assertEqual(rec.status, DailyAttendance.Status.HALF_DAY)
        self.assertTrue(rec.is_late)
        self.assertFalse(rec.is_early_departure)

    def test_early_checkout_half_day(self):
        # Check-in at 9:15 AM and check-out at 3:59 PM -> Half Day
        self._add_punch(self.work_day, 9, 15, '0')
        self._add_punch(self.work_day, 15, 59, '1')
        rec = recalculate_employee_day(self.emp.id, self.work_day, self.policy)
        self.assertEqual(rec.status, DailyAttendance.Status.HALF_DAY)
        self.assertFalse(rec.is_late)
        self.assertTrue(rec.is_early_departure)

    def test_single_punch_is_incomplete_not_both(self):
        self._add_punch(self.work_day, 9, 30, '0')
        rec = recalculate_employee_day(self.emp.id, self.work_day, self.policy)
        self.assertEqual(rec.status, DailyAttendance.Status.INCOMPLETE)
        self.assertIsNotNone(rec.check_in)
        self.assertIsNone(rec.check_out)
        self.assertEqual(rec.working_minutes, 0)

    def test_first_and_last_punch_used(self):
        self._add_punch(self.work_day, 9, 0, '0')
        self._add_punch(self.work_day, 13, 0, '2')
        self._add_punch(self.work_day, 14, 0, '3')
        self._add_punch(self.work_day, 18, 0, '1')
        rec = recalculate_employee_day(self.emp.id, self.work_day, self.policy)
        self.assertEqual(rec.status, DailyAttendance.Status.FULL_DAY)
        self.assertEqual(rec.working_minutes, 540)

    def test_no_punch_pending_before_finalization_and_absent_after(self):
        rec = recalculate_employee_day(self.emp.id, self.work_day, self.policy)
        self.assertEqual(rec.status, DailyAttendance.Status.NO_PUNCH)

        finalize_date(self.work_day, self.admin, remarks='End of day')
        rec.refresh_from_db()
        self.assertEqual(rec.status, DailyAttendance.Status.ABSENT)
        self.assertTrue(rec.is_finalized)

    def test_weekly_off_and_holiday(self):
        rec_sun = recalculate_employee_day(self.emp.id, self.sunday, self.policy)
        self.assertEqual(rec_sun.status, DailyAttendance.Status.WEEKLY_OFF)

        Holiday.objects.create(name='Founders Day', date=self.work_day)
        rec_hol = recalculate_employee_day(self.emp.id, self.work_day, self.policy)
        self.assertEqual(rec_hol.status, DailyAttendance.Status.HOLIDAY)

    def test_approved_leave_and_manual_correction_preservation(self):
        LeaveRecord.objects.create(
            employee=self.emp,
            leave_type=self.leave_type,
            start_date=self.work_day,
            end_date=self.work_day,
            reason='Family event',
            status=LeaveRecord.Status.APPROVED,
            approved_by=self.admin,
        )
        rec = recalculate_employee_day(self.emp.id, self.work_day, self.policy)
        self.assertEqual(rec.status, DailyAttendance.Status.LEAVE)

        # Manual override must survive recalculation
        rec.status = DailyAttendance.Status.FULL_DAY
        rec.is_manual_override = True
        rec.correction_reason = 'On client site'
        rec.save()

        recalculated = recalculate_employee_day(self.emp.id, self.work_day, self.policy)
        self.assertEqual(recalculated.status, DailyAttendance.Status.FULL_DAY)
        self.assertTrue(recalculated.is_manual_override)

    def test_adms_push_deduplication_and_unmapped_queue(self):
        client = Client()
        # Handshake
        resp = client.get(f'/iclock/cdata?SN={self.device.serial_number}&options=all')
        self.assertEqual(resp.status_code, 200)
        self.assertIn('GET OPTION FROM:', resp.content.decode())

        # Push mapped + unmapped punches
        payload = (
            '101\t2026-03-02 09:30:00\t0\t1\t0\n'
            '101\t2026-03-02 17:30:00\t1\t1\t0\n'
            '999\t2026-03-02 10:00:00\t0\t1\t0\n'
        )
        r1 = client.post(
            f'/iclock/cdata?SN={self.device.serial_number}&table=ATTLOG',
            data=payload,
            content_type='text/plain',
        )
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.content.decode().strip(), 'OK: 3')
        self.assertEqual(RawPunchLog.objects.count(), 3)
        self.assertEqual(UnmappedPunch.objects.filter(biometric_user_id='999', status='PENDING').count(), 1)

        # Re-send duplicate payload -> 0 accepted
        r2 = client.post(
            f'/iclock/cdata?SN={self.device.serial_number}&table=ATTLOG',
            data=payload,
            content_type='text/plain',
        )
        self.assertEqual(r2.content.decode().strip(), 'OK: 0')
        self.assertEqual(RawPunchLog.objects.count(), 3)

        # Verify automatic attendance calculation happened
        att = DailyAttendance.objects.get(employee=self.emp, date=self.work_day)
        self.assertEqual(att.status, DailyAttendance.Status.FULL_DAY)

        # Unregistered device rejected
        r3 = client.post(
            '/iclock/cdata?SN=UNKNOWN-SN&table=ATTLOG',
            data=payload,
            content_type='text/plain',
        )
        self.assertEqual(r3.status_code, 403)
