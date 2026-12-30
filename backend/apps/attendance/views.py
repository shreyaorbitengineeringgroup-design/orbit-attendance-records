from calendar import monthrange
from datetime import date, datetime
from django.db import transaction
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import log_audit
from apps.accounts.permissions import IsAdminOrReadOnly, IsAdminRole, IsHROrAdmin, IsHROrAdminOrReadOnly
from apps.employees.models import Employee
from .models import AttendanceFinalization, AttendancePolicy, DailyAttendance, Holiday
from .serializers import (
    AttendanceFinalizationSerializer,
    AttendancePolicySerializer,
    BulkAttendanceUpdateSerializer,
    DailyAttendanceSerializer,
    HolidaySerializer,
    ManualCorrectionSerializer,
)
from .services import finalize_date, recalculate_date


def _parse_date(val, fallback=None):
    if not val:
        return fallback or timezone.localdate()
    return datetime.strptime(val, '%Y-%m-%d').date()


class AttendancePolicyView(APIView):
    permission_classes = [IsAdminOrReadOnly]

    def get(self, request):
        policy = AttendancePolicy.get_active()
        return Response(AttendancePolicySerializer(policy).data)

    def put(self, request):
        policy = AttendancePolicy.get_active()
        ser = AttendancePolicySerializer(policy, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        log_audit(
            request.user, 'POLICY_CHANGE', 'AttendancePolicy', policy.id,
            f"Updated policy: in<={policy.checkin_cutoff}, out>={policy.checkout_cutoff}, working_days={policy.working_days}",
            details=ser.data,
            request=request,
        )
        return Response(ser.data)

    patch = put


class HolidayViewSet(viewsets.ModelViewSet):
    queryset = Holiday.objects.all()
    serializer_class = HolidaySerializer
    permission_classes = [IsAdminOrReadOnly]
    search_fields = ['name', 'description']

    def perform_create(self, serializer):
        h = serializer.save()
        log_audit(self.request.user, 'CREATE', 'Holiday', h.id, f"Added holiday {h.name} on {h.date}", request=self.request)


class DailyAttendanceViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = DailyAttendance.objects.select_related('employee', 'employee__department', 'corrected_by').all()
    serializer_class = DailyAttendanceSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ['date', 'status', 'employee', 'employee__department', 'is_late', 'is_early_departure', 'is_finalized']
    search_fields = ['employee__employee_id', 'employee__name', 'employee__department__name', 'remarks']
    ordering_fields = ['date', 'employee__employee_id', 'employee__name', 'check_in', 'check_out', 'working_minutes', 'status']

    def get_queryset(self):
        qs = super().get_queryset()
        date_from = self.request.query_params.get('date_from')
        date_to = self.request.query_params.get('date_to')
        if date_from:
            qs = qs.filter(date__gte=date_from)
        if date_to:
            qs = qs.filter(date__lte=date_to)
        return qs

    @action(detail=True, methods=['post'], permission_classes=[IsHROrAdmin])
    def correct(self, request, pk=None):
        record = self.get_object()
        ser = ManualCorrectionSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        old_status = record.status
        record.status = ser.validated_data['status']
        if 'check_in' in ser.validated_data:
            record.check_in = ser.validated_data['check_in']
        if 'check_out' in ser.validated_data:
            record.check_out = ser.validated_data['check_out']
        if record.check_in and record.check_out and record.check_out > record.check_in:
            record.working_minutes = int((record.check_out - record.check_in).total_seconds()) // 60
        elif not (record.check_in and record.check_out):
            record.working_minutes = 0

        record.remarks = ser.validated_data.get('remarks', record.remarks)
        record.correction_reason = ser.validated_data['reason']
        record.is_manual_override = True
        record.corrected_by = request.user
        record.corrected_at = timezone.now()
        record.save()

        log_audit(
            request.user, 'CORRECT', 'DailyAttendance', record.id,
            f"Corrected {record.employee.employee_id} on {record.date}: {old_status} -> {record.status}. Reason: {record.correction_reason}",
            details={'old_status': old_status, 'new_status': record.status, 'reason': record.correction_reason},
            request=request,
        )
        return Response(DailyAttendanceSerializer(record).data)

    @action(detail=False, methods=['post'], url_path='bulk-update', permission_classes=[IsHROrAdmin])
    def bulk_update(self, request):
        ser = BulkAttendanceUpdateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        record_ids = ser.validated_data['record_ids']
        new_status = ser.validated_data['status']
        remarks = ser.validated_data.get('remarks', '')
        reason = ser.validated_data['reason']

        with transaction.atomic():
            qs = DailyAttendance.objects.filter(id__in=record_ids)
            updated = qs.update(
                status=new_status,
                remarks=remarks,
                correction_reason=reason,
                is_manual_override=True,
                corrected_by=request.user,
                corrected_at=timezone.now(),
            )
            log_audit(
                request.user, 'BULK_UPDATE', 'DailyAttendance', '',
                f"Bulk updated {updated} attendance records to {new_status}. Reason: {reason}",
                details={'record_ids': record_ids, 'new_status': new_status, 'reason': reason},
                request=request,
            )
        return Response({'updated': updated})

    @action(detail=False, methods=['post'], permission_classes=[IsHROrAdmin])
    def recalculate(self, request):
        target_date = _parse_date(request.data.get('date'))
        force = bool(request.data.get('force', False)) and request.user.is_admin
        count = recalculate_date(target_date, force=force)
        log_audit(
            request.user, 'RECALCULATE', 'DailyAttendance', '',
            f"Recalculated attendance for {target_date} ({count} employees, force={force})",
            request=request,
        )
        return Response({'date': str(target_date), 'processed': count, 'force': force})

    @action(detail=False, methods=['post'], permission_classes=[IsAdminRole])
    def finalize(self, request):
        target_date = _parse_date(request.data.get('date'))
        remarks = request.data.get('remarks', '')
        fin = finalize_date(target_date, request.user, remarks=remarks)
        log_audit(
            request.user, 'FINALIZE', 'AttendanceFinalization', fin.id,
            f"Finalized attendance for {target_date}. Remarks: {remarks}",
            request=request,
        )
        return Response(AttendanceFinalizationSerializer(fin).data)

    @action(detail=False, methods=['get'], url_path='monthly-register')
    def monthly_register(self, request):
        today = timezone.localdate()
        year = int(request.query_params.get('year', today.year))
        month = int(request.query_params.get('month', today.month))
        dept_id = request.query_params.get('department')
        search = request.query_params.get('search', '').strip().lower()

        days_in_month = monthrange(year, month)[1]
        start_d = date(year, month, 1)
        end_d = date(year, month, days_in_month)

        emp_qs = Employee.objects.select_related('department').filter(is_active=True)
        if dept_id:
            emp_qs = emp_qs.filter(department_id=dept_id)

        records = DailyAttendance.objects.filter(date__gte=start_d, date__lte=end_d)
        lookup = {}
        for r in records:
            lookup[(r.employee_id, r.date.day)] = {
                'id': r.id,
                'status': r.status,
                'check_in': r.check_in.strftime('%H:%M') if r.check_in else None,
                'check_out': r.check_out.strftime('%H:%M') if r.check_out else None,
            }

        rows = []
        for emp in emp_qs:
            if search and search not in emp.name.lower() and search not in emp.employee_id.lower():
                continue
            daily = {}
            summary = {'FULL_DAY': 0, 'HALF_DAY': 0, 'ABSENT': 0, 'LEAVE': 0, 'INCOMPLETE': 0, 'WEEKLY_OFF': 0, 'HOLIDAY': 0}
            for day_num in range(1, days_in_month + 1):
                entry = lookup.get((emp.id, day_num))
                if entry:
                    daily[str(day_num)] = entry
                    if entry['status'] in summary:
                        summary[entry['status']] += 1
                else:
                    daily[str(day_num)] = None
            rows.append({
                'employee_id': emp.id,
                'employee_id_code': emp.employee_id,
                'employee_name': emp.name,
                'department_name': emp.department.name,
                'days': daily,
                'summary': summary,
            })

        return Response({
            'year': year,
            'month': month,
            'days_in_month': days_in_month,
            'employees': rows,
        })

    @action(detail=False, methods=['get'])
    def finalizations(self, request):
        qs = AttendanceFinalization.objects.select_related('finalized_by').all()[:60]
        return Response(AttendanceFinalizationSerializer(qs, many=True).data)
