from django.db import transaction
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import log_audit
from apps.accounts.permissions import IsAdminOrReadOnly, IsHROrAdminOrReadOnly
from apps.employees.models import Employee
from .models import BiometricDevice, RawPunchLog, UnmappedPunch
from .serializers import BiometricDeviceSerializer, RawPunchLogSerializer, UnmappedPunchSerializer


class BiometricDeviceViewSet(viewsets.ModelViewSet):
    queryset = BiometricDevice.objects.all()
    serializer_class = BiometricDeviceSerializer
    permission_classes = [IsAdminOrReadOnly]
    search_fields = ['name', 'serial_number', 'location']
    filterset_fields = ['is_active']

    def perform_create(self, serializer):
        device = serializer.save()
        log_audit(self.request.user, 'CREATE', 'BiometricDevice', device.id, f"Registered device {device.name} ({device.serial_number})", request=self.request)

    def perform_update(self, serializer):
        device = serializer.save()
        log_audit(self.request.user, 'UPDATE', 'BiometricDevice', device.id, f"Updated device {device.name} ({device.serial_number})", request=self.request)


class RawPunchLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = RawPunchLog.objects.select_related('employee', 'device').all()
    serializer_class = RawPunchLogSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ['device_serial_number', 'biometric_user_id', 'punch_direction', 'employee']
    search_fields = ['biometric_user_id', 'employee__name', 'employee__employee_id', 'device_serial_number']
    ordering_fields = ['punch_timestamp', 'received_at']

    def get_queryset(self):
        qs = super().get_queryset()
        date_from = self.request.query_params.get('date_from')
        date_to = self.request.query_params.get('date_to')
        if date_from:
            qs = qs.filter(punch_timestamp__date__gte=date_from)
        if date_to:
            qs = qs.filter(punch_timestamp__date__lte=date_to)
        return qs


class UnmappedPunchViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = UnmappedPunch.objects.select_related('raw_punch', 'mapped_employee').all()
    serializer_class = UnmappedPunchSerializer
    permission_classes = [IsHROrAdminOrReadOnly]
    filterset_fields = ['status', 'device_serial_number', 'biometric_user_id']
    search_fields = ['biometric_user_id', 'device_serial_number']

    @action(detail=True, methods=['post'])
    def map_to_employee(self, request, pk=None):
        entry = self.get_object()
        emp_id = request.data.get('employee_id')
        if not emp_id:
            return Response({'detail': 'employee_id is required.'}, status=status.HTTP_400_BAD_REQUEST)

        emp = Employee.objects.filter(pk=emp_id).first()
        if not emp:
            return Response({'detail': 'Employee not found.'}, status=status.HTTP_404_NOT_FOUND)

        bio_id = entry.biometric_user_id
        if Employee.objects.filter(biometric_user_id=bio_id).exclude(pk=emp.pk).exists():
            return Response({'detail': f'Biometric ID "{bio_id}" is already mapped to another employee.'}, status=status.HTTP_400_BAD_REQUEST)

        affected_dates = set()
        with transaction.atomic():
            emp.biometric_user_id = bio_id
            emp.save(update_fields=['biometric_user_id', 'updated_at'])
            raw_qs = RawPunchLog.objects.filter(biometric_user_id=bio_id, employee__isnull=True)
            for p in raw_qs:
                affected_dates.add(timezone.localtime(p.punch_timestamp).date())
            linked = raw_qs.update(employee=emp)
            UnmappedPunch.objects.filter(biometric_user_id=bio_id, status=UnmappedPunch.Status.PENDING).update(
                status=UnmappedPunch.Status.MAPPED,
                mapped_employee=emp,
                resolved_by=request.user,
                resolved_at=timezone.now(),
            )

        from apps.attendance.services import recalculate_employee_day
        for d in affected_dates:
            recalculate_employee_day(emp.id, d)

        log_audit(
            request.user, 'MAP_PUNCH', 'UnmappedPunch', entry.id,
            f"Mapped biometric ID {bio_id} to {emp.employee_id} - {emp.name} ({linked} punches linked)",
            request=request,
        )
        return Response({'detail': 'Mapped successfully', 'linked_punches': linked})

    @action(detail=True, methods=['post'])
    def ignore(self, request, pk=None):
        entry = self.get_object()
        entry.status = UnmappedPunch.Status.IGNORED
        entry.resolved_by = request.user
        entry.resolved_at = timezone.now()
        entry.save(update_fields=['status', 'resolved_by', 'resolved_at'])
        log_audit(request.user, 'UPDATE', 'UnmappedPunch', entry.id, f"Ignored unmapped punch for bio ID {entry.biometric_user_id}", request=request)
        return Response(UnmappedPunchSerializer(entry).data)
