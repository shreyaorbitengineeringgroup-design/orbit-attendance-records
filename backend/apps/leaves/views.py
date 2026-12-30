from datetime import datetime, time, timedelta
import pytz
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import log_audit
from apps.accounts.permissions import IsHROrAdmin, IsHROrAdminOrReadOnly
from apps.devices.models import RawPunchLog
from apps.employees.models import Employee
from .models import LeaveRecord, LeaveType
from .serializers import LeaveRecordSerializer, LeaveTypeSerializer

IST = pytz.timezone(getattr(settings, 'TIME_ZONE', 'Asia/Kolkata'))


class LeaveTypeViewSet(viewsets.ModelViewSet):
    queryset = LeaveType.objects.all()
    serializer_class = LeaveTypeSerializer
    permission_classes = [IsHROrAdminOrReadOnly]


class LeaveRecordViewSet(viewsets.ModelViewSet):
    queryset = LeaveRecord.objects.select_related('employee', 'employee__department', 'leave_type', 'approved_by').all()
    serializer_class = LeaveRecordSerializer
    permission_classes = [IsHROrAdminOrReadOnly]
    filterset_fields = ['employee', 'leave_type', 'status', 'employee__department']
    search_fields = ['employee__employee_id', 'employee__name', 'reason', 'remarks']

    def perform_create(self, serializer):
        from apps.attendance.services import recalculate_employee_day

        with transaction.atomic():
            leave = serializer.save(approved_by=self.request.user, status=LeaveRecord.Status.APPROVED)
            cur = leave.start_date
            while cur <= leave.end_date:
                # Preserves manual corrections automatically
                recalculate_employee_day(leave.employee_id, cur)
                cur += timedelta(days=1)

            log_audit(
                self.request.user, 'LEAVE_APPROVE', 'LeaveRecord', leave.id,
                f"Approved {leave.leave_type.name} for {leave.employee.employee_id} - {leave.employee.name} ({leave.start_date} to {leave.end_date}). Reason: {leave.reason}",
                details={'start_date': str(leave.start_date), 'end_date': str(leave.end_date), 'leave_type': leave.leave_type.name},
                request=self.request,
            )

    @action(detail=True, methods=['post'], permission_classes=[IsHROrAdmin])
    def cancel(self, request, pk=None):
        from apps.attendance.services import recalculate_employee_day

        leave = self.get_object()
        if leave.status == LeaveRecord.Status.CANCELLED:
            return Response({'detail': 'Leave is already cancelled.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            leave.status = LeaveRecord.Status.CANCELLED
            leave.save(update_fields=['status', 'updated_at'])
            cur = leave.start_date
            while cur <= leave.end_date:
                recalculate_employee_day(leave.employee_id, cur)
                cur += timedelta(days=1)

            log_audit(
                request.user, 'LEAVE_CANCEL', 'LeaveRecord', leave.id,
                f"Cancelled leave for {leave.employee.employee_id} ({leave.start_date} to {leave.end_date})",
                request=request,
            )
        return Response(LeaveRecordSerializer(leave).data)

    @action(detail=False, methods=['get'], url_path='no-punch-employees')
    def no_punch_employees(self, request):
        date_str = request.query_params.get('date')
        target_date = datetime.strptime(date_str, '%Y-%m-%d').date() if date_str else timezone.localdate()

        start_ist = IST.localize(datetime.combine(target_date, time.min))
        end_ist = IST.localize(datetime.combine(target_date, time.max))

        punched_emp_ids = set(
            RawPunchLog.objects.filter(
                punch_timestamp__gte=start_ist,
                punch_timestamp__lte=end_ist,
                employee__isnull=False,
            ).values_list('employee_id', flat=True)
        )
        on_leave_emp_ids = set(
            LeaveRecord.objects.filter(
                start_date__lte=target_date,
                end_date__gte=target_date,
                status=LeaveRecord.Status.APPROVED,
            ).values_list('employee_id', flat=True)
        )

        qs = Employee.objects.select_related('department').filter(
            is_active=True,
            joining_date__lte=target_date,
        ).exclude(id__in=punched_emp_ids)

        data = [
            {
                'id': emp.id,
                'employee_id': emp.employee_id,
                'name': emp.name,
                'department_name': emp.department.name,
                'designation': emp.designation,
                'has_approved_leave': emp.id in on_leave_emp_ids,
            }
            for emp in qs
        ]
        return Response({'date': str(target_date), 'count': len(data), 'employees': data})
