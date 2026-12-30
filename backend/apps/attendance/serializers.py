from rest_framework import serializers
from .models import AttendanceFinalization, AttendancePolicy, DailyAttendance, Holiday


class AttendancePolicySerializer(serializers.ModelSerializer):
    class Meta:
        model = AttendancePolicy
        fields = ['id', 'name', 'checkin_cutoff', 'checkout_cutoff', 'finalization_time', 'working_days', 'updated_at']
        read_only_fields = ['id', 'updated_at']


class HolidaySerializer(serializers.ModelSerializer):
    class Meta:
        model = Holiday
        fields = ['id', 'name', 'date', 'description', 'created_at']
        read_only_fields = ['id', 'created_at']


class AttendanceFinalizationSerializer(serializers.ModelSerializer):
    finalized_by_name = serializers.CharField(source='finalized_by.username', read_only=True, default='system')

    class Meta:
        model = AttendanceFinalization
        fields = ['id', 'date', 'finalized_by', 'finalized_by_name', 'finalized_at', 'remarks']
        read_only_fields = fields


class DailyAttendanceSerializer(serializers.ModelSerializer):
    employee_id_code = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_name = serializers.CharField(source='employee.name', read_only=True)
    department_id = serializers.IntegerField(source='employee.department_id', read_only=True)
    department_name = serializers.CharField(source='employee.department.name', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    working_duration = serializers.CharField(source='working_duration_display', read_only=True)
    corrected_by_name = serializers.CharField(source='corrected_by.username', read_only=True, default=None)

    class Meta:
        model = DailyAttendance
        fields = [
            'id', 'employee', 'employee_id_code', 'employee_name',
            'department_id', 'department_name', 'date',
            'check_in', 'check_out', 'working_minutes', 'working_duration',
            'status', 'status_display', 'is_late', 'is_early_departure',
            'is_finalized', 'is_manual_override', 'leave_type_name',
            'remarks', 'correction_reason', 'corrected_by_name', 'corrected_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'is_finalized', 'corrected_by_name', 'corrected_at', 'updated_at']


class ManualCorrectionSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=DailyAttendance.Status.choices)
    check_in = serializers.DateTimeField(required=False, allow_null=True)
    check_out = serializers.DateTimeField(required=False, allow_null=True)
    remarks = serializers.CharField(required=False, allow_blank=True, default='')
    reason = serializers.CharField(required=True, allow_blank=False, min_length=3)


class BulkAttendanceUpdateSerializer(serializers.Serializer):
    record_ids = serializers.ListField(child=serializers.IntegerField(), allow_empty=False)
    status = serializers.ChoiceField(choices=DailyAttendance.Status.choices)
    remarks = serializers.CharField(required=False, allow_blank=True, default='')
    reason = serializers.CharField(required=True, allow_blank=False, min_length=3)
