from django.contrib import admin
from .models import BiometricDevice, RawPunchLog, UnmappedPunch


@admin.register(BiometricDevice)
class BiometricDeviceAdmin(admin.ModelAdmin):
    list_display = ('name', 'serial_number', 'location', 'is_active', 'last_seen', 'last_sync_at', 'total_punches_received')


@admin.register(RawPunchLog)
class RawPunchLogAdmin(admin.ModelAdmin):
    list_display = ('punch_timestamp', 'biometric_user_id', 'employee', 'device_serial_number', 'punch_direction')
    readonly_fields = ('employee', 'device', 'biometric_user_id', 'punch_timestamp', 'device_serial_number', 'punch_direction', 'verify_mode', 'work_code', 'raw_line', 'received_at')

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(UnmappedPunch)
class UnmappedPunchAdmin(admin.ModelAdmin):
    list_display = ('biometric_user_id', 'device_serial_number', 'punch_timestamp', 'status', 'mapped_employee')
