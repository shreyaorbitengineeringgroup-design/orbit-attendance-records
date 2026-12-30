from rest_framework import serializers
from .models import LeaveRecord, LeaveType


class LeaveTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = LeaveType
        fields = ['id', 'name', 'code', 'is_paid', 'description', 'is_active']


class LeaveRecordSerializer(serializers.ModelSerializer):
    employee_id_code = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_name = serializers.CharField(source='employee.name', read_only=True)
    department_name = serializers.CharField(source='employee.department.name', read_only=True)
    leave_type_name = serializers.CharField(source='leave_type.name', read_only=True)
    leave_type_code = serializers.CharField(source='leave_type.code', read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.username', read_only=True, default='system')
    total_days = serializers.IntegerField(read_only=True)

    class Meta:
        model = LeaveRecord
        fields = [
            'id', 'employee', 'employee_id_code', 'employee_name', 'department_name',
            'leave_type', 'leave_type_name', 'leave_type_code',
            'start_date', 'end_date', 'total_days', 'reason', 'remarks',
            'status', 'approved_by', 'approved_by_name', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'status', 'approved_by', 'approved_by_name', 'created_at', 'updated_at']

    def validate(self, attrs):
        start = attrs.get('start_date')
        end = attrs.get('end_date')
        if start and end and end < start:
            raise serializers.ValidationError({'end_date': 'End date cannot be before start date.'})
        return attrs
