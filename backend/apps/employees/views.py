import csv
import io
from datetime import datetime
from django.db import transaction
from django.utils import timezone
import openpyxl
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response

from apps.accounts.models import log_audit
from apps.accounts.permissions import IsHROrAdminOrReadOnly
from apps.devices.models import RawPunchLog, UnmappedPunch
from .models import Department, Employee
from .serializers import DepartmentSerializer, EmployeeSerializer, MapBiometricSerializer


class DepartmentViewSet(viewsets.ModelViewSet):
    queryset = Department.objects.all()
    serializer_class = DepartmentSerializer
    permission_classes = [IsHROrAdminOrReadOnly]
    search_fields = ['name', 'code']
    filterset_fields = ['is_active']

    def perform_create(self, serializer):
        dept = serializer.save()
        log_audit(self.request.user, 'CREATE', 'Department', dept.id, f"Created department {dept.name}", request=self.request)


class EmployeeViewSet(viewsets.ModelViewSet):
    queryset = Employee.objects.select_related('department').all()
    serializer_class = EmployeeSerializer
    permission_classes = [IsHROrAdminOrReadOnly]
    filterset_fields = ['department', 'is_active']
    search_fields = ['employee_id', 'name', 'biometric_user_id', 'designation', 'department__name']
    ordering_fields = ['employee_id', 'name', 'joining_date', 'department__name']

    def perform_create(self, serializer):
        emp = serializer.save()
        log_audit(
            self.request.user, 'CREATE', 'Employee', emp.id,
            f"Added employee {emp.employee_id} - {emp.name} (biometric={emp.biometric_user_id})",
            request=self.request,
        )

    def perform_update(self, serializer):
        emp = serializer.save()
        log_audit(
            self.request.user, 'UPDATE', 'Employee', emp.id,
            f"Updated employee {emp.employee_id} - {emp.name}",
            request=self.request,
        )

    def perform_destroy(self, instance):
        emp_id = instance.id
        emp_code = instance.employee_id
        emp_name = instance.name
        instance.delete()
        log_audit(
            self.request.user, 'DELETE', 'Employee', emp_id,
            f"Deleted employee {emp_code} - {emp_name}",
            request=self.request,
        )

    @action(detail=True, methods=['post'])
    def deactivate(self, request, pk=None):
        emp = self.get_object()
        emp.is_active = False
        emp.deactivated_date = timezone.localdate()
        emp.save(update_fields=['is_active', 'deactivated_date', 'updated_at'])
        log_audit(request.user, 'UPDATE', 'Employee', emp.id, f"Deactivated employee {emp.employee_id} - {emp.name}", request=request)
        return Response(EmployeeSerializer(emp).data)

    @action(detail=True, methods=['post'])
    def activate(self, request, pk=None):
        emp = self.get_object()
        emp.is_active = True
        emp.deactivated_date = None
        emp.save(update_fields=['is_active', 'deactivated_date', 'updated_at'])
        log_audit(request.user, 'UPDATE', 'Employee', emp.id, f"Reactivated employee {emp.employee_id} - {emp.name}", request=request)
        return Response(EmployeeSerializer(emp).data)

    @action(detail=True, methods=['post'], url_path='map-biometric')
    def map_biometric(self, request, pk=None):
        emp = self.get_object()
        ser = MapBiometricSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        bio_id = ser.validated_data['biometric_user_id'].strip()

        if Employee.objects.filter(biometric_user_id=bio_id).exclude(pk=emp.pk).exists():
            return Response(
                {'detail': f'Biometric user ID "{bio_id}" is already mapped to another employee.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            emp.biometric_user_id = bio_id
            emp.save(update_fields=['biometric_user_id', 'updated_at'])
            # Attach previously unmapped raw punches for this biometric ID
            updated_raw = RawPunchLog.objects.filter(
                biometric_user_id=bio_id, employee__isnull=True
            ).update(employee=emp)
            resolved_queue = UnmappedPunch.objects.filter(
                biometric_user_id=bio_id, status=UnmappedPunch.Status.PENDING
            ).update(
                status=UnmappedPunch.Status.MAPPED,
                mapped_employee=emp,
                resolved_by=request.user,
                resolved_at=timezone.now(),
            )
            log_audit(
                request.user, 'MAP_PUNCH', 'Employee', emp.id,
                f"Mapped biometric ID {bio_id} to {emp.employee_id} ({updated_raw} punches linked, {resolved_queue} queue items resolved)",
                request=request,
            )

        return Response({
            'employee': EmployeeSerializer(emp).data,
            'linked_punches': updated_raw,
            'resolved_unmapped_items': resolved_queue,
        })

    @action(detail=False, methods=['post'], url_path='bulk-import', parser_classes=[MultiPartParser, FormParser])
    def bulk_import(self, request):
        upload = request.FILES.get('file')
        if not upload:
            return Response({'detail': 'No file uploaded. Provide a CSV or Excel (.xlsx) file.'}, status=status.HTTP_400_BAD_REQUEST)

        filename = upload.name.lower()
        rows = []
        try:
            if filename.endswith('.csv'):
                text = upload.read().decode('utf-8-sig')
                reader = csv.DictReader(io.StringIO(text))
                rows = [dict(r) for r in reader]
            elif filename.endswith('.xlsx') or filename.endswith('.xlsm'):
                wb = openpyxl.load_workbook(upload, read_only=True, data_only=True)
                ws = wb.active
                headers = [str(c.value).strip() if c.value is not None else '' for c in next(ws.iter_rows(min_row=1, max_row=1))]
                for row_vals in ws.iter_rows(min_row=2, values_only=True):
                    if any(v is not None and str(v).strip() != '' for v in row_vals):
                        rows.append({headers[i]: (row_vals[i] if i < len(row_vals) else None) for i in range(len(headers))})
                wb.close()
            else:
                return Response({'detail': 'Unsupported file type. Upload .csv or .xlsx.'}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response({'detail': f'Failed to parse file: {exc}'}, status=status.HTTP_400_BAD_REQUEST)

        created_count = 0
        updated_count = 0
        errors = []

        for idx, raw_row in enumerate(rows, start=2):
            norm = {str(k).strip().lower().replace(' ', '_'): (str(v).strip() if v is not None else '') for k, v in raw_row.items() if k}
            emp_id = norm.get('employee_id') or norm.get('emp_id') or norm.get('id')
            name = norm.get('name') or norm.get('employee_name')
            dept_name = norm.get('department') or norm.get('dept') or 'General'
            designation = norm.get('designation') or norm.get('role') or ''
            bio_id = norm.get('biometric_user_id') or norm.get('biometric_id') or norm.get('bio_id') or None
            joining_raw = norm.get('joining_date') or norm.get('date_of_joining') or ''
            email = norm.get('email') or ''
            phone = norm.get('phone') or ''

            if not emp_id or not name:
                errors.append({'row': idx, 'error': 'employee_id and name are required'})
                continue

            joining_date = timezone.localdate()
            if joining_raw:
                parsed = None
                for fmt in ('%Y-%m-%d', '%d-%m-%Y', '%d/%m/%Y', '%Y/%m/%d', '%Y-%m-%d %H:%M:%S'):
                    try:
                        parsed = datetime.strptime(joining_raw, fmt).date()
                        break
                    except ValueError:
                        continue
                if parsed is None:
                    errors.append({'row': idx, 'employee_id': emp_id, 'error': f'Invalid joining_date: {joining_raw}'})
                    continue
                joining_date = parsed

            try:
                dept, _ = Department.objects.get_or_create(name=dept_name)
                if bio_id == '':
                    bio_id = None
                emp, created = Employee.objects.update_or_create(
                    employee_id=emp_id,
                    defaults={
                        'name': name,
                        'department': dept,
                        'designation': designation,
                        'biometric_user_id': bio_id,
                        'joining_date': joining_date,
                        'email': email,
                        'phone': phone,
                        'is_active': True,
                    },
                )
                if created:
                    created_count += 1
                else:
                    updated_count += 1
            except Exception as exc:
                errors.append({'row': idx, 'employee_id': emp_id, 'error': str(exc)})

        log_audit(
            request.user, 'IMPORT', 'Employee', '',
            f"Bulk imported employees from {upload.name}: {created_count} created, {updated_count} updated, {len(errors)} errors",
            details={'created': created_count, 'updated': updated_count, 'error_count': len(errors)},
            request=request,
        )

        return Response({
            'created': created_count,
            'updated': updated_count,
            'errors': errors,
            'total_rows': len(rows),
        }, status=status.HTTP_200_OK)
