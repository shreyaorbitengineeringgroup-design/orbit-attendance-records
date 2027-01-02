from datetime import datetime, time, timedelta
import pytz
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.devices.models import RawPunchLog
from apps.employees.models import Employee
from apps.leaves.models import LeaveRecord
from .models import AttendanceFinalization, AttendancePolicy, DailyAttendance, Holiday

IST = pytz.timezone(getattr(settings, 'TIME_ZONE', 'Asia/Kolkata'))


def evaluate_attendance_status(
    punches,
    target_date,
    policy,
    is_holiday=False,
    has_approved_leave=False,
    is_finalized=False,
):
    """
    Pure, deterministic attendance rule engine function.

    Default policy rules:
    1. Authorized admin-approved leave -> LEAVE
    2. Company holiday -> HOLIDAY
    3. Configured weekly off -> WEEKLY_OFF
    4. No punch on working day -> ABSENT (after finalization) or NO_PUNCH (before finalization)
    5. Single punch (missing check-in or check-out) -> INCOMPLETE (never treated as both!)
    6. First punch <= checkin_cutoff AND last punch >= checkout_cutoff -> FULL_DAY
    7. First punch > checkin_cutoff -> HALF_DAY (regardless of checkout time)
    8. Last punch < checkout_cutoff (when both punches exist) -> HALF_DAY
    """
    result = {
        'status': DailyAttendance.Status.NO_PUNCH,
        'check_in': None,
        'check_out': None,
        'working_minutes': 0,
        'is_late': False,
        'is_early_departure': False,
    }

    if has_approved_leave:
        result['status'] = DailyAttendance.Status.LEAVE
        return result

    if is_holiday:
        result['status'] = DailyAttendance.Status.HOLIDAY
        return result

    working_days = policy.working_days if policy.working_days else [0, 1, 2, 3, 4, 5]
    if target_date.weekday() not in working_days:
        result['status'] = DailyAttendance.Status.WEEKLY_OFF
        return result

    if not punches:
        result['status'] = DailyAttendance.Status.ABSENT
        return result

    # Sort punches chronologically in IST
    sorted_punches = sorted(punches, key=lambda p: p.punch_timestamp)
    now_ist = timezone.now().astimezone(IST)
    before_declaration = (target_date == now_ist.date()) and (now_ist.time() < policy.finalization_time) and (not is_finalized)

    # First punch of the day is ALWAYS Check-In (compare at minute precision so 10:00:54 counts as 10:00)
    first_punch = sorted_punches[0]
    check_in_dt = first_punch.punch_timestamp
    in_time = check_in_dt.astimezone(IST).time()
    is_late = in_time.replace(second=0, microsecond=0) > policy.checkin_cutoff.replace(second=0, microsecond=0)

    # Ignore any punch within 1 hour (3600s) of Check-In as Check-Out;
    # otherwise use the very last punch of the day as Check-Out.
    valid_checkouts = [
        p for p in sorted_punches[1:]
        if (p.punch_timestamp - check_in_dt).total_seconds() >= 3600
    ]

    if not valid_checkouts:
        result['check_in'] = check_in_dt
        result['is_late'] = is_late
        if before_declaration:
            result['status'] = DailyAttendance.Status.HALF_DAY if is_late else DailyAttendance.Status.FULL_DAY
        else:
            result['status'] = DailyAttendance.Status.INCOMPLETE
        return result

    last_punch = valid_checkouts[-1]
    check_out_dt = last_punch.punch_timestamp
    out_time = check_out_dt.astimezone(IST).time()

    duration_seconds = max(0, int((check_out_dt - check_in_dt).total_seconds()))
    working_minutes = duration_seconds // 60

    is_early = out_time < policy.checkout_cutoff

    if before_declaration:
        status = DailyAttendance.Status.HALF_DAY if is_late else DailyAttendance.Status.FULL_DAY
    elif is_late or is_early:
        status = DailyAttendance.Status.HALF_DAY
    else:
        status = DailyAttendance.Status.FULL_DAY

    result.update({
        'status': status,
        'check_in': check_in_dt,
        'check_out': check_out_dt,
        'working_minutes': working_minutes,
        'is_late': is_late,
        'is_early_departure': is_early,
    })
    return result


def _get_day_bounds_ist(target_date):
    start_ist = IST.localize(datetime.combine(target_date, time.min))
    end_ist = IST.localize(datetime.combine(target_date, time.max))
    return start_ist, end_ist


def recalculate_employee_day(employee_id, target_date, policy=None, force=False):
    """
    Recalculate a single employee's daily attendance record.
    Preserves manual corrections unless force=True.
    """
    employee = Employee.objects.filter(pk=employee_id).first()
    if not employee:
        return None

    existing = DailyAttendance.objects.filter(employee=employee, date=target_date).first()
    if existing and existing.is_manual_override and not force:
        return existing

    if policy is None:
        policy = AttendancePolicy.get_active()

    is_finalized = AttendanceFinalization.objects.filter(date=target_date).exists()
    is_holiday = Holiday.objects.filter(date=target_date).exists()
    leave = LeaveRecord.objects.filter(
        employee=employee,
        start_date__lte=target_date,
        end_date__gte=target_date,
        status=LeaveRecord.Status.APPROVED,
    ).select_related('leave_type').first()

    start_ist, end_ist = _get_day_bounds_ist(target_date)
    punches = list(
        RawPunchLog.objects.filter(
            employee=employee,
            punch_timestamp__gte=start_ist,
            punch_timestamp__lte=end_ist,
        ).order_by('punch_timestamp')
    )

    evaluated = evaluate_attendance_status(
        punches=punches,
        target_date=target_date,
        policy=policy,
        is_holiday=is_holiday,
        has_approved_leave=bool(leave),
        is_finalized=is_finalized,
    )

    defaults = {
        'check_in': evaluated['check_in'],
        'check_out': evaluated['check_out'],
        'working_minutes': evaluated['working_minutes'],
        'status': evaluated['status'],
        'is_late': evaluated['is_late'],
        'is_early_departure': evaluated['is_early_departure'],
        'is_finalized': is_finalized,
        'leave_type_name': leave.leave_type.name if leave else '',
    }

    if existing:
        for k, v in defaults.items():
            setattr(existing, k, v)
        if force:
            existing.is_manual_override = False
            existing.correction_reason = ''
        existing.save()
        return existing
    else:
        return DailyAttendance.objects.create(employee=employee, date=target_date, **defaults)


def recalculate_date(target_date, force=False):
    """Recalculate attendance for all active employees on target_date."""
    policy = AttendancePolicy.get_active()
    employees = Employee.objects.filter(is_active=True, joining_date__lte=target_date)
    count = 0
    for emp in employees:
        recalculate_employee_day(emp.id, target_date, policy=policy, force=force)
        count += 1
    return count


def finalize_date(target_date, user, remarks=''):
    """Finalize attendance for target_date, marking remaining NO_PUNCH records as ABSENT."""
    with transaction.atomic():
        fin, created = AttendanceFinalization.objects.get_or_create(
            date=target_date,
            defaults={'finalized_by': user, 'remarks': remarks},
        )
        if not created:
            fin.finalized_by = user
            fin.remarks = remarks or fin.remarks
            fin.finalized_at = timezone.now()
            fin.save()

        recalculate_date(target_date, force=False)
        DailyAttendance.objects.filter(date=target_date).update(is_finalized=True)
    return fin
