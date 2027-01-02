import csv
import io
from calendar import monthrange
from datetime import date, datetime, timedelta
import pytz
import openpyxl
from openpyxl.styles import Font, PatternFill
from django.conf import settings
from django.db.models import Count, Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.attendance.models import AttendancePolicy, DailyAttendance, Holiday
from apps.devices.models import BiometricDevice, RawPunchLog, UnmappedPunch
from apps.employees.models import Department, Employee
from apps.leaves.models import LeaveRecord

IST = pytz.timezone(getattr(settings, 'TIME_ZONE', 'Asia/Kolkata'))


def _export_response(filename_base, headers, rows, fmt):
    if fmt == 'csv':
        resp = HttpResponse(content_type='text/csv; charset=utf-8')
        resp['Content-Disposition'] = f'attachment; filename="{filename_base}.csv"'
        writer = csv.writer(resp)
        writer.writerow(headers)
        for r in rows:
            writer.writerow(r)
        return resp

    if fmt in ('xlsx', 'excel'):
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = 'Report'
        ws.append(headers)
        header_fill = PatternFill(start_color='0284C7', end_color='0284C7', fill_type='solid')
        header_font = Font(bold=True, color='FFFFFF')
        for cell in ws[1]:
            cell.fill = header_fill
            cell.font = header_font
        for r in rows:
            ws.append(list(r))
        for col in ws.columns:
            max_len = max((len(str(c.value or '')) for c in col), default=10)
            ws.column_dimensions[col[0].column_letter].width = min(max_len + 4, 45)
        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)
        resp = HttpResponse(
            buf.getvalue(),
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        resp['Content-Disposition'] = f'attachment; filename="{filename_base}.xlsx"'
        return resp
    return None


def _fmt_time(dt):
    if not dt:
        return ''
    return dt.astimezone(IST).strftime('%H:%M:%S')


def _parse_date(val, default):
    if not val:
        return default
    return datetime.strptime(val, '%Y-%m-%d').date()


class DashboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()
        target_date = _parse_date(request.query_params.get('date'), today)

        total_employees = Employee.objects.filter(is_active=True).count()
        eligible_employees = Employee.objects.filter(is_active=True, joining_date__lte=target_date).count()
        day_qs = DailyAttendance.objects.filter(date=target_date, employee__is_active=True)

        # Auto-ensure every eligible active employee has a daily row (creates Absent/Leave/Holiday/Weekly Off)
        if eligible_employees > day_qs.count():
            from apps.attendance.services import recalculate_date
            recalculate_date(target_date, force=False)
            day_qs = DailyAttendance.objects.filter(date=target_date, employee__is_active=True)

        status_counts = {
            row['status']: row['c']
            for row in day_qs.values('status').annotate(c=Count('id'))
        }
        # Include NO_PUNCH in unfinalized counts cleanly while also exposing Absent
        full_day = status_counts.get('FULL_DAY', 0)
        half_day = status_counts.get('HALF_DAY', 0)
        absent = status_counts.get('ABSENT', 0)
        on_leave = status_counts.get('LEAVE', 0)
        incomplete = status_counts.get('INCOMPLETE', 0)
        no_punch = status_counts.get('NO_PUNCH', 0)

        # Daily trend for last 14 days
        trend_start = target_date - timedelta(days=13)
        trend_qs = (
            DailyAttendance.objects.filter(date__gte=trend_start, date__lte=target_date)
            .values('date')
            .annotate(
                full_day=Count('id', filter=Q(status='FULL_DAY')),
                half_day=Count('id', filter=Q(status='HALF_DAY')),
                absent=Count('id', filter=Q(status='ABSENT')),
                on_leave=Count('id', filter=Q(status='LEAVE')),
                incomplete=Count('id', filter=Q(status='INCOMPLETE')),
            )
            .order_by('date')
        )
        trend_map = {str(item['date']): item for item in trend_qs}
        trends = []
        for i in range(14):
            d = trend_start + timedelta(days=i)
            key = str(d)
            t = trend_map.get(key, {})
            trends.append({
                'date': key,
                'label': d.strftime('%d %b'),
                'full_day': t.get('full_day', 0),
                'half_day': t.get('half_day', 0),
                'absent': t.get('absent', 0),
                'on_leave': t.get('on_leave', 0),
                'incomplete': t.get('incomplete', 0),
            })

        # Department-wise breakdown for target_date
        departments = []
        for dept in Department.objects.filter(is_active=True):
            d_total = Employee.objects.filter(department=dept, is_active=True).count()
            d_att = day_qs.filter(employee__department=dept)
            departments.append({
                'department': dept.name,
                'total': d_total,
                'full_day': d_att.filter(status='FULL_DAY').count(),
                'half_day': d_att.filter(status='HALF_DAY').count(),
                'absent': d_att.filter(status='ABSENT').count(),
                'on_leave': d_att.filter(status='LEAVE').count(),
                'incomplete': d_att.filter(status='INCOMPLETE').count(),
            })

        # Recent punches
        recent_punches = [
            {
                'id': p.id,
                'employee_id_code': p.employee.employee_id if p.employee else None,
                'employee_name': p.employee.name if p.employee else f'Unmapped ({p.biometric_user_id})',
                'biometric_user_id': p.biometric_user_id,
                'punch_timestamp': p.punch_timestamp.astimezone(IST).strftime('%Y-%m-%d %H:%M:%S'),
                'device_serial_number': p.device_serial_number,
                'direction': p.get_punch_direction_display(),
            }
            for p in RawPunchLog.objects.select_related('employee').all()[:12]
        ]

        # Devices connectivity
        devices = [
            {
                'id': dev.id,
                'name': dev.name,
                'serial_number': dev.serial_number,
                'location': dev.location,
                'is_online': dev.is_online,
                'last_seen': dev.last_seen.astimezone(IST).strftime('%Y-%m-%d %H:%M:%S') if dev.last_seen else None,
                'last_sync_at': dev.last_sync_at.astimezone(IST).strftime('%Y-%m-%d %H:%M:%S') if dev.last_sync_at else None,
                'total_punches_received': dev.total_punches_received,
            }
            for dev in BiometricDevice.objects.filter(is_active=True)
        ]

        unmapped_pending = UnmappedPunch.objects.filter(status=UnmappedPunch.Status.PENDING).count()

        holiday_obj = Holiday.objects.filter(date=target_date).first()
        upcoming_holiday = Holiday.objects.filter(date__gt=target_date).order_by('date').first()
        policy = AttendancePolicy.get_active()
        is_weekly_off = target_date.weekday() not in (policy.working_days or [0, 1, 2, 3, 4, 5])

        return Response({
            'date': str(target_date),
            'day_info': {
                'is_holiday': bool(holiday_obj),
                'holiday_name': holiday_obj.name if holiday_obj else None,
                'holiday_description': holiday_obj.description if holiday_obj else '',
                'is_weekly_off': is_weekly_off,
                'weekday_name': target_date.strftime('%A'),
                'upcoming_holiday': (
                    {'name': upcoming_holiday.name, 'date': str(upcoming_holiday.date)}
                    if upcoming_holiday else None
                ),
            },
            'summary': {
                'total_employees': total_employees,
                'full_day': full_day,
                'half_day': half_day,
                'absent': absent,
                'on_leave': on_leave,
                'incomplete': incomplete,
                'no_punch': no_punch,
                'unmapped_pending': unmapped_pending,
            },
            'trends': trends,
            'department_breakdown': departments,
            'recent_punches': recent_punches,
            'devices': devices,
        })


class ReportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, report_type):
        today = timezone.localdate()
        export_fmt = (request.query_params.get('export') or '').lower()
        dept_id = request.query_params.get('department')
        emp_id = request.query_params.get('employee')
        date_from = _parse_date(request.query_params.get('date_from'), today)
        date_to = _parse_date(request.query_params.get('date_to'), date_from)

        if report_type == 'daily':
            qs = DailyAttendance.objects.select_related('employee', 'employee__department').filter(date=date_from)
            if dept_id:
                qs = qs.filter(employee__department_id=dept_id)
            headers = ['Employee ID', 'Name', 'Department', 'Date', 'Check-In', 'Check-Out', 'Duration', 'Status', 'Remarks']
            rows = [
                [
                    r.employee.employee_id, r.employee.name, r.employee.department.name, str(r.date),
                    _fmt_time(r.check_in), _fmt_time(r.check_out), r.working_duration_display,
                    r.get_status_display(), r.remarks,
                ]
                for r in qs
            ]
            if export_fmt:
                return _export_response(f'daily_attendance_{date_from}', headers, rows, export_fmt)
            return Response({'headers': headers, 'rows': rows, 'report_type': report_type})

        if report_type == 'monthly':
            year = int(request.query_params.get('year', today.year))
            month = int(request.query_params.get('month', today.month))
            days_in_month = monthrange(year, month)[1]
            s_date = date(year, month, 1)
            e_date = date(year, month, days_in_month)
            emp_qs = Employee.objects.select_related('department').filter(is_active=True)
            if dept_id:
                emp_qs = emp_qs.filter(department_id=dept_id)
            recs = DailyAttendance.objects.filter(date__gte=s_date, date__lte=e_date)
            lookup = {(r.employee_id, r.date.day): r.status for r in recs}
            short = {
                'FULL_DAY': 'P', 'HALF_DAY': 'HD', 'ABSENT': 'A',
                'LEAVE': 'L', 'INCOMPLETE': 'INC', 'WEEKLY_OFF': 'WO', 'HOLIDAY': 'H', 'NO_PUNCH': '-',
            }
            headers = ['Employee ID', 'Name', 'Department'] + [str(d) for d in range(1, days_in_month + 1)] + ['Full', 'Half', 'Absent', 'Leave', 'Incomplete']
            rows = []
            for emp in emp_qs:
                day_vals = []
                counts = {'FULL_DAY': 0, 'HALF_DAY': 0, 'ABSENT': 0, 'LEAVE': 0, 'INCOMPLETE': 0}
                for d in range(1, days_in_month + 1):
                    st = lookup.get((emp.id, d), '')
                    day_vals.append(short.get(st, ''))
                    if st in counts:
                        counts[st] += 1
                rows.append([emp.employee_id, emp.name, emp.department.name] + day_vals + [counts['FULL_DAY'], counts['HALF_DAY'], counts['ABSENT'], counts['LEAVE'], counts['INCOMPLETE']])
            if export_fmt:
                return _export_response(f'monthly_register_{year}_{month:02d}', headers, rows, export_fmt)
            return Response({'headers': headers, 'rows': rows, 'report_type': report_type})

        if report_type == 'employee':
            qs = DailyAttendance.objects.select_related('employee', 'employee__department').filter(date__gte=date_from, date__lte=date_to)
            if emp_id:
                qs = qs.filter(employee_id=emp_id)
            if dept_id:
                qs = qs.filter(employee__department_id=dept_id)
            headers = ['Date', 'Employee ID', 'Name', 'Department', 'Check-In', 'Check-Out', 'Duration', 'Status', 'Remarks']
            rows = [
                [
                    str(r.date), r.employee.employee_id, r.employee.name, r.employee.department.name,
                    _fmt_time(r.check_in), _fmt_time(r.check_out), r.working_duration_display,
                    r.get_status_display(), r.remarks,
                ]
                for r in qs.order_by('employee__employee_id', 'date')
            ]
            if export_fmt:
                return _export_response(f'employee_attendance_{date_from}_{date_to}', headers, rows, export_fmt)
            return Response({'headers': headers, 'rows': rows, 'report_type': report_type})

        if report_type == 'department':
            qs = DailyAttendance.objects.filter(date__gte=date_from, date__lte=date_to)
            headers = ['Department', 'Total Employees', 'Full Day', 'Half Day', 'Absent', 'Leave', 'Incomplete Punch']
            rows = []
            for dept in Department.objects.filter(is_active=True):
                d_qs = qs.filter(employee__department=dept)
                rows.append([
                    dept.name,
                    Employee.objects.filter(department=dept, is_active=True).count(),
                    d_qs.filter(status='FULL_DAY').count(),
                    d_qs.filter(status='HALF_DAY').count(),
                    d_qs.filter(status='ABSENT').count(),
                    d_qs.filter(status='LEAVE').count(),
                    d_qs.filter(status='INCOMPLETE').count(),
                ])
            if export_fmt:
                return _export_response(f'department_report_{date_from}_{date_to}', headers, rows, export_fmt)
            return Response({'headers': headers, 'rows': rows, 'report_type': report_type})

        if report_type == 'late-arrival':
            qs = DailyAttendance.objects.select_related('employee', 'employee__department').filter(date__gte=date_from, date__lte=date_to, is_late=True)
            if dept_id:
                qs = qs.filter(employee__department_id=dept_id)
            headers = ['Date', 'Employee ID', 'Name', 'Department', 'Check-In', 'Check-Out', 'Status']
            rows = [
                [str(r.date), r.employee.employee_id, r.employee.name, r.employee.department.name, _fmt_time(r.check_in), _fmt_time(r.check_out), r.get_status_display()]
                for r in qs
            ]
            if export_fmt:
                return _export_response(f'late_arrival_{date_from}_{date_to}', headers, rows, export_fmt)
            return Response({'headers': headers, 'rows': rows, 'report_type': report_type})

        if report_type == 'early-departure':
            qs = DailyAttendance.objects.select_related('employee', 'employee__department').filter(date__gte=date_from, date__lte=date_to, is_early_departure=True)
            if dept_id:
                qs = qs.filter(employee__department_id=dept_id)
            headers = ['Date', 'Employee ID', 'Name', 'Department', 'Check-In', 'Check-Out', 'Duration', 'Status']
            rows = [
                [str(r.date), r.employee.employee_id, r.employee.name, r.employee.department.name, _fmt_time(r.check_in), _fmt_time(r.check_out), r.working_duration_display, r.get_status_display()]
                for r in qs
            ]
            if export_fmt:
                return _export_response(f'early_departure_{date_from}_{date_to}', headers, rows, export_fmt)
            return Response({'headers': headers, 'rows': rows, 'report_type': report_type})

        if report_type == 'leave':
            qs = LeaveRecord.objects.select_related('employee', 'employee__department', 'leave_type', 'approved_by').filter(start_date__lte=date_to, end_date__gte=date_from)
            if dept_id:
                qs = qs.filter(employee__department_id=dept_id)
            headers = ['Employee ID', 'Name', 'Department', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Status', 'Reason', 'Approved By']
            rows = [
                [
                    l.employee.employee_id, l.employee.name, l.employee.department.name,
                    l.leave_type.name, str(l.start_date), str(l.end_date), l.total_days,
                    l.get_status_display(), l.reason, l.approved_by.username if l.approved_by else 'system',
                ]
                for l in qs
            ]
            if export_fmt:
                return _export_response(f'leave_report_{date_from}_{date_to}', headers, rows, export_fmt)
            return Response({'headers': headers, 'rows': rows, 'report_type': report_type})

        if report_type == 'missing-punch':
            qs = DailyAttendance.objects.select_related('employee', 'employee__department').filter(date__gte=date_from, date__lte=date_to, status='INCOMPLETE')
            if dept_id:
                qs = qs.filter(employee__department_id=dept_id)
            headers = ['Date', 'Employee ID', 'Name', 'Department', 'Check-In', 'Check-Out', 'Status', 'Remarks']
            rows = [
                [str(r.date), r.employee.employee_id, r.employee.name, r.employee.department.name, _fmt_time(r.check_in), _fmt_time(r.check_out), r.get_status_display(), r.remarks]
                for r in qs
            ]
            if export_fmt:
                return _export_response(f'missing_punch_{date_from}_{date_to}', headers, rows, export_fmt)
            return Response({'headers': headers, 'rows': rows, 'report_type': report_type})

        return Response({'detail': f'Unknown report type: {report_type}'}, status=404)
