from rest_framework import serializers
from .models import Department, Employee


class DepartmentSerializer(serializers.ModelSerializer):
    employee_count = serializers.IntegerField(source='employees.count', read_only=True)

    class Meta:
        model = Department
        fields = ['id', 'name', 'code', 'description', 'is_active', 'employee_count', 'created_at']
        read_only_fields = ['id', 'created_at', 'employee_count']


class EmployeeSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)

    class Meta:
        model = Employee
        fields = [
            'id', 'employee_id', 'name', 'department', 'department_name',
            'designation', 'biometric_user_id', 'joining_date', 'email', 'phone',
            'is_active', 'deactivated_date', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_biometric_user_id(self, value):
        if value == '':
            return None
        return value.strip() if value else None


class MapBiometricSerializer(serializers.Serializer):
    biometric_user_id = serializers.CharField(max_length=64)
