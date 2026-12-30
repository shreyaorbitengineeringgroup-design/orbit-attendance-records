from django.contrib import admin
from .models import AttendanceFinalization, AttendancePolicy, DailyAttendance, Holiday


@admin.register(AttendancePolicy)
class AttendancePolicyAdmin(admin.ModelAdmin):
    list_display = ('name', 'checkin_cutoff', 'checkout_cutoff', 'finalization_time', 'working_days')


@admin.register(Holiday)
class HolidayAdmin(admin.ModelAdmin):
    list_display = ('name', 'date', 'description')


@admin.register(DailyAttendance)
class DailyAttendanceAdmin(admin.ModelAdmin):
    list_display = ('date', 'employee', 'check_in', 'check_out', 'status', 'is_finalized', 'is_manual_override')
    list_filter = ('status', 'is_finalized', 'is_manual_override', 'date')


@admin.register(AttendanceFinalization)
class AttendanceFinalizationAdmin(admin.ModelAdmin):
    list_display = ('date', 'finalized_by', 'finalized_at', 'remarks')
