from rest_framework import serializers
from .models import BiometricDevice, RawPunchLog, UnmappedPunch


class BiometricDeviceSerializer(serializers.ModelSerializer):
    is_online = serializers.BooleanField(read_only=True)

    class Meta:
        model = BiometricDevice
        fields = [
            'id', 'serial_number', 'name', 'location', 'model_name',
            'ip_address', 'api_token', 'is_active', 'is_online',
            'last_seen', 'last_sync_at', 'total_punches_received',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'is_online', 'last_seen', 'last_sync_at', 'total_punches_received', 'created_at', 'updated_at']
        extra_kwargs = {'api_token': {'write_only': True, 'required': False}}


class RawPunchLogSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.name', read_only=True, default=None)
    employee_id_code = serializers.CharField(source='employee.employee_id', read_only=True, default=None)
    direction_display = serializers.CharField(source='get_punch_direction_display', read_only=True)

    class Meta:
        model = RawPunchLog
        fields = [
            'id', 'employee', 'employee_id_code', 'employee_name',
            'device', 'device_serial_number', 'biometric_user_id',
            'punch_timestamp', 'punch_direction', 'direction_display',
            'verify_mode', 'work_code', 'received_at',
        ]
        read_only_fields = fields


class UnmappedPunchSerializer(serializers.ModelSerializer):
    mapped_employee_name = serializers.CharField(source='mapped_employee.name', read_only=True, default=None)

    class Meta:
        model = UnmappedPunch
        fields = [
            'id', 'raw_punch', 'biometric_user_id', 'device_serial_number',
            'punch_timestamp', 'status', 'mapped_employee', 'mapped_employee_name',
            'resolved_at', 'created_at',
        ]
        read_only_fields = ['id', 'raw_punch', 'biometric_user_id', 'device_serial_number', 'punch_timestamp', 'created_at']
