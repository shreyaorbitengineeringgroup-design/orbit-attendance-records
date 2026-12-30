from django.contrib import admin
from .models import Department, Employee


@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):
    list_display = ('name', 'code', 'is_active', 'created_at')


@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = ('employee_id', 'name', 'department', 'designation', 'biometric_user_id', 'joining_date', 'is_active')
    list_filter = ('department', 'is_active')
    search_fields = ('employee_id', 'name', 'biometric_user_id')
